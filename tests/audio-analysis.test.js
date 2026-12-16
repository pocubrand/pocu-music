'use strict';

const assert = require('node:assert/strict');
const { analyzePcm } = require('../scripts/audio-analysis');

function clickTrack(bpm, seconds = 12, sampleRate = 11025) {
  const samples = new Float32Array(seconds * sampleRate);
  const interval = 60 / bpm;
  for (let beat = 0; beat < seconds / interval; beat++) {
    const start = Math.round(beat * interval * sampleRate);
    for (let i = 0; i < Math.round(sampleRate * 0.018) && start + i < samples.length; i++) {
      const envelope = Math.exp(-i / (sampleRate * 0.004));
      samples[start + i] += 0.85 * envelope;
    }
  }
  return samples;
}

function variableTempoTrack(segments = [80, 130, 160], secondsPerSegment = 8, sampleRate = 11025) {
  const samples = new Float32Array(segments.length * secondsPerSegment * sampleRate);
  segments.forEach((bpm, segmentIndex) => {
    const interval = 60 / bpm;
    const offset = segmentIndex * secondsPerSegment;
    for (let beat = 0; beat < secondsPerSegment / interval; beat++) {
      const start = Math.round((offset + beat * interval) * sampleRate);
      for (let i = 0; i < Math.round(sampleRate * 0.018) && start + i < samples.length; i++) {
        samples[start + i] += 0.85 * Math.exp(-i / (sampleRate * 0.004));
      }
    }
  });
  return samples;
}

function drumPattern(bpm, seconds = 16, sampleRate = 11025, syncopated = false) {
  const samples = new Float32Array(seconds * sampleRate);
  let seed = 9137;
  const noise = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 1073741823.5 - 1;
  };
  function kick(time, amplitude = 0.9) {
    const start = Math.round(time * sampleRate);
    for (let i = 0; i < sampleRate * 0.13 && start + i < samples.length; i++) {
      const t = i / sampleRate;
      samples[start + i] += amplitude * Math.sin(2 * Math.PI * (58 - 18 * t) * t) * Math.exp(-t * 34);
    }
  }
  function snare(time) {
    const start = Math.round(time * sampleRate);
    for (let i = 0; i < sampleRate * 0.11 && start + i < samples.length; i++) {
      const t = i / sampleRate;
      samples[start + i] += 0.34 * noise() * Math.exp(-t * 48)
        + 0.12 * Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t * 28);
    }
  }
  function hat(time) {
    const start = Math.round(time * sampleRate);
    for (let i = 0; i < sampleRate * 0.025 && start + i < samples.length; i++) {
      samples[start + i] += 0.12 * noise() * Math.exp(-i / (sampleRate * 0.004));
    }
  }
  const beat = 60 / bpm;
  for (let index = 0; index < seconds / beat; index++) {
    const time = index * beat;
    kick(time);
    if (index % 2 === 1) snare(time);
    if (syncopated && index % 4 === 2) snare(time + beat * 0.5);
    hat(time);
    hat(time + beat * 0.5);
  }
  return samples;
}

for (const bpm of [80, 90]) {
  const result = analyzePcm(clickTrack(bpm), 11025);
  assert.ok(result.features.bpm != null, 'BPM should be detected for ' + bpm);
  assert.ok(Math.abs(result.features.bpm - bpm) <= 2,
    'expected ' + bpm + ' BPM, got ' + result.features.bpm);
  assert.ok(result.features.danceability >= 0 && result.features.danceability <= 1,
    'danceability proxy should remain normalized');
  assert.ok(result.features.audioFeatureConfidence.danceability <= 0.3,
    'danceability must remain a low-confidence proxy until a perceptual model is available');
  assert.ok(result.features.audioTempoDiagnostics && Number.isFinite(result.features.audioTempoDiagnostics.onsetCorrelation),
    'tempo diagnostics should be retained for quality checks');
  assert.ok(result.features.audioFeatureConfidence.bpm > 0.2,
    'confidence should be meaningful for ' + bpm + ' BPM');
}

for (const bpm of [65, 175]) {
  const result = analyzePcm(clickTrack(bpm), 11025);
  assert.ok(result.features.bpm == null ? result.diagnostics.tempoOctaveAmbiguity > 0.7 : Math.abs(result.features.bpm - bpm) <= 3,
    'extended tempo range should detect the pulse or withhold an octave-ambiguous result at ' + bpm + ' BPM, got ' + result.features.bpm + ' ' + JSON.stringify(result.diagnostics));
}

for (const bpm of [100, 120, 128]) {
  const result = analyzePcm(drumPattern(bpm), 11025);
  assert.ok(result.features.bpm != null || result.diagnostics.tempoOctaveAmbiguity > 0.7,
    'multiband drum groove should produce a BPM or reject an octave-ambiguous result at ' + bpm + ', got ' + JSON.stringify(result.diagnostics));
  assert.ok(result.features.bpm == null ? result.diagnostics.tempoOctaveAmbiguity > 0.7 : (Math.abs(result.features.bpm - bpm) <= 3 || Math.abs(result.features.bpm - bpm / 2) <= 3),
    'expected drum groove ' + bpm + ' BPM, got ' + result.features.bpm
      + ' diagnostics=' + JSON.stringify(result.diagnostics));
  assert.ok(result.features.audioTempoDiagnostics.bandAgreement > 0,
    'multi-band agreement should be measured');
}

const syncopated = analyzePcm(drumPattern(110, 24, 11025, true), 11025);
assert.ok(syncopated.features.bpm != null && Math.abs(syncopated.features.bpm - 110) <= 3,
  'syncopated groove should retain its underlying pulse bpm=' + syncopated.features.bpm + ' ' + JSON.stringify(syncopated.diagnostics));

const steadyTempo = analyzePcm(clickTrack(120, 24), 11025);
assert.ok(steadyTempo.features.tempoStability >= 0.9,
  'steady pulse should have high tempo stability: ' + JSON.stringify(steadyTempo.diagnostics));
assert.ok(steadyTempo.features.audioFeatureConfidence.tempoStability >= 0.9,
  'tempo stability confidence should reflect all three analysis windows');
const changingTempo = analyzePcm(variableTempoTrack(), 11025);
assert.ok(changingTempo.features.tempoStability != null,
  'long enough tracks should expose tempo stability');
assert.ok(changingTempo.features.tempoStability < steadyTempo.features.tempoStability,
  'changing tempo should score less stable than a constant pulse: steady='
    + steadyTempo.features.tempoStability + ' changing=' + changingTempo.features.tempoStability);

for (const bpm of [120, 140, 160]) {
  const ambiguous = analyzePcm(clickTrack(bpm), 11025);
  assert.ok(ambiguous.features.bpm == null || Math.abs(ambiguous.features.bpm - bpm) <= 2 ||
    Math.abs(ambiguous.features.bpm - bpm / 2) <= 2,
    'octave-ambiguous pulse must be withheld or resolve to a plausible tempo interpretation');
}


function tonalProgression(rootMidi, chords, seconds = 16, sampleRate = 11025) {
  const samples = new Float32Array(seconds * sampleRate);
  const chordSeconds = seconds / chords.length;
  for (let chordIndex = 0; chordIndex < chords.length; chordIndex++) {
    const start = Math.floor(chordIndex * chordSeconds * sampleRate);
    const end = Math.floor((chordIndex + 1) * chordSeconds * sampleRate);
    for (let i = start; i < end; i++) {
      const t = i / sampleRate;
      let value = 0;
      for (const semitone of chords[chordIndex]) {
        const frequency = 440 * Math.pow(2, (rootMidi + semitone - 69) / 12);
        value += 0.22 * Math.sin(2 * Math.PI * frequency * t)
          + 0.07 * Math.sin(2 * Math.PI * frequency * 2 * t);
      }
      samples[i] = value;
    }
  }
  return samples;
}
const cMajor = analyzePcm(tonalProgression(60, [[0,4,7],[5,9,0],[7,11,2],[0,4,7]]), 11025);
assert.equal(cMajor.features.key, 'C', 'C major progression should identify tonic C');
assert.equal(cMajor.features.mode, 'major', 'C major progression should identify major mode');
assert.ok(cMajor.features.audioFeatureConfidence.key >= 0.42, 'clear major key should pass confidence threshold');
const aMinor = analyzePcm(tonalProgression(57, [[0,3,7],[5,8,0],[7,10,2],[0,3,7]]), 11025);
assert.equal(aMinor.features.key, 'A', 'A minor progression should identify tonic A');
assert.equal(aMinor.features.mode, 'minor', 'A minor progression should identify minor mode');
const transposed = analyzePcm(tonalProgression(65, [[0,4,7],[5,9,0],[7,11,2],[0,4,7]]), 11025);
assert.equal(transposed.features.key, 'F', 'transposed major progression should preserve pitch-class transposition');
assert.equal(transposed.features.mode, 'major');
const quietSilenceKey = analyzePcm(new Float32Array(11025 * 10), 11025);
assert.equal(quietSilenceKey.features.key, undefined, 'silence must not produce a key');
assert.equal(quietSilenceKey.features.mode, undefined, 'silence must not produce a mode');

const loud = new Float32Array(11025 * 8).fill(0.5);
const quiet = new Float32Array(11025 * 8).fill(0.01);
const loudResult = analyzePcm(loud, 11025);
const quietResult = analyzePcm(quiet, 11025);
assert.ok(loudResult.features.energy > quietResult.features.energy,
  'louder PCM should produce higher energy');
assert.ok(loudResult.features.energy >= 0 && loudResult.features.energy <= 1);
assert.ok(quietResult.features.energy >= 0 && quietResult.features.energy <= 1);

const silence = analyzePcm(new Float32Array(11025 * 8), 11025);
assert.equal(silence.features.bpm, undefined, 'silence must not produce a BPM');
assert.equal(silence.features.danceability, undefined, 'silence must not produce danceability');
assert.equal(silence.features.energy, 0);

const noise = new Float32Array(11025 * 10);
let seed = 7;
for (let i = 0; i < noise.length; i++) { seed = (seed * 16807) % 2147483647; noise[i] = (seed / 1073741823.5 - 1) * 0.2; }
const noiseResult = analyzePcm(noise, 11025);
assert.equal(noiseResult.features.bpm, undefined, 'aperiodic noise must not produce a confident BPM');
assert.equal(noiseResult.features.key, undefined, 'aperiodic noise must not produce a confident musical key');
assert.equal(noiseResult.features.mode, undefined, 'aperiodic noise must not produce a musical mode');

const tone = new Float32Array(11025 * 10);
for (let i = 0; i < tone.length; i++) tone[i] = 0.2 * Math.sin(2 * Math.PI * 440 * i / 11025);
const toneResult = analyzePcm(tone, 11025);
assert.equal(toneResult.features.bpm, undefined, 'a steady tone must not produce a BPM');

assert.equal(analyzePcm(new Float32Array(11025), 11025).error, 'audio sample is too short');
assert.throws(() => analyzePcm([], 11025), /typed array/);
console.log('Audio analysis tests passed: click tracks, multi-band drum grooves, syncopation, confidence and negative cases.');
