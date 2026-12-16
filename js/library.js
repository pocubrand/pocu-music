/* Pocu Music — локальная библиотека из audio/library.json */
window.PocuLibrary = (() => {
  let tracks  = [];
  let loaded  = false;
  let loading = null;

  async function load() {
    if (loaded)  return tracks;
    if (loading) return loading;

    loading = (async () => {
      try {
        const res = await fetch('./audio/library.json', { cache: 'no-cache' });
        if (!res.ok) throw new Error(`library.json: ${res.status}`);
        const raw = await res.json();

        tracks = raw
          .map(normalize)
          .filter(t => t.preview);
        loaded = true;
        return tracks;
      } catch (e) {
        console.warn('[library] load failed', e);
        tracks = [];
        loaded = true;
        return tracks;
      } finally {
        loading = null;
      }
    })();

    return loading;
  }

  function normalize(raw) {
    return {
      id:          String(raw.id ?? raw.preview ?? ''),
      title:       raw.title  || 'Без названия',
      artist:      raw.artist || 'Неизвестный исполнитель',
      album:       raw.album  || '',
      trackNumber: Number(raw.trackNumber) || 0,
      artwork:     raw.artwork || '',
      preview:     raw.preview || '',
      duration:    Number(raw.duration) || 0,
      genre:       raw.genre || '',
      year:        Number(raw.year) || 0,
      releaseDate: String(raw.releaseDate || ''),
      bpm:         Number(raw.bpm) > 0 ? Number(raw.bpm) : null,
      tempoStability: raw.tempoStability == null || !Number.isFinite(Number(raw.tempoStability)) ? null : Math.max(0, Math.min(1, Number(raw.tempoStability))),
      tempo:       Number(raw.tempo) > 0 ? Number(raw.tempo) : null,
      energy:      Number(raw.energy) > 0 ? Number(raw.energy) : null,
      danceability:Number(raw.danceability) > 0 ? Number(raw.danceability) : null,
      valence:     Number(raw.valence) > 0 ? Number(raw.valence) : null,
      acousticness:Number(raw.acousticness) > 0 ? Number(raw.acousticness) : null,
      instrumentalness:Number(raw.instrumentalness) > 0 ? Number(raw.instrumentalness) : null,
      spectralCentroid:Number(raw.spectralCentroid) > 0 ? Number(raw.spectralCentroid) : null,
      spectralSpread:Number(raw.spectralSpread) > 0 ? Number(raw.spectralSpread) : null,
      spectralFlatness:Number(raw.spectralFlatness) > 0 ? Number(raw.spectralFlatness) : null,
      spectralEntropy:Number(raw.spectralEntropy) > 0 ? Number(raw.spectralEntropy) : null,
      spectralFlux:Number(raw.spectralFlux) > 0 ? Number(raw.spectralFlux) : null,
      spectralRolloff:Number(raw.spectralRolloff) > 0 ? Number(raw.spectralRolloff) : null,
      audioAnalysisSeconds:Number(raw.audioAnalysisSeconds) > 0 ? Number(raw.audioAnalysisSeconds) : null,
      audioAnalysisVersion:Number(raw.audioAnalysisVersion) > 0 ? Number(raw.audioAnalysisVersion) : null,
      audioFeatureMethod:String(raw.audioFeatureMethod || ''),
      audioFeatureConfidence:Object.fromEntries(Object.entries(raw.audioFeatureConfidence || {})
        .filter(([, value]) => Number.isFinite(Number(value)))
        .map(([key, value]) => [key, Math.max(0, Math.min(1, Number(value)))])),
      audioTempoDiagnostics:raw.audioTempoDiagnostics && typeof raw.audioTempoDiagnostics === 'object' ? raw.audioTempoDiagnostics : null,
      audioKeyDiagnostics:raw.audioKeyDiagnostics && typeof raw.audioKeyDiagnostics === 'object' ? raw.audioKeyDiagnostics : null,
      key:String(raw.key || ''),
      mode:String(raw.mode || ''),
      isrc:String(raw.isrc || ''),
      loudness:    Number.isFinite(Number(raw.loudness)) && Number(raw.loudness) !== 0 ? Number(raw.loudness) : null,
      mood:        String(raw.mood || ''),
      style:       String(raw.style || ''),
      tags:        Array.isArray(raw.tags) ? raw.tags.map(String) : [],
      artistId:    raw.artistId || '',

      // --- расширенные метаданные (заполняются enrich.js / backfill.js / вручную) ---
      featArtists:     Array.isArray(raw.featArtists) ? raw.featArtists.map(String) : [],
      musicBy:         String(raw.musicBy         || ''),
      lyricsBy:        String(raw.lyricsBy        || ''),
      label:           String(raw.label           || ''),
      phonogramSource: String(raw.phonogramSource || ''),
      creditsSource:   String(raw.creditsSource || ''),
      creditsSources:  Array.isArray(raw.creditsSources) ? raw.creditsSources.map(String) : [],
      creditsMatchStatus: String(raw.creditsMatchStatus || ''),
      creditsRetrievedAt: String(raw.creditsRetrievedAt || ''),
      lyrics:          String(raw.lyrics          || '')
    };
  }

  function all()      { return tracks.slice(); }
  function get(id)    { return tracks.find(t => t.id === id) || null; }
  function byIds(ids) {
    const set = new Set(ids);
    return tracks.filter(t => set.has(t.id));
  }

  /* Треки альбома в правильном порядке */
  function tracksForAlbum(artist, album) {
    if (!album) return [];
    return tracks
      .filter(t => (t.artist || '') === artist && (t.album || '') === album)
      .sort((a, b) => {
        const na = a.trackNumber || 999;
        const nb = b.trackNumber || 999;
        return na - nb;
      });
  }

  /* Список всех альбомов: [{ artist, album, cover, trackCount }] */
  function allAlbums() {
    const map = new Map();
    for (const t of tracks) {
      if (!t.album) continue;
      const key = `${t.artist}::${t.album}`;
      if (!map.has(key)) {
        map.set(key, { artist: t.artist, album: t.album, cover: '', trackCount: 0 });
      }
      const item = map.get(key);
      item.trackCount++;
      if (!item.cover && t.artwork) item.cover = t.artwork;
    }
    return [...map.values()];
  }

  function search(q) {
    const s = (q || '').trim().toLowerCase();
    if (!s) return [];
    return tracks.filter(t =>
      t.title.toLowerCase().includes(s) ||
      t.artist.toLowerCase().includes(s) ||
      t.album.toLowerCase().includes(s) ||
      (t.featArtists && t.featArtists.some(a => a.toLowerCase().includes(s)))
    );
  }

  return { load, all, get, byIds, tracksForAlbum, allAlbums, search };
})();