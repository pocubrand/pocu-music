/* Pocu Music — Recommendation Core
 * Independent engines for personalized recommendations, similarity and discovery.
 * Uses only verified library metadata and first-party listening signals.
 */
window.PocuRecommendations = (() => {
  const DAY = 86400000;
  const clamp = (n, min = 0, max = 1) => Math.max(min, Math.min(max, n));
  const norm = value => String(value || '').trim().toLocaleLowerCase();
  const unique = values => [...new Set((values || []).map(norm).filter(Boolean))];

  function artists(track) {
    const fromLibrary = window.PocuArtists?.splitTrackArtists?.(track);
    return unique([...(Array.isArray(fromLibrary) ? fromLibrary : []), track?.artist, ...(track?.featArtists || [])]);
  }

  function library() {
    return window.PocuLibrary?.all?.().filter(t => t && t.preview) || [];
  }

  const FEATURE_SCALES = {
    bpm: 220, tempo: 220, tempoStability: 1, energy: 1, danceability: 1,
    valence: 1, acousticness: 1, instrumentalness: 1, loudness: 60, year: 100,
    spectralCentroid: 10000, spectralSpread: 10000, spectralFlatness: 1,
    spectralEntropy: 1.5, spectralFlux: 0.1, spectralRolloff: 16000
  };
  const FEATURE_WEIGHTS = {
    bpm: 1.35, tempo: 1.25, tempoStability: 0.7, energy: 0.9, danceability: 0.75,
    valence: 0.65, acousticness: 0.7, instrumentalness: 0.65,
    loudness: 0.7, year: 0.2, spectralCentroid: 1.05,
    spectralSpread: 0.85, spectralFlatness: 0.75, spectralEntropy: 0.7,
    spectralFlux: 0.65, spectralRolloff: 0.8
  };
  const featureVectorCache = new WeakMap();

  function featureReliability(track, key) {
    const explicit = Number(track?.audioFeatureConfidence?.[key]);
    if (Number.isFinite(explicit)) return clamp(explicit);
    if (key.startsWith('spectral')) {
      const seconds = Number(track?.audioAnalysisSeconds) || 0;
      return seconds > 0 ? clamp(seconds / 12, 0.35, 0.85) : 0.45;
    }
    return 0.55;
  }

  function tempoSimilarity(a, b) {
    const left = Number(a), right = Number(b);
    if (!(left > 0) || !(right > 0)) return null;
    const ratio = left / right;
    if (Math.abs(ratio - 1) <= 0.035) return 1;
    if (Math.abs(ratio - 2) <= 0.07 || Math.abs(ratio - 0.5) <= 0.035) return 0.84;
    const distance = Math.min(
      Math.abs(left - right),
      Math.abs(left - right * 2),
      Math.abs(left * 2 - right)
    ) / Math.max(left, right);
    return clamp(1 - distance * 1.8);
  }

  function featureVector(track) {
    if (!track || typeof track !== 'object') return {};
    const signature = Object.keys(FEATURE_SCALES)
      .map(key => track[key] == null ? '' : String(track[key])).join('|')
      + '|' + String(track.audioAnalysisSeconds || '')
      + '|' + JSON.stringify(track.audioFeatureConfidence || {});
    const cached = featureVectorCache.get(track);
    if (cached?.signature === signature) return cached.vector;

    const out = {};
    for (const [key, scale] of Object.entries(FEATURE_SCALES)) {
      const confidence = featureReliability(track, key);
      if (confidence < (key === 'bpm' ? 0.6 : 0.3)) continue;
      const value = Number(track[key]);
      if (track[key] != null && Number.isFinite(value) && value !== 0) {
        out[key] = key === 'loudness'
          ? clamp((value + scale) / scale, 0, 1)
          : key === 'year'
            ? clamp((value - 1950) / scale, 0, 1)
            : clamp(value / scale, 0, 1);
      }
    }
    featureVectorCache.set(track, { signature, vector: out });
    return out;
  }

  function signals() {
    const store = window.PocuStore;
    const all = library();
    const byId = new Map(all.map(t => [String(t.id), t]));
    const stats = store?.skipStats?.all?.() || {};
    const recent = store?.recent?.all?.() || [];
    const favorites = new Set(store?.favorites?.all?.() || []);
    const disliked = new Set(store?.disliked?.all?.() || []);
    const favArtists = new Set(unique(store?.favoriteArtists?.all?.() || []));
    const prefs = store?.preferences?.get?.() || {};
    const preferredGenres = new Set(unique(prefs.genres || []));
    const preferredArtists = new Set(unique(prefs.artists || []));
    const genreLong = new Map(), artistLong = new Map();
    const genreNow = new Map(), artistNow = new Map();
    const genreCatalog = new Map();
    const durationSamples = [];
    const featureTotals = new Map(), featureWeights = new Map();
    const keyProfile = new Map();
    let tonalTrackCount = 0;

    const add = (map, key, value) => {
      if (!key || !Number.isFinite(value) || value <= 0) return;
      map.set(key, (map.get(key) || 0) + value);
    };

    for (const track of all) {
      const genreKey = norm(track.genre);
      if (genreKey) genreCatalog.set(genreKey, (genreCatalog.get(genreKey) || 0) + 1);
      const s = stats[track.id] || {};
      const plays = Math.max(0, Number(s.plays) || 0);
      const complete = Math.max(0, Number(s.complete) || 0);
      const skips = Math.max(0, Number(s.skips) || 0);
      const positive = Math.log1p(plays + complete * 1.5);
      const negative = Math.min(1.5, skips / Math.max(1, plays + skips));
      const explicitlyPreferred = preferredGenres.has(norm(track.genre))
        || artists(track).some(a => preferredArtists.has(a) || favArtists.has(a));
      const weight = disliked.has(track.id) ? 0
        : Math.max(0, positive - negative)
          + (favorites.has(track.id) ? 2.5 : 0)
          + (explicitlyPreferred ? 3 : 0);
      add(genreLong, norm(track.genre), weight);
      for (const a of artists(track)) add(artistLong, a, weight);
      const vector = featureVector(track);
      const keyConfidence = Number(track.audioFeatureConfidence?.key);
      const hasVerifiedKey = Boolean(track.key && track.mode
        && Number.isFinite(keyConfidence) && keyConfidence >= 0.65);
      if (hasVerifiedKey) tonalTrackCount++;
      if (weight > 0) {
        for (const [key, value] of Object.entries(vector)) {
          const featureWeight = weight * featureReliability(track, key);
          featureTotals.set(key, (featureTotals.get(key) || 0) + value * featureWeight);
          featureWeights.set(key, (featureWeights.get(key) || 0) + featureWeight);
        }
        if (hasVerifiedKey) {
          const keyId = String(track.key).trim() + ':' + norm(track.mode);
          keyProfile.set(keyId, (keyProfile.get(keyId) || 0) + weight * keyConfidence);
        }
      }
      if (complete > 0 && track.duration > 0) durationSamples.push({ duration: track.duration, weight: Math.min(complete, 8) });
    }

    const now = Date.now();
    const seenRecent = new Map();
    for (const item of recent.slice(0, 300)) {
      const track = byId.get(String(item.id));
      if (!track) continue;
      const age = Math.max(0, now - (Number(item.t) || now));
      const recency = Math.exp(-age / (5 * DAY));
      const count = seenRecent.get(track.id) || 0;
      seenRecent.set(track.id, count + 1);
      const weight = recency / (1 + count * 0.65);
      add(genreNow, norm(track.genre), weight);
      for (const a of artists(track)) add(artistNow, a, weight);
    }

    const featureProfile = {};
    for (const [key, total] of featureTotals) featureProfile[key] = total / featureWeights.get(key);
    const behaviorCount = Object.values(stats).reduce((sum, item) =>
      sum + Math.max(0, Number(item?.plays) || 0) + Math.max(0, Number(item?.complete) || 0)
        + Math.max(0, Number(item?.skips) || 0), 0);
    const tasteSignalCount = behaviorCount + favorites.size * 2 + favArtists.size * 2
      + preferredGenres.size * 2 + preferredArtists.size * 2 + recent.length * 0.5;
    const lyricCoverage = all.length
      ? all.filter(track => String(track.lyrics || '').trim().length >= 80).length / all.length : 0;
    const audioFeatureCoverage = all.length
      ? all.filter(track => Object.keys(featureVector(track)).length > 0).length / all.length : 0;
    const confidence = clamp(1 - Math.exp(-tasteSignalCount / 8), 0, 1);
    return { all, stats, favorites, disliked, favArtists, preferredGenres, preferredArtists,
      genreLong, artistLong, genreNow, artistNow, genreCatalog, durationSamples, featureProfile, keyProfile,
      coldStart: tasteSignalCount < 1, tasteSignalCount, confidence,
      metadataCoverage: { lyrics: lyricCoverage, audioFeatures: audioFeatureCoverage,
        tonalProfile: all.length ? tonalTrackCount / all.length : 0 },
      tonalKeyCount: keyProfile.size,
      recentIds: new Set(recent.slice(0, 12).map(r => String(r.id))) };
  }

  function normalizedAffinity(longMap, nowMap, key) {
    const longTotal = [...longMap.values()].reduce((a, b) => a + b, 0);
    const nowTotal = [...nowMap.values()].reduce((a, b) => a + b, 0);
    const long = longTotal ? (longMap.get(key) || 0) / Math.sqrt(longTotal) : 0;
    const current = nowTotal ? (nowMap.get(key) || 0) / Math.sqrt(nowTotal) : 0;
    return long * 0.65 + current * 1.35;
  }

  function preferredDuration(profile) {
    const values = profile.durationSamples;
    if (!values.length) return 0;
    let total = 0, weight = 0;
    for (const item of values) { total += item.duration * item.weight; weight += item.weight; }
    return weight ? total / weight : 0;
  }

  function featureDistance(key, a, b) {
    if (key === 'bpm' || key === 'tempo') {
      const score = tempoSimilarity(a[key], b[key]);
      return score == null ? null : 1 - score;
    }
    const av = featureVector(a)[key], bv = featureVector(b)[key];
    return Number.isFinite(av) && Number.isFinite(bv) ? Math.abs(av - bv) : null;
  }

  function featureSimilarity(a, b) {
    const av = featureVector(a), bv = featureVector(b);
    const shared = Object.keys(av).filter(key => Object.prototype.hasOwnProperty.call(bv, key));
    let total = 0, weighted = 0;
    for (const key of shared) {
      const distance = featureDistance(key, a, b);
      if (distance == null) continue;
      const reliability = Math.min(featureReliability(a, key), featureReliability(b, key));
      const weight = (FEATURE_WEIGHTS[key] || 0.5) * reliability;
      weighted += (1 - distance) * weight;
      total += weight;
    }
    return total > 0 ? weighted / total : null;
  }

  function profileFeatureSimilarity(track, profile) {
    const vector = featureVector(track);
    let total = 0, weighted = 0;
    for (const [key, value] of Object.entries(vector)) {
      if (!Number.isFinite(profile.featureProfile[key])) continue;
      const distance = key === 'bpm' || key === 'tempo'
        ? 1 - tempoSimilarity(track[key], profile.featureProfile[key] * FEATURE_SCALES[key])
        : Math.abs(value - profile.featureProfile[key]);
      const weight = (FEATURE_WEIGHTS[key] || 0.5) * featureReliability(track, key);
      weighted += (1 - distance) * weight;
      total += weight;
    }
    return total > 0 ? clamp(weighted / total) : null;
  }

  function harmonicProfileFit(track, profile) {
    if (!track?.key || !track?.mode || !profile.keyProfile?.size) return null;
    let total = 0, weighted = 0;
    for (const [keyId, weight] of profile.keyProfile) {
      const [key, mode] = keyId.split(':');
      const compatibility = harmonicCompatibility(track, {
        key, mode, audioFeatureConfidence: { key: 0.9 }
      });
      if (compatibility == null) continue;
      weighted += compatibility * weight;
      total += weight;
    }
    return total > 0 ? weighted / total : null;
  }

  function personalizedScore(track, profile) {
    const genre = norm(track.genre);
    let score = 0.08;
    score += normalizedAffinity(profile.genreLong, profile.genreNow, genre) * 2.2;
    if (profile.preferredGenres.has(genre)) score += 1.8;

    for (const artist of artists(track)) {
      score += normalizedAffinity(profile.artistLong, profile.artistNow, artist) * 1.7;
      if (profile.favArtists.has(artist) || profile.preferredArtists.has(artist)) score += 1.2;
    }
    if (track.artistId && (profile.favArtists.has(norm(track.artistId)) || profile.preferredArtists.has(norm(track.artistId)))) score += 1.2;
    if (profile.favorites.has(track.id)) score += 0.55;
    const soundFit = profileFeatureSimilarity(track, profile);
    if (soundFit != null) score += (soundFit - 0.5) * 1.1;
    const tonalFit = harmonicProfileFit(track, profile);
    if (tonalFit != null) score += (tonalFit - 0.5) * 0.65;

    const s = profile.stats[track.id] || {};
    const plays = Number(s.plays) || 0, skips = Number(s.skips) || 0;
    if (plays + skips >= 2) score -= Math.min(1.5, skips / (plays + skips) * 1.8);
    if (profile.recentIds.has(String(track.id))) score -= 0.9;

    const targetDuration = preferredDuration(profile);
    if (targetDuration && track.duration) {
      const distance = Math.abs(track.duration - targetDuration) / Math.max(targetDuration, 1);
      score += Math.max(-0.25, 0.25 - distance * 0.5);
    }
    return score;
  }

  function artistSimilarity(a, b) {
    const aa = artists(a), bb = new Set(artists(b));
    if (!aa.length || !bb.size) return 0;
    const shared = aa.filter(x => bb.has(x)).length;
    return shared / Math.max(aa.length, bb.size);
  }

  const GENRE_FAMILIES = [
    ['hip-hop/rap', 'hip-hop', 'alternative rap', 'phonk'],
    ['latin', 'urbano latino', 'brazilian funk'],
    ['electronic', 'dance', 'electronic/pop'],
    ['alternative', 'alternative rock', 'indie rock', 'indie pop'],
    ['pop', 'ruspop', 'indie pop', 'electronic/pop'],
    ['r&b/soul', 'hip-hop/rap', 'pop']
  ];

  function genreSimilarity(a, b) {
    const left = norm(a), right = norm(b);
    if (!left || !right) return null;
    if (left === right) return 1;
    return GENRE_FAMILIES.some(group => group.includes(left) && group.includes(right)) ? 0.58 : 0;
  }

  const LYRIC_STOPWORDS = new Set(('и в во не что он на я с со как а то все она так его но да ты к у же вы за бы по только ее мне было вот от меня еще нет о из ему теперь когда даже ну вдруг ли если уже или ни быть был была были это этот эта эти их они мы наш ваш мой твой свой себя для до после над под при про без между через там тут где кто чем чтобы потому такой такая такие который которая которые one the and you your me my we our it is are was were be to of in on for with that this i am im dont cant love yeah oh baby wanna gonna got get').split(' '));

  function buildLyricVectors(tracks) {
    const documents = new Map();
    const documentFrequency = new Map();
    for (const track of tracks) {
      const text = String(track?.lyrics || '').toLocaleLowerCase();
      if (text.length < 80) continue;
      const tokens = text.match(/[\p{L}\p{N}]{3,}/gu) || [];
      const counts = new Map();
      for (const token of tokens) {
        if (LYRIC_STOPWORDS.has(token)) continue;
        counts.set(token, (counts.get(token) || 0) + 1);
      }
      if (counts.size < 8) continue;
      documents.set(String(track.id), counts);
      for (const token of counts.keys()) documentFrequency.set(token, (documentFrequency.get(token) || 0) + 1);
    }
    const total = Math.max(1, documents.size);
    const vectors = new Map();
    for (const [id, counts] of documents) {
      const vector = new Map();
      let normSquared = 0;
      for (const [token, count] of counts) {
        const tf = 1 + Math.log(count);
        const idf = Math.log(1 + total / (1 + documentFrequency.get(token)));
        const weight = tf * idf;
        vector.set(token, weight);
        normSquared += weight * weight;
      }
      vectors.set(id, { values: vector, norm: Math.sqrt(normSquared) });
    }
    return vectors;
  }

  let lyricVectorCache = null;

  function lyricCorpusSignature(tracks) {
    let hash = 2166136261;
    const feed = value => {
      const text = String(value ?? '');
      for (let i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      hash ^= 0xff;
      hash = Math.imul(hash, 16777619);
    };
    for (const track of tracks) {
      feed(track?.id);
      feed(track?.lyrics);
    }
    return tracks.length + ':' + (hash >>> 0);
  }

  function getLyricVectors(source, tracks) {
    const corpus = tracks.some(track => String(track.id) === String(source?.id))
      ? tracks
      : [source, ...tracks];
    const signature = lyricCorpusSignature(corpus);
    if (lyricVectorCache?.signature === signature) return lyricVectorCache.vectors;
    const vectors = buildLyricVectors(corpus);
    lyricVectorCache = { signature, vectors };
    return vectors;
  }

  function lyricSimilarity(a, b, vectors) {
    const left = vectors.get(String(a?.id)), right = vectors.get(String(b?.id));
    if (!left || !right || !left.norm || !right.norm) return null;
    const [small, large] = left.values.size <= right.values.size
      ? [left.values, right.values] : [right.values, left.values];
    let dot = 0;
    for (const [token, weight] of small) dot += weight * (large.get(token) || 0);
    return dot > 0 ? clamp(dot / (left.norm * right.norm), 0, 1) : 0;
  }

  function harmonicCompatibility(a, b) {
    const confidenceA = Number(a?.audioFeatureConfidence?.key);
    const confidenceB = Number(b?.audioFeatureConfidence?.key);
    if (!a?.key || !b?.key || !a?.mode || !b?.mode
        || !Number.isFinite(confidenceA) || !Number.isFinite(confidenceB)
        || confidenceA < 0.65 || confidenceB < 0.65) return null;
    const wheel = {
      'C:major': 8, 'G:major': 9, 'D:major': 10, 'A:major': 11, 'E:major': 12, 'B:major': 1,
      'F#:major': 2, 'C#:major': 3, 'G#:major': 4, 'D#:major': 5, 'A#:major': 6, 'F:major': 7,
      'A:minor': 8, 'E:minor': 9, 'B:minor': 10, 'F#:minor': 11, 'C#:minor': 12, 'G#:minor': 1,
      'D#:minor': 2, 'A#:minor': 3, 'F:minor': 4, 'C:minor': 5, 'G:minor': 6, 'D:minor': 7
    };
    const left = wheel[a.key + ':' + a.mode], right = wheel[b.key + ':' + b.mode];
    if (!left || !right) return null;
    const leftMode = a.mode === 'major' ? 'B' : 'A';
    const rightMode = b.mode === 'major' ? 'B' : 'A';
    if (left === right && leftMode === rightMode) return 1;
    if (left === right) return 0.92;
    const distance = Math.min((left - right + 12) % 12, (right - left + 12) % 12);
    return distance === 1 && leftMode === rightMode ? 0.82 : null;
  }

  function similarityScore(source, candidate, lyricVectors) {
    let score = 0, evidence = 0;
    const genreMatch = genreSimilarity(source.genre, candidate.genre);
    if (genreMatch != null) {
      score += genreMatch * 0.42;
      evidence += 0.42;
    }
    const artist = artistSimilarity(source, candidate);
    if (artist > 0) { score += artist * 0.32; evidence += 0.32; }
    if (source.duration > 0 && candidate.duration > 0) {
      const relative = Math.abs(source.duration - candidate.duration) / Math.max(source.duration, candidate.duration);
      score += Math.max(0, 1 - relative * 2) * 0.08;
      evidence += 0.08;
    }
    const soundSimilarity = featureSimilarity(source, candidate);
    if (soundSimilarity != null) {
      score += soundSimilarity * 0.65;
      evidence += 0.65;
    }
    if (source.mood && candidate.mood && norm(source.mood) === norm(candidate.mood)) {
      score += 0.08; evidence += 0.08;
    }
    if (source.style && candidate.style && norm(source.style) === norm(candidate.style)) {
      score += 0.08; evidence += 0.08;
    }
    const sourceTags = new Set(unique(source.tags || []));
    const candidateTags = new Set(unique(candidate.tags || []));
    if (sourceTags.size && candidateTags.size) {
      const overlap = [...sourceTags].filter(tag => candidateTags.has(tag)).length;
      const tagSimilarity = overlap / new Set([...sourceTags, ...candidateTags]).size;
      score += tagSimilarity * 0.12; evidence += 0.12;
    }
    const harmony = harmonicCompatibility(source, candidate);
    if (harmony != null) { score += harmony * 0.18; evidence += 0.18; }
    const lyricsMatch = lyricSimilarity(source, candidate, lyricVectors);
    if (lyricsMatch != null) { score += lyricsMatch * 0.18; evidence += 0.18; }
    if (source.album && candidate.album && norm(source.artist) === norm(candidate.artist)
        && norm(source.album) === norm(candidate.album)) {
      score += 0.05; evidence += 0.05;
    }
    return evidence ? score / evidence * (0.65 + evidence * 0.35) : 0;
  }

  function diversify(scored, count, maxArtistShare = 0.25, maxGenreShare = 0.65) {
    const output = [], used = new Set(), artistCounts = new Map(), genreCounts = new Map();
    const artistTarget = Math.max(1, Math.ceil(count * maxArtistShare));
    const genreTarget = Math.max(1, Math.ceil(count * maxGenreShare));
    while (output.length < count) {
      let best = null, bestAdjusted = -Infinity;
      for (const item of scored) {
        if (used.has(item.track.id)) continue;
        const trackArtists = artists(item.track);
        const artistConcentration = trackArtists.reduce((m, a) => Math.max(m, artistCounts.get(a) || 0), 0);
        const genre = norm(item.track.genre);
        const genreConcentration = genre ? (genreCounts.get(genre) || 0) : 0;
        const artistPenalty = Math.max(0, artistConcentration - artistTarget + 1) * 0.65;
        const genrePenalty = Math.max(0, genreConcentration - genreTarget + 1) * 0.45;
        const adjusted = item.score - artistPenalty - genrePenalty;
        if (adjusted > bestAdjusted) { best = item; bestAdjusted = adjusted; }
      }
      if (!best) break;
      used.add(best.track.id);
      output.push(best.track);
      for (const a of artists(best.track)) artistCounts.set(a, (artistCounts.get(a) || 0) + 1);
      const genre = norm(best.track.genre);
      if (genre) genreCounts.set(genre, (genreCounts.get(genre) || 0) + 1);
    }
    return output;
  }

  function stableDailyTieBreak(id) {
    const day = Math.floor(Date.now() / DAY);
    const input = String(id) + ':' + day;
    let hash = 2166136261;
    for (let i = 0; i < input.length; i++) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function recommendations(count = 20) {
    const profile = signals();
    if (!profile.all.length) return [];
    const eligible = profile.all.filter(t => !profile.disliked.has(t.id));
    const fresh = eligible.filter(t => !profile.recentIds.has(String(t.id)));
    const pool = fresh.length ? fresh : eligible;
    const scored = pool
      .map(track => {
        const genreCount = profile.genreCatalog.get(norm(track.genre)) || 0;
        const catalogPrior = Math.sqrt(genreCount / Math.max(1, profile.all.length));
        const personalScore = personalizedScore(track, profile);
        const score = catalogPrior * (1 - profile.confidence) + personalScore * profile.confidence;
        return { track, score };
      })
      .sort((a, b) => b.score - a.score || stableDailyTieBreak(a.track.id) - stableDailyTieBreak(b.track.id));
    return diversify(scored, count, 0.25);
  }

  function similar(source, count = 20) {
    if (!source) return [];
    const profile = signals();
    const eligible = profile.all.filter(t => t.id !== source.id && !profile.disliked.has(t.id));
    const fresh = eligible.filter(t => !profile.recentIds.has(String(t.id)));
    const pool = fresh.length ? fresh : eligible;
    const lyricVectors = getLyricVectors(source, profile.all);
    const scored = pool
      .map(track => ({ track, score: similarityScore(source, track, lyricVectors) }))
      .filter(item => item.score >= 0.18)
      .sort((a, b) => b.score - a.score || stableDailyTieBreak(a.track.id) - stableDailyTieBreak(b.track.id));
    return diversify(scored, count, 0.35, 0.75);
  }

  function discovery(count = 20) {
    const profile = signals();
    if (!profile.all.length) return [];
    const played = new Set(Object.entries(profile.stats)
      .filter(([, s]) => (Number(s.plays) || 0) + (Number(s.skips) || 0) > 0)
      .map(([id]) => id));
    const scored = profile.all.filter(t => !profile.disliked.has(t.id)
      && !profile.favorites.has(t.id)
      && !played.has(String(t.id)) && !profile.recentIds.has(String(t.id)))
      .map(track => {
        const genre = norm(track.genre);
        const genreAffinity = normalizedAffinity(profile.genreLong, profile.genreNow, genre);
        const artistAffinity = artists(track).reduce((sum, a) => sum + normalizedAffinity(profile.artistLong, profile.artistNow, a), 0);
        const familiarGenre = profile.preferredGenres.has(genre) || genreAffinity > 0.15;
        const genreCount = profile.genreCatalog.get(genre) || 1;
        const discoveryPrior = 1 / Math.sqrt(genreCount);
        const personalizedDiscovery = (familiarGenre ? 0.5 : 1.1)
          + genreAffinity * 0.35 + artistAffinity * 0.15;
        const score = discoveryPrior * (1 - profile.confidence)
          + personalizedDiscovery * profile.confidence;
        return { track, score };
      })
      .sort((a, b) => b.score - a.score || stableDailyTieBreak(a.track.id) - stableDailyTieBreak(b.track.id));
    return diversify(scored, count, 0.2, 0.35);
  }

  function pulseFromTrack(source, count = 20) {
    if (!source || count <= 0) return [];
    const output = [source];
    const used = new Set([String(source.id)]);
    const append = (items, limit) => {
      let added = 0;
      for (const track of items) {
        const id = String(track.id);
        if (used.has(id)) continue;
        used.add(id);
        output.push(track);
        if (++added >= limit || output.length >= count) break;
      }
    };

    // Start close to the seed track, then gradually widen into personal taste
    // and finally introduce tracks outside the user's established listening map.
    append(similar(source, count), Math.min(8, count - 1));
    append(recommendations(count), Math.min(7, count - output.length));
    append(discovery(count), count - output.length);
    return output.slice(0, count);
  }

  function explain(track) {
    const profile = signals();
    if (profile.favorites.has(track?.id)) return 'В избранном';
    const shared = artists(track || {}).filter(a => profile.artistLong.has(a) || profile.artistNow.has(a));
    if (shared.length) return 'Знакомый исполнитель';
    const soundFit = profileFeatureSimilarity(track, profile);
    if (soundFit != null && soundFit >= 0.78) return 'Близкие музыкальные характеристики';
    const tonalFit = harmonicProfileFit(track, profile);
    if (tonalFit != null && tonalFit >= 0.9) return 'Гармонически близкая тональность';
    if (track?.mood && profile.all.some(t => norm(t.mood) === norm(track.mood) && (profile.favorites.has(t.id) || (Number(profile.stats[t.id]?.plays) || 0) > 0))) return 'Знакомое настроение';
    const genre = norm(track?.genre);
    if (genre && (profile.genreLong.has(genre) || profile.genreNow.has(genre) || profile.preferredGenres.has(genre))) return 'Похоже на ваши жанровые предпочтения';
    return 'Новый трек для знакомства';
  }

  return { recommendations, similar, discovery, pulseFromTrack, explain, profile: signals,
    harmonicCompatibility, featureSimilarity, tempoSimilarity };
})();
