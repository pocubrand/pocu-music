/* Pocu Music — поиск треков + артистов */
window.PocuSearch = (() => {
  let els = {};
  let initialized = false;

  function init() {
    if (initialized) return;
    initialized = true;

    els = {
      form:            document.getElementById('searchForm'),
      input:           document.getElementById('searchInput'),
      clear:           document.getElementById('clearBtn'),
      initial:         document.getElementById('searchInitial'),
      artistsBlock:    document.getElementById('searchArtists'),
      artistsList:     document.getElementById('searchArtistsList'),
      playlistsBlock:  document.getElementById('searchPlaylists'),
      playlistsList:   document.getElementById('searchPlaylistsList'),
      albumsBlock:     document.getElementById('searchAlbums'),
      albumsList:      document.getElementById('searchAlbumsList'),
      profilesBlock:   document.getElementById('searchProfiles'),
      profilesList:    document.getElementById('searchProfilesList'),
      results:         document.getElementById('results')
    };

    if (!els.input) return;

    window.PocuPlayer?.subscribe?.(state => {
      if (els.results) window.PocuTrackCard?.syncPlaying?.(els.results, state);
    });

    const handler = debounce(handleInput, 120);
    els.input.addEventListener('input', handler);

    els.clear?.addEventListener('click', () => {
      els.input.value = '';
      handleInput();
      els.input.focus();
    });
  }

  function handleInput() {
    const q = els.input.value.trim();
    els.clear.hidden = !q;

    if (!q) {
      playlistReqId++;
      profileReqId++;
      els.initial.hidden = false;
      els.artistsBlock.hidden = true;
      els.albumsBlock.hidden = true;
      els.playlistsBlock.hidden = true;
      els.profilesBlock.hidden = true;
      els.results.innerHTML = '';
      return;
    }

    els.initial.hidden = true;
    renderArtists(q);
    renderAlbums(q);
    renderTracks(q);
    renderPlaylists(q);
    renderProfiles(q);
  }

  /* ---------- Артисты ---------- */
  function renderArtists(q) {
    const lower = q.toLowerCase();
    const lib = window.PocuLibrary.all();

    // Собираем всех уникальных артистов из библиотеки
    const artistMap = new Map();
    lib.forEach(t => {
      const parts = window.PocuArtists.splitTrackArtists(t);
      parts.forEach(name => {
        if (!artistMap.has(name)) artistMap.set(name, []);
        artistMap.get(name).push(t);
      });
    });

    // Матчим: имя артиста ИЛИ любой трек этого артиста содержит запрос
    const matches = [];
    for (const [name, tracks] of artistMap.entries()) {
      const nameLow    = name.toLowerCase();
      const nameMatch  = nameLow.includes(lower);
      const trackMatch = tracks.some(t => t.title.toLowerCase().includes(lower));
      if (!nameMatch && !trackMatch) continue;

      const pocu = window.PocuArtists.get(name);
      matches.push({
        id: pocu?.id || name,
        name: pocu?.name || capitalize(name),
        photo: pocu?.photo || tracks.find(t => t.artwork)?.artwork || '',
        matchedTracks: tracks
      });
    }

    // Pocu-артисты вперёд
    matches.sort((a, b) => {
      const aF = window.PocuArtists.get(a.id) ? 0 : 1;
      const bF = window.PocuArtists.get(b.id) ? 0 : 1;
      return aF - bF;
    });

    if (!matches.length) {
      els.artistsBlock.hidden = true;
      return;
    }

    els.artistsBlock.hidden = false;
    els.artistsList.replaceChildren();
    matches.slice(0, 8).forEach(a => {
      els.artistsList.appendChild(createArtistTile(a));
    });
  }

  function createArtistTile(a) {
    const tile = document.createElement('div');
    tile.className = 'home-tile';
    tile.setAttribute('role', 'button');
    tile.setAttribute('tabindex', '0');

    const artWrap = document.createElement('div');
    artWrap.className = 'home-tile-art-wrap home-tile-art-wrap--round';

    const art = document.createElement('div');
    art.className = 'home-tile-art home-tile-art--round';
    if (a.photo) art.style.backgroundImage = `url("${a.photo}")`;
    else {
      art.classList.add('home-tile-art--placeholder');
      art.textContent = a.name.slice(0, 1).toUpperCase();
    }
    artWrap.appendChild(art);

    const info = document.createElement('div');
    info.className = 'home-tile-info';
    const text = document.createElement('div');
    text.className = 'home-tile-text';

    const name = document.createElement('div');
    name.className = 'home-tile-name';
    name.textContent = a.name;

    const sub = document.createElement('div');
    sub.className = 'home-tile-artist';
    sub.textContent = '';

    text.append(name, sub);
    info.appendChild(text);
    tile.append(artWrap, info);
    const artistTracks = () => { const playable = list => (list || []).filter(track => typeof track?.preview === 'string' && track.preview.trim()); const popular = playable(window.PocuArtists?.popularTracksFor?.(a.id)); if (popular.length) return popular.slice(0, 5); const registered = playable(window.PocuArtists?.tracksFor?.(a.id)); if (registered.length) return registered.slice(0, 5); return playable(a.matchedTracks).slice(0, 5); };
    window.PocuTileUI?.enhance?.(tile, {
      artWrap, info,
      showMenu: false, playbackSource: { type: 'artist', title: a.name },
      onPlay: () => { const tracks = artistTracks(); if (tracks.length) window.PocuPlayer.playQueue(tracks, 0, { type: 'artist', title: a.name }); }
    });
    tile.addEventListener('click', () => window.PocuArtistUI?.openArtist?.(a.id));
    tile.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); window.PocuArtistUI?.openArtist?.(a.id); } });
    return tile;
  }

  /* ---------- Альбомы ---------- */
  function renderAlbums(q) {
    const lower = q.toLowerCase();
    const matches = window.PocuLibrary.allAlbums().filter(a =>
      String(a.album || '').toLowerCase().includes(lower)
      || String(a.artist || '').toLowerCase().includes(lower)
    ).slice(0, 12);
    if (!matches.length) { els.albumsBlock.hidden = true; return; }
    els.albumsBlock.hidden = false;
    els.albumsList.replaceChildren();
    matches.forEach(album => {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'home-tile';
      tile.dataset.album = album.album; tile.dataset.artist = album.artist;
      const artWrap = document.createElement('div');
      artWrap.className = 'home-tile-art-wrap';
      const art = document.createElement('div');
      art.className = 'home-tile-art';
      if (album.cover) art.style.backgroundImage = `url("${album.cover}")`;
      else { art.classList.add('home-tile-art--placeholder'); art.textContent = (album.album || '?').slice(0,1).toUpperCase(); }
      artWrap.appendChild(art);
      const info = document.createElement('div');
      info.className = 'home-tile-info';
      const text = document.createElement('div');
      text.className = 'home-tile-text';
      const title = document.createElement('div');
      title.className = 'home-tile-name';
      title.textContent = album.album;
      const sub = document.createElement('div');
      sub.className = 'home-tile-artist';
      window.PocuArtists?.renderInline?.(sub, { artist: album.artist });
      text.append(title, sub);
      info.appendChild(text);
      tile.append(artWrap, info);
      const albumTracks = () => window.PocuLibrary.all().filter(t => t.album === album.album && t.artist === album.artist);
      window.PocuTileUI?.enhance?.(tile, {
        artWrap, info,
        playbackSource: { type: 'album', title: album.album },
        getMenuTrack: () => albumTracks()[0] || null,
        onPlay: () => { const tracks = albumTracks(); if (tracks.length) window.PocuPlayer.playQueue(tracks, 0, { type: 'album', title: album.album }); }
      });
      tile.addEventListener('click', () => window.PocuAlbumUI?.open?.(album.artist, album.album));
      els.albumsList.appendChild(tile);
    });
  }

  /* ---------- Треки ---------- */
  function normalizeSearch(value) {
    return String(value || '').toLocaleLowerCase('ru')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }

  function scoreTrack(track, query) {
    const title = normalizeSearch(track.title);
    const artist = normalizeSearch(track.artist);
    const album = normalizeSearch(track.album);
    const feats = normalizeSearch((track.featArtists || []).join(' '));
    const tokens = query.split(' ').filter(Boolean);
    const titleScore = title === query ? 120 : title.startsWith(query) ? 95 : title.includes(query) ? 75 : 0;
    const artistScore = artist === query ? 105 : artist.startsWith(query) ? 85 : artist.includes(query) ? 65 : 0;
    const albumScore = album === query ? 70 : album.startsWith(query) ? 55 : album.includes(query) ? 40 : 0;
    const featScore = feats.includes(query) ? 35 : 0;
    const tokenScore = tokens.every(token => [title, artist, album, feats].some(field => field.includes(token))) ? tokens.length * 8 : 0;
    return Math.max(titleScore, artistScore, albumScore, featScore) + tokenScore;
  }

  function renderTracks(q) {
    const query = normalizeSearch(q);
    const tracks = window.PocuLibrary.all()
      .map((track, index) => ({ track, index, score: scoreTrack(track, query) }))
      .filter(item => item.score > 0)
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .slice(0, 100)
      .map(item => item.track);
    els.results.replaceChildren();

    if (!tracks.length) {
      els.results.innerHTML = `<div class="state-block"><div class="state-title">Ничего не найдено</div><div class="state-sub">Попробуй другое название</div></div>`;
      return;
    }

    tracks.forEach((track, i) => {
      els.results.appendChild(PocuTrackCard.create(track, {
        index: i,
        onPlay: () => window.PocuPlayer.play(track)
      }));
    });
  }

  let playlistReqId = 0;
  async function renderPlaylists(q) {
    const myId = ++playlistReqId;
    if (!navigator.onLine) {
      els.playlistsBlock.hidden = false;
      els.playlistsList.innerHTML = '<p class="hint">Публичные плейлисты недоступны офлайн</p>';
      return;
    }
    if (!window.PocuSupabase?.fetchPublicPlaylists) { els.playlistsBlock.hidden = true; return; }
    let list = [];
    try { list = await window.PocuSupabase.fetchPublicPlaylists(q, 30); } catch (e) { console.warn('[search] fetchPublicPlaylists:', e); }
    if (myId !== playlistReqId) return;
    console.log('[search] public playlists found:', list.length, list.map(p => p.name));
    if (!list.length) { els.playlistsBlock.hidden = true; return; }
    els.playlistsBlock.hidden = false;
    els.playlistsList.replaceChildren();
    list.forEach(pl => els.playlistsList.appendChild(createPlaylistTile(pl)));
  }

  let profileReqId = 0;
  async function renderProfiles(q) {
    const reqId = ++profileReqId;
    if (!window.PocuSupabase?.fetchPublicProfiles) { els.profilesBlock.hidden = true; return; }
    const profiles = await window.PocuSupabase.fetchPublicProfiles(q, 12);
    if (reqId !== profileReqId || els.input.value.trim() !== q) return;
    if (!profiles.length) { els.profilesBlock.hidden = true; return; }
    els.profilesBlock.hidden = false;
    els.profilesList.replaceChildren();
    profiles.forEach(profile => {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'home-tile';
      const artWrap = document.createElement('div');
      artWrap.className = 'home-tile-art-wrap home-tile-art-wrap--round';
      const art = document.createElement('div');
      art.className = 'home-tile-art home-tile-art--round';
      if (profile.avatarUrl) art.style.backgroundImage = `url("${profile.avatarUrl}")`;
      else { art.classList.add('home-tile-art--placeholder'); art.textContent = (profile.displayName || '?').slice(0,1).toUpperCase(); }
      artWrap.appendChild(art);
      const info = document.createElement('div');
      info.className = 'home-tile-info';
      const name = document.createElement('div');
      name.className = 'home-tile-name';
      name.textContent = profile.displayName;
      const sub = document.createElement('div');
      sub.className = 'home-tile-artist';
      sub.textContent = 'Пользователь';
      const text = document.createElement('div');
      text.className = 'home-tile-text';
      text.append(name, sub);
      info.appendChild(text);
      tile.append(artWrap, info);
      const profileTracks = () => (profile.playlists || []).flatMap(pl => (pl.trackIds || []).map(id => window.PocuLibrary.get(id)).filter(Boolean));
      window.PocuTileUI?.enhance?.(tile, {
        artWrap, info,
        getMenuTrack: () => profileTracks()[0] || null,
        onPlay: () => { const tracks = profileTracks(); if (tracks.length) window.PocuPlayer.playQueue(tracks, 0, { type: 'playlist', title: profile.displayName }); }
      });
      tile.addEventListener('click', () => window.PocuProfileUI?.openPublicProfile?.(profile.id));
      els.profilesList.appendChild(tile);
    });
  }

  function createPlaylistTile(pl) {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'home-tile';

    const artWrap = document.createElement('div');
    artWrap.className = 'home-tile-art-wrap';
    const art = document.createElement('div');
    art.className = 'home-tile-art';
    if (pl.coverUrl) art.style.backgroundImage = `url("${pl.coverUrl}")`;
    else {
      art.classList.add('home-tile-art--placeholder');
      art.textContent = (pl.name || '?').slice(0, 1).toUpperCase();
      art.style.background = 'linear-gradient(135deg, #7c5cff, #ff409e)';
    }
    artWrap.appendChild(art);

    const myId = window.PocuSupabase.getUser()?.id;
    const isOwn = myId && pl.authorId === myId;
    if (isOwn) {
      const badge = document.createElement('div');
      badge.className = 'playlist-public-badge';
      badge.style.background = 'rgba(124,92,255,.95)';
      badge.textContent = 'Мой';
      badge.style.fontSize = '9px';
      badge.style.fontWeight = '700';
      badge.style.width = 'auto';
      badge.style.padding = '0 6px';
      badge.style.borderRadius = '6px';
      artWrap.appendChild(badge);
    }

    const info = document.createElement('div');
    info.className = 'home-tile-info';
    const text = document.createElement('div');
    text.className = 'home-tile-text';
    const name = document.createElement('div');
    name.className = 'home-tile-name';
    name.textContent = pl.name;
    const sub = document.createElement('div');
    sub.className = 'home-tile-artist';
    sub.textContent = isOwn
      ? `Мой плейлист · ${pl.trackIds.length} трек.`
      : `${pl.authorName || 'Аноним'} · ${pl.trackIds.length} трек.`;
    text.append(name, sub);
    info.appendChild(text);
    tile.append(artWrap, info);

    const playlistTracks = () => (pl.trackIds || []).map(id => window.PocuLibrary.get(id)).filter(Boolean);
    window.PocuTileUI?.enhance?.(tile, {
      artWrap, info,
      showMenu: false, playbackSource: { type: 'playlist', title: pl.name },
      getMenuTrack: () => playlistTracks()[0] || null,
      onPlay: () => { const tracks = playlistTracks(); if (tracks.length) window.PocuPlayer.playQueue(tracks, 0, { type: 'playlist', title: pl.name }); }
    });
    // Свой открываем в режиме 'own', чужой — в 'public'
    tile.addEventListener('click', () => {
      if (isOwn) window.PocuPlaylistsUI?.openPlaylist?.(pl.id, 'own');
      else       window.PocuPlaylistsUI?.openPlaylist?.(pl.id, 'public');
    });
    return tile;
  }

  function capitalize(s) {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function debounce(fn, ms) {
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  }

  return { init };
})();