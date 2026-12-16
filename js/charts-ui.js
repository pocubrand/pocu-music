/* Pocu Music вЂ” СЌРєСЂР°РЅ В«Р§Р°СЂС‚С‹В» */
window.PocuChartsUI = (() => {
  let els = {};
  let initialized = false;

  function genreArtwork(genre) {
    let seed = 2166136261;
    for (let i = 0; i < genre.length; i++) { seed ^= genre.charCodeAt(i); seed = Math.imul(seed, 16777619); }
    const palettes = [
      ['#102b66','#367ee8','#79d9ff','#c6f4ff'], ['#32145f','#8b45d6','#ed70c5','#ffc3e8'],
      ['#073f4c','#0da6a0','#67e3cb','#d0fff2'], ['#4b2030','#d34e72','#ffad72','#ffe0b0'],
      ['#1d285b','#5366d9','#9aabff','#e1e6ff'], ['#3b245e','#9866b8','#e3a8df','#ffe0f4'],
      ['#163d38','#3b9b78','#a4db8b','#e6ffd0'], ['#4a2b17','#c77a36','#f1c16d','#fff0c4']
    ];
    const c = palettes[(seed >>> 0) % palettes.length];
    const v = (seed >>> 5) % 4, angle = (seed >>> 9) % 360, shift = (seed >>> 13) % 90 - 45;
    const shapes = ['M320 92 C405 126 535 204 518 326 C503 435 411 518 303 532 C204 544 112 459 119 346 C126 240 223 122 320 92Z','M82 356 C124 226 222 114 352 139 C471 161 565 277 511 382 C461 480 338 535 223 486 C128 445 51 452 82 356Z','M320 86 C388 185 528 208 526 329 C524 446 408 526 320 526 C232 526 96 446 114 319 C131 201 254 176 320 86Z','M103 291 C133 177 262 121 362 157 C474 197 548 289 506 391 C461 500 325 535 219 478 C123 426 76 389 103 291Z'];
    const bx = 410 + (seed % 90), by = 130 + ((seed >>> 11) % 90);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${c[0]}"/><stop offset=".55" stop-color="${c[1]}"/><stop offset="1" stop-color="${c[2]}"/></linearGradient><linearGradient id="glass" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${c[3]}" stop-opacity=".95"/><stop offset=".38" stop-color="${c[2]}" stop-opacity=".72"/><stop offset="1" stop-color="${c[1]}" stop-opacity=".88"/></linearGradient><linearGradient id="line" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity=".08"/></linearGradient></defs><rect width="640" height="640" fill="url(#bg)"/><circle cx="${120 + (seed % 400)}" cy="${90 + ((seed >>> 7) % 430)}" r="${105 + ((seed >>> 17) % 80)}" fill="${c[3]}" opacity=".12"/><g transform="translate(${shift} 0) rotate(${angle} 320 320)"><path d="${shapes[v]}" fill="url(#glass)"/><path d="M145 318 C170 218 250 164 331 168 C412 172 474 226 493 293" fill="none" stroke="url(#line)" stroke-width="7" stroke-linecap="round"/><path d="M161 389 C229 466 349 484 435 410" fill="none" stroke="#fff" stroke-opacity=".34" stroke-width="3" stroke-linecap="round"/><ellipse cx="265" cy="236" rx="68" ry="19" transform="rotate(-24 265 236)" fill="#fff" opacity=".24"/><ellipse cx="265" cy="236" rx="35" ry="7" transform="rotate(-24 265 236)" fill="#fff" opacity=".46"/><circle cx="${bx}" cy="${by}" r="${18 + ((seed >>> 19) % 18)}" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="3"/><circle cx="${bx}" cy="${by}" r="5" fill="#fff" opacity=".85"/></g><path d="M0 0H640V640H0Z" fill="none" stroke="#fff" stroke-opacity=".1" stroke-width="2"/></svg>`;
    return `url("data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}")`;
  }

  function init() {
    if (initialized) return;
    initialized = true;

    els = {
      genresGrid: document.getElementById('chartsGenres'),
      chartList:  document.getElementById('chartsTopList'),
      chartEmpty: document.getElementById('chartsTopEmpty'),
      newList:    document.getElementById('chartsNewList'),
      newEmpty:   document.getElementById('chartsNewEmpty'),
      allGenres: document.getElementById('allGenresList'), allNew: document.getElementById('allNoveltiesList'),
      allGenresScreen: document.getElementById('allGenresScreen'), allNewScreen: document.getElementById('allNoveltiesScreen')
    };

    renderGenres();
    loadChart();
    loadNew();

    document.addEventListener('pocu:auth', () => { loadChart(); loadNew(); });
    document.getElementById('chartsGenresAllBtn')?.addEventListener('click', () => openAll('genres'));
    document.getElementById('chartsNewAllBtn')?.addEventListener('click', () => openAll('new'));
    document.getElementById('allGenresBackBtn')?.addEventListener('click', () => closeAll('genres'));
    document.getElementById('allNoveltiesBackBtn')?.addEventListener('click', () => closeAll('new'));
    document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeAll('genres'); closeAll('new'); } });
    document.addEventListener('click', e => { if (e.target.closest('.tab-item, #sidebarSettingsBtn')) { closeAll('genres'); closeAll('new'); } }, true);

    // РЎРёРЅС…СЂРѕРЅРёР·Р°С†РёСЏ СЃРµСЂРґРµС‡РµРє С‡Р°СЂС‚Р° РїСЂРё Р»СЋР±С‹С… РёР·РјРµРЅРµРЅРёСЏС… РёР·Р±СЂР°РЅРЅРѕРіРѕ
    // (РєР»РёРє РїРѕ СЃРµСЂРґРµС‡РєСѓ, РєРѕРЅС‚РµРєСЃС‚РЅРѕРµ РјРµРЅСЋ, СЃРёРЅРє РёР· РѕР±Р»Р°РєР° Рё С‚.Рґ.)
    if (window.PocuStore) {
      window.PocuStore.subscribe(state => {
        if (els.chartList) {
          window.PocuTrackCard?.syncHearts?.(els.chartList, state.favorites);
        }
      });
    }

    // РЎРёРЅС…СЂРѕРЅРёР·Р°С†РёСЏ play/pause РёРєРѕРЅРѕРє (Р§Р°СЂС‚ РЅРµРґРµР»Рё + РќРѕРІРёРЅРєРё)
    if (window.PocuPlayer?.subscribe) {
      window.PocuPlayer.subscribe(state => syncPlayingAll(state));
    }
  }

  /* ---------- РЎРёРЅС…СЂРѕРЅРёР·Р°С†РёСЏ play/pause ---------- */
  function syncPlayingAll(state) {
    if (els.chartList) window.PocuTrackCard?.syncPlaying?.(els.chartList, state);
    const activeId = state.track ? String(state.track.id) : null;
    [els.newList, els.allNew].filter(Boolean).forEach(root => root.querySelectorAll('.home-tile[data-id]').forEach(tile => tile.classList.toggle('playing', !!(activeId && tile.dataset.id === activeId && state.playing))));
    const source = state.source || {};
    [els.genresGrid, els.allGenres].filter(Boolean).forEach(root => root.querySelectorAll('.home-tile[data-genre]').forEach(tile => tile.classList.toggle('playing', !!(state.playing && source.type === 'genre' && source.title === tile.dataset.genre))));
  }

  /* ---------- РџРѕРґР±РѕСЂРєРё: С‚Р°Р№Р»С‹ РєР°Рє РЅР° Р“Р»Р°РІРЅРѕР№ ---------- */
  function renderGenres() {
    if (!els.genresGrid) return;
    const counts = new Map();
    window.PocuLibrary.all().forEach(track => { if (track.genre && track.preview) counts.set(track.genre, (counts.get(track.genre) || 0) + 1); });
    const genres = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    [els.genresGrid, els.allGenres].filter(Boolean).forEach(root => { root.replaceChildren(); genres.forEach(([genre, count]) => root.appendChild(createGenreTile(genre, count))); });
    if (window.PocuPlayer?.getState) syncPlayingAll(window.PocuPlayer.getState());
  }

  function createGenreTile(genre, count) {
    const tile = document.createElement('button');
    tile.type = 'button'; tile.className = 'home-tile'; tile.dataset.genre = genre;
    const artWrap = document.createElement('div'); artWrap.className = 'home-tile-art-wrap';
    const art = document.createElement('div'); art.className = 'home-tile-art genre-art'; art.style.backgroundImage = genreArtwork(genre);
    const artContent = document.createElement('div'); artContent.className = 'genre-art-content'; artContent.innerHTML = ''; art.appendChild(artContent); artWrap.appendChild(art);
    const info = document.createElement('div'); info.className = 'home-tile-info';
    const text = document.createElement('div'); text.className = 'home-tile-text';
    const name = document.createElement('div'); name.className = 'home-tile-name'; name.textContent = genre;
    const subtitle = document.createElement('div'); subtitle.className = 'home-tile-artist'; subtitle.textContent = count + ' ' + plural(count);
    text.append(name, subtitle); info.appendChild(text); tile.append(artWrap, info);
    const genreTracks = () => window.PocuLibrary.all().filter(track => track.genre === genre && track.preview);
    window.PocuTileUI?.enhance?.(tile, { artWrap, info, showMenu: false, playbackSource: { type: 'genre', title: genre }, onPlay: () => { const tracks = genreTracks(); if (tracks.length) window.PocuPlayer.playQueue(tracks, 0, { type: 'genre', title: genre }); } });
    tile.addEventListener('click', () => window.PocuGenreUI?.open?.(genre));
    return tile;
  }

  function plural(n) {
    const m = n % 100;
    if (m >= 11 && m <= 14) return '\u0442\u0440\u0435\u043a\u043e\u0432';
    const l = n % 10;
    if (l === 1) return '\u0442\u0440\u0435\u043a';
    if (l >= 2 && l <= 4) return '\u0442\u0440\u0435\u043a\u0430';
    return '\u0442\u0440\u0435\u043a\u043e\u0432';
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
    );
  }

  /* ---------- Р§Р°СЂС‚ РЅРµРґРµР»Рё ---------- */
  async function loadChart() {
    if (!els.chartList) return;
    let items = [];
    try {
      const cloud = await window.PocuSupabase?.fetchTopTracks?.(7, 15);
      if (cloud && cloud.length) {
        items = cloud.map(x => ({ track: window.PocuLibrary.get(x.trackId), plays: x.plays })).filter(x => x.track);
      }
    } catch (e) { console.warn('[charts] loadChart:', e); }

    if (!items.length) {
      const stats = window.PocuStore.skipStats.all();
      items = Object.entries(stats)
        .filter(([, s]) => s.plays > 0)
        .sort((a, b) => b[1].plays - a[1].plays)
        .slice(0, 15)
        .map(([id, s]) => ({ track: window.PocuLibrary.get(id), plays: s.plays }))
        .filter(x => x.track);
    }

    if (!items.length) {
      els.chartList.hidden = true;
      els.chartEmpty.hidden = false;
      return;
    }

    els.chartEmpty.hidden = true;
    els.chartList.hidden = false;
    els.chartList.replaceChildren();

    const tracks = items.map(x => x.track);
    items.forEach((x, i) => {
      const row = document.createElement('div');
      row.className = 'chart-row';

      const pos = document.createElement('div');
      pos.className = 'chart-position';
      pos.textContent = String(i + 1);

      const card = PocuTrackCard.create(x.track, {
        index: i,
        onPlay: () => window.PocuPlayer.play(x.track)
      });

      row.append(pos, card);
      els.chartList.appendChild(row);
    });

    // РџРѕСЃР»Рµ СЂРµРЅРґРµСЂР° вЂ” СЃРёРЅС…СЂРѕРЅРёР·РёСЂСѓРµРј СЃРµСЂРґРµС‡РєРё Рё play/pause
    window.PocuTrackCard?.syncHearts?.(els.chartList, window.PocuStore.favorites.all());
    if (window.PocuPlayer?.getState) syncPlayingAll(window.PocuPlayer.getState());
  }

  /* ---------- РќРѕРІРёРЅРєРё ---------- */
  async function loadNew() {
    if (!els.newList) return;
    let items = [];
    try {
      const cloud = await window.PocuSupabase?.fetchNewTracks?.(30, 100);
      if (cloud && cloud.length) items = cloud.map(x => window.PocuLibrary.get(x.trackId)).filter(Boolean);
    } catch (e) { console.warn('[charts] loadNew:', e); }
    if (!items.length) items = window.PocuLibrary.all().slice(-100).reverse();
    if (!items.length) { els.newList.hidden = true; els.newEmpty.hidden = false; return; }
    els.newEmpty.hidden = true;
    els.newList.hidden = false;
    [els.newList, els.allNew].filter(Boolean).forEach(root => { root.replaceChildren(); items.forEach(track => root.appendChild(createNoveltyTile(track, items))); });

    // РџРѕСЃР»Рµ СЂРµРЅРґРµСЂР° вЂ” СЃРёРЅС…СЂРѕРЅРёР·РёСЂСѓРµРј play/pause
    if (window.PocuPlayer?.getState) syncPlayingAll(window.PocuPlayer.getState());
  }

  function createNoveltyTile(track, list) {
    const el = document.createElement('div');
    el.className = 'home-tile';
    el.dataset.id = track.id;

    const artWrap = document.createElement('div');
    artWrap.className = 'home-tile-art-wrap';

    const art = document.createElement('div');
    art.className = 'home-tile-art';
    if (track.artwork) art.style.backgroundImage = `url("${track.artwork}")`;

    const overlay = document.createElement('div');
    overlay.className = 'home-tile-play-overlay';
    overlay.innerHTML = `
      <svg class="icon-play"  viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
      <svg class="icon-pause" viewBox="0 0 24 24" fill="currentColor"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>`;
    artWrap.append(art, overlay);

    const info = document.createElement('div');
    info.className = 'home-tile-info';
    const text = document.createElement('div');
    text.className = 'home-tile-text';

    const name = document.createElement('div');
    name.className = 'home-tile-name';
    name.textContent = track.title;

    const artist = document.createElement('div');
    artist.className = 'home-tile-artist';
    window.PocuArtists?.renderInline?.(artist, track);

    text.append(name, artist);
    info.appendChild(text);
    el.append(artWrap, info);
    window.PocuTileUI?.enhance?.(el, { artWrap, info, menuTrack: track, onPlay: () => window.PocuPlayer.play(track) });
    el.addEventListener('click', event => {
      if (event.target.closest('.home-tile-artist span, .tile-menu, .home-tile-play-overlay')) return;
      if (event.target.closest('.home-tile-name')) {
        if (track.album) window.PocuAlbumUI?.open?.(track.artist, track.album);
        else window.PocuTrackUI?.open?.(track.id);
        return;
      }
      window.PocuPlayer.play(track);
    });
    return el;
  }

  function openAll(kind) { const screen = kind === 'genres' ? els.allGenresScreen : els.allNewScreen; if (!screen) return; closeAll(kind === 'genres' ? 'new' : 'genres'); window.PocuLayers?.front?.(screen); screen.classList.add('open'); screen.setAttribute('aria-hidden', 'false'); document.body.classList.add('playlist-open'); }
  function closeAll(kind) { const screen = kind === 'genres' ? els.allGenresScreen : els.allNewScreen; if (!screen?.classList.contains('open')) return; window.PocuLayers?.reset?.(screen); screen.classList.remove('open'); screen.setAttribute('aria-hidden', 'true'); if (![els.allGenresScreen, els.allNewScreen].some(item => item?.classList.contains('open'))) document.body.classList.remove('playlist-open'); }
  return { init, openAll, closeAll, genreArtwork };
})();