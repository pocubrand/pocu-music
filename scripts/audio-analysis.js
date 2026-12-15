'use strict';

const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const median = values => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

function rms(values) {
  if (!values.length) return 0;
  let sum = 0;
  for (const value of values) sum += value * value;
  return Math.sqrt(sum / values.length);
}

function fft(real, imag) {
  const n = real.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [real[i], real[j]] = [real[j], real[i]];
      [imag[i], imag[j]] = [imag[j], imag[i]];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const angle = -2 * Math.PI / size;
    const stepR = Math.cos(angle), stepI = Math.sin(angle);
    for (let start = 0; start < n; start += size) {
      let wr = 1, wi = 0;
      for (let j = 0; j < half; j++) {
        const even = start + j, odd = even + half;
        const tr = wr * real[odd] - wi * imag[odd];
        const ti = wr * imag[odd] + wi * real[odd];
        real[odd] = real[even] - tr;
        imag[odd] = imag[even] - ti;
        real[even] += tr;
        imag[even] += ti;
        const nextR = wr * stepR - wi * stepI;
        wi = wr * stepI + wi * stepR;
        wr = nextR;
      }
    }
  }
}

function normalizeOnsetBand(values) {
  if (!values.length) return [];
  const center = median(values);
  const deviations = values.map(value => Math.abs(value - center));
  const mad = median(deviations);
  const scale = Math.max(1e-8, mad * 3.5, center * 0.35);
  return values.map(value => clamp((value - center) / scale));
}

function spectralOnsetEnvelope(samples, sampleRate) {
  const size = 2048;
  const hop = 256;
  const bins = size / 2;
  const window = new Float64Array(size);
  for (let i = 0; i < size; i++) window[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (size - 1));
  const real = new Float64Array(size);
  const imag = new Float64Array(size);
  const previous = new Float64Array(bins);
  const raw = [[], [], []];
  const edges = [Math.max(3, Math.floor(45 * size / sampleRate)),
    Math.max(4, Math.floor(180 * size / sampleRate)),
    Math.max(5, Math.floor(2200 * size / sampleRate)), bins];

  for (let start = 0; start + size <= samples.length; start += hop) {
    for (let i = 0; i < size; i++) {
      real[i] = samples[start + i] * window[i];
      imag[i] = 0;
    }
    fft(real, imag);
    const flux = [0, 0, 0], energy = [0, 0, 0];
    for (let bin = 1; bin < bins; bin++) {
      const magnitude = Math.sqrt(Math.hypot(real[bin], imag[bin]));
      const band = bin < edges[1] ? 0 : bin < edges[2] ? 1 : 2;
      const novelty = Math.max(0, magnitude - previous[bin]);
      flux[band] += novelty;
      energy[band] += magnitude;
      previous[bin] = magnitude;
    }
    for (let band = 0; band < 3; band++) {
      raw[band].push(flux[band] / (energy[band] + 1e-7));
    }
  }

  const bands = raw.map(normalizeOnsetBand);
  const values = bands[0].map((_, i) =>
    bands[0][i] * 0.52 + bands[1][i] * 0.33 + bands[2][i] * 0.15);
  return { values, bands, hop };
}

function correlationAt(values, lag) {
  if (lag < 1 || lag >= values.length - 2) return 0;
  let cross = 0, left = 0, right = 0;
  for (let i = lag; i < values.length; i++) {
    const a = values[i], b = values[i - lag];
    cross += a * b;
    left += a * a;
    right += b * b;
  }
  return left > 1e-12 && right > 1e-12 ? cross / Math.sqrt(left * right) : 0;
}

function detectTempo(envelope, frameRate, durationConfidence) {
  const { values: input, bands } = envelope;
  if (input.length < frameRate * 5) {
    return { bpm: null, confidence: 0, correlation: 0, octaveAmbiguity: 0, alternateBpm: null, bandAgreement: 0, peakContrast: 0 };
  }
  const center = median(input);
  const values = Float64Array.from(input, value => Math.max(0, value - center));
  const power = values.reduce((sum, value) => sum + value * value, 0);
  if (power < 1e-7) {
    return { bpm: null, confidence: 0, correlation: 0, octaveAmbiguity: 0, alternateBpm: null, bandAgreement: 0, peakContrast: 0 };
  }

  const minLag = Math.max(2, Math.floor(frameRate * 60 / 180));
  const maxLag = Math.min(Math.floor(frameRate * 60 / 60), Math.floor(values.length / 2));
  const candidates = [];
  for (let lag = minLag; lag <= maxLag; lag++) {
    const correlation = correlationAt(values, lag);
    const bandScores = bands.map(band => correlationAt(band, lag));
    const activeBands = bandScores.filter(score => score > 0.035);
    const bandAgreement = activeBands.length ? activeBands.reduce((sum, score) => sum + score, 0) / activeBands.length : 0;
    const harmonic2 = correlationAt(values, lag * 2);
    const harmonic3 = correlationAt(values, lag * 3);
    const harmonicSupport = harmonic2 * 0.65 + harmonic3 * 0.35;
    const score = correlation * 0.68 + bandAgreement * 0.20 + harmonicSupport * 0.12;
    candidates.push({ lag, correlation, bandAgreement, harmonicSupport, score });
  }

  const peaks = candidates.filter((item, index) =>
    item.score >= (candidates[index - 1]?.score ?? -1)
    && item.score >= (candidates[index + 1]?.score ?? -1));
  const ranked = (peaks.length ? peaks : candidates).sort((a, b) => b.score - a.score);
  let best = ranked[0] || { lag: 0, correlation: 0, bandAgreement: 0, score: 0 };
  const octaveMatches = candidates.filter(item => item.lag !== best.lag
    && Math.max(item.lag, best.lag) / Math.min(item.lag, best.lag) >= 1.85
    && Math.max(item.lag, best.lag) / Math.min(item.lag, best.lag) <= 2.15);
  const octaveAlternative = octaveMatches.reduce((winner, item) =>
    !winner || item.score > winner.score ? item : winner, null);

  // Prefer a stable half-time pulse over a doubled subdivision when both are strong.
  if (octaveAlternative && octaveAlternative.lag > best.lag
      && octaveAlternative.score >= best.score * 0.96
      && frameRate * 60 / octaveAlternative.lag >= 65) {
    best = octaveAlternative;
  }

  const finalOctaveAlternative = candidates.filter(item => item.lag !== best.lag
    && Math.max(item.lag, best.lag) / Math.min(item.lag, best.lag) >= 1.85
    && Math.max(item.lag, best.lag) / Math.min(item.lag, best.lag) <= 2.15)
    .sort((a, b) => b.score - a.score)[0] || null;
  const octaveRatio = best.score > 0 && finalOctaveAlternative
    ? finalOctaveAlternative.score / best.score : 0;
  const octaveAmbiguity = clamp((octaveRatio - 0.55) / 0.42);

  const sortedScores = candidates.map(item => item.score).sort((a, b) => b - a);
  const background = median(sortedScores.slice(Math.floor(sortedScores.length * 0.35)));
  const peakContrast = best.score > 0 ? clamp((best.score - background) / Math.max(0.08, best.score)) : 0;
  const bandAgreement = best.bandAgreement;
  const confidence = clamp((best.score - 0.10) / 0.58)
    * (0.58 + 0.42 * peakContrast)
    * (0.62 + 0.38 * clamp(bandAgreement / 0.45))
    * durationConfidence
    * (1 - 0.55 * octaveAmbiguity);

  const sortedByLag = [...candidates].sort((a, b) => a.lag - b.lag);
  const position = sortedByLag.findIndex(item => item.lag === best.lag);
  const before = sortedByLag[position - 1]?.score || 0;
  const after = sortedByLag[position + 1]?.score || 0;
  const denominator = before - 2 * best.score + after;
  const offset = denominator ? clamp(0.5 * (before - after) / denominator, -0.5, 0.5) : 0;
  const refinedLag = best.lag + offset;
  const bpm = frameRate * 60 / refinedLag;

  return {
    bpm: confidence >= 0.5 && bpm >= 60 && bpm <= 180 ? Math.round(bpm) : null,
    confidence,
    correlation: best.correlation,
    score: best.score,
    octaveAmbiguity,
    alternateBpm: finalOctaveAlternative ? Math.round(frameRate * 60 / finalOctaveAlternative.lag) : null,
    bandAgreement,
    peakContrast
  };
}

function energyStability(samples, sampleRate) {
  const windowSize = sampleRate;
  const levels = [];
  for (let start = 0; start < samples.length; start += windowSize) {
    const end = Math.min(samples.length, start + windowSize);
    let sum = 0;
    for (let i = start; i < end; i++) sum += samples[i] * samples[i];
    levels.push(Math.sqrt(sum / Math.max(1, end - start)));
  }
  if (levels.length < 2) return 0;
  const mean = levels.reduce((sum, value) => sum + value, 0) / levels.length;
  if (mean < 1e-6) return 0;
  const variance = levels.reduce((sum, value) => sum + (value - mean) ** 2, 0) / levels.length;
  return clamp(1 - Math.sqrt(variance) / mean / 0.9);
}

function analyzePcm(samples, sampleRate) {
  if (!(samples instanceof Float32Array) && !ArrayBuffer.isView(samples)) {
    throw new TypeError('samples must be a typed array');
  }
  if (!Number.isFinite(sampleRate) || sampleRate < 4000) {
    throw new RangeError('sampleRate must be at least 4000 Hz');
  }
  const duration = samples.length / sampleRate;
  if (duration < 3) return { error: 'audio sample is too short' };

  const level = rms(samples);
  const dbfs = level > 0 ? 20 * Math.log10(level) : -Infinity;
  const energy = Number((Number.isFinite(dbfs) ? clamp((dbfs + 45) / 39) : 0).toFixed(4));
  const energyConfidence = clamp(duration / 12) * (level > 1e-5 ? 1 : 0.15);
  const envelope = spectralOnsetEnvelope(samples, sampleRate);
  const tempo = detectTempo(envelope, sampleRate / envelope.hop, clamp(duration / 12));
  const energyStabilityScore = energyStability(samples, sampleRate);
  const tempoFit = tempo.bpm == null ? 0 : clamp(1 - Math.abs(tempo.bpm - 122) / 100);
  const rhythmStrength = clamp(tempo.score || 0);
  const danceability = tempo.bpm == null ? null : Number(clamp(
    0.38 * rhythmStrength + 0.27 * tempoFit + 0.20 * energyStabilityScore + 0.15 * tempo.bandAgreement
  ).toFixed(4));
  // Deliberately capped: this is a rhythm/energy proxy, not a learned perceptual model.
  const danceabilityConfidence = tempo.bpm == null ? 0 : Math.min(0.3, tempo.confidence * 0.3);

  return {
    features: {
      ...(tempo.bpm == null ? {} : { bpm: tempo.bpm }),
      energy,
      ...(danceability == null ? {} : { danceability }),
      audioFeatureMethod: 'multiband-spectral-flux-v4',
      danceabilityMethod: 'rhythm-energy proxy; not a perceptual classifier',
      audioTempoDiagnostics: {
        onsetCorrelation: Number(tempo.correlation.toFixed(3)),
        rhythmStrength: Number(rhythmStrength.toFixed(3)),
        bandAgreement: Number(tempo.bandAgreement.toFixed(3)),
        peakContrast: Number(tempo.peakContrast.toFixed(3)),
        octaveAmbiguity: Number(tempo.octaveAmbiguity.toFixed(3)),
        alternateBpm: tempo.alternateBpm,
        energyStability: Number(energyStabilityScore.toFixed(3)),
        tempoFit: Number(tempoFit.toFixed(3))
      },
      audioFeatureConfidence: {
        bpm: Number(tempo.confidence.toFixed(3)),
        energy: Number(energyConfidence.toFixed(3)),
        ...(danceability == null ? {} : { danceability: Number(danceabilityConfidence.toFixed(3)) })
      }
    },
    diagnostics: {
      durationSeconds: Number(duration.toFixed(2)),
      rms: Number(level.toFixed(6)),
      onsetCorrelation: Number(tempo.correlation.toFixed(3)),
      rhythmStrength: Number(rhythmStrength.toFixed(3)),
      bandAgreement: Number(tempo.bandAgreement.toFixed(3)),
      peakContrast: Number(tempo.peakContrast.toFixed(3)),
      tempoOctaveAmbiguity: Number(tempo.octaveAmbiguity.toFixed(3)),
      alternateBpm: tempo.alternateBpm
    }
  };
}

module.exports = { analyzePcm };
