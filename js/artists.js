/* Pocu Music — локальная библиотека артистов из audio/artists.json */
window.PocuArtists = (() => {
  let artists = [];
  let byId    = new Map();
  let byName  = new Map();
  let loaded  = false;
  let loading = null;

  // Разделители коллабораций: "&", ",", ";", "feat", "ft", "with", "vs", "x"
  const COLLAB_SPLIT = /\s*(?:&|,|;|\bfeat\.?\b|\bft\.?\b|\bwith\b|\bvs\.?\b|\bx\b)\s*/i;

  async function load() {
    if (loaded)  return artists;
    if (loading) return loading;

    loading = (async () => {
      try {
        const res = await fetch('./audio/artists.json', { cache: 'no-cache' });
        if (!res.ok) throw new Error(`artists.json: ${res.status}`);
        const raw = await res.json();

        const arr = Array.isArray(raw) ? raw : Object.values(raw);
        artists = arr.map(normalize).filter(a => a.id);

        byId = new Map(artists.map(a => [a.id, a]));
        byName = new Map();
        for (const a of artists) {
          byName.set(a.name.toLowerCase(), a);
          for (const al of a.aliases) {
            byName.set(String(al).toLowerCase(), a);
          }
        }

        loaded = true;
        return artists;
      } catch (e) {
        console.warn('[artists] load failed', e);
        artists = [];
        loaded = true;
        return artists;
      } finally {
        loading = null;
      }
    })();

    return loading;
  }

  function normalize(raw) {
    return {
      id:       String(raw.id || raw.name || '').trim(),
      name:     raw.name || raw.id || 'Без имени',
      bio:      raw.bio || '',
      photo:    raw.photo || '',
      links:    (raw.links && typeof raw.links === 'object') ? raw.links : {},
      featured: !!raw.featured,
      aliases:  Array.isArray(raw.aliases) ? raw.aliases.map(String) : []
    };
  }

  function all()      { return artists.slice(); }
  function featured() { return artists.filter(a => a.featured); }
  function get(id)    { return byId.get(String(id)) || null; }

  /* ---------- разбор строки артиста трека ----------
     Возвращает имена в ОРИГИНАЛЬНОМ регистре (как в track.artist). */
  function splitArtists(artistField) {
    if (!artistField) return [];
    return String(artistField)
      .split(COLLAB_SPLIT)
      .map(s => s.trim())
      .filter(Boolean);
  }

  /* ---------- относится ли трек к этому артисту ---------- */
  function trackMatchesArtist(track, artist) {
    if (!track || !artist) return false;

    // 1. artistId — самый надёжный способ
    if (track.artistId && String(track.artistId) === String(artist.id)) return true;

    const trackArtistLow = String(track.artist || '').toLowerCase().trim();
    if (!trackArtistLow) return false;

    const artistNames = new Set([
      artist.name.toLowerCase(),
      ...artist.aliases.map(a => String(a).toLowerCase())
    ]);

    // 2. Точное совпадение
    if (artistNames.has(trackArtistLow)) return true;

    // 3. Разбор коллабов
    for (const p of splitArtists(trackArtistLow)) {
      if (artistNames.has(p.toLowerCase())) return true;
    }

    return false;
  }

  /* ---------- "основной" артист трека (для совместимости) ---------- */
  function matchTrack(track) {
    if (!track) return null;
    if (track.artistId && byId.has(String(track.artistId))) {
      return byId.get(String(track.artistId));
    }
    const low = String(track.artist || '').toLowerCase().trim();
    if (!low) return null;
    if (byName.has(low)) return byName.get(low);
    for (const p of splitArtists(low)) {
      const key = p.toLowerCase();
      if (byName.has(key)) return byName.get(key);
    }
    return null;
  }

  /* ---------- все треки артиста (включая коллабы) ---------- */
  function tracksFor(artistId) {
    const artist = get(artistId);
    if (!artist) return [];
    return window.PocuLibrary.all().filter(t => trackMatchesArtist(t, artist));
  }

  function popularTracksFor(artistId) {
    const tracks = tracksFor(artistId).filter(track => track.preview);
    const stats = window.PocuStore?.skipStats?.all?.() || {};
    const score = track => {
      const values = [track.popularity, track.playCount, track.play_count, track.plays, track.listenCount, track.streams, stats[String(track.id)]?.plays];
      return values.reduce((best, value) => { const n = Number(value); return Number.isFinite(n) ? Math.max(best, n) : best; }, 0);
    };
    return tracks.map((track, index) => ({ track, index, score: score(track) })).sort((a, b) => b.score - a.score || a.index - b.index).map(item => item.track);
  }

  /* Возвращает [основной артист, ...фиты] для трека, в оригинальном регистре.
     Учитывает и track.artist (через splitArtists), и track.featArtists.
     Дедупликация — по lowercase (PHARAOH и pharaoh не задвоятся). */
  function splitTrackArtists(track) {
    if (!track) return [];
    const seen = new Set();
    const out = [];
    const add = (name) => {
      if (!name) return;
      const trimmed = String(name).trim();
      if (!trimmed) return;
      const key = trimmed.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push(trimmed);
    };
    splitArtists(track.artist || '').forEach(add);
    if (Array.isArray(track.featArtists)) track.featArtists.forEach(add);
    return out;
  }

  /* Рендерит в container кликабельные имена артистов через запятую.
     Каждое имя открывает страницу артиста. */
  function renderInline(container, track, opts = {}) {
    if (!container) return;
    const { className = '', separator = ', ' } = opts;
    const names = splitTrackArtists(track);
    container.replaceChildren();
    if (!names.length) return;

    if (className) container.className = className;

    names.forEach((name, i) => {
      if (i > 0) container.appendChild(document.createTextNode(separator));
      const span = document.createElement('span');
      span.textContent = name;
      span.style.cursor = 'pointer';
      span.style.textDecoration = 'none';
      span.addEventListener('click', e => {
        e.stopPropagation();
        e.preventDefault();
        window.PocuArtistUI?.openArtist?.(name);
      });
      span.addEventListener('mouseenter', () => { span.style.textDecoration = 'underline'; });
      span.addEventListener('mouseleave', () => { span.style.textDecoration = 'none'; });
      container.appendChild(span);
    });
  }

  return {
    load, all, featured, get,
    matchTrack,          // "первый" артист (совместимость)
    trackMatchesArtist,  // строгая проверка
    tracksFor,
    popularTracksFor,
    splitTrackArtists,
    renderInline,
    splitArtists
  };
})();