/* Pocu Music — экран жанра (подборка, entity layout) */
window.PocuGenreUI = (() => {
  let els = {};
  let initialized = false;
  let currentGenre = null;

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

    const screen = document.createElement('div');
    screen.className = 'genre-overlay';
    screen.id = 'genreScreen';
    screen.setAttribute('aria-hidden', 'true');
    screen.innerHTML = `
      <div class="genre-overlay-inner entity-page">
        <div class="entity-header">
          <button class="back-btn entity-back" id="genreBackBtn" aria-label="Назад">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none"
                 stroke="currentColor" stroke-width="2"
                 stroke-linecap="round" stroke-linejoin="round">
              <path d="m15 18-6-6 6-6"/>
            </svg>
            <span>Назад</span>
          </button>
          <div class="entity-cover-wrap">
            <div class="entity-cover" id="genreCover"></div>
          </div>
          <div class="entity-meta">
            <div class="entity-type">Подборка</div>
            <h1 class="entity-title" id="genreName">—</h1>
            <div class="entity-sub" id="genreSub"></div>
            <div class="entity-info" id="genreInfo"></div>
            <div class="entity-actions" id="genreActions"></div>
          </div>
        </div>
        <div class="entity-tracks" id="genreTracks"></div>
      </div>
    `;
    document.body.appendChild(screen);

    els = {
      screen:  screen,
      back:    screen.querySelector('#genreBackBtn'),
      cover:   screen.querySelector('#genreCover'),
      name:    screen.querySelector('#genreName'),
      sub:     screen.querySelector('#genreSub'),
      info:    screen.querySelector('#genreInfo'),
      actions: screen.querySelector('#genreActions'),
      tracks:  screen.querySelector('#genreTracks')
    };

    els.back.addEventListener('click', close);

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && currentGenre) close();
    });

    window.PocuPlayer.subscribe(state => {
      if (currentGenre) PocuTrackCard.syncPlaying(els.tracks, state);
    });

    window.PocuStore.subscribe(state => {
      if (currentGenre) PocuTrackCard.syncHearts(els.tracks, state.favorites);
    });

    /* Закрываем оверлей при клике на табы сайдбара (capture = до app.js) */
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.tab-item, #sidebarSettingsBtn')) return;
      if (currentGenre) close();
    }, true);
  }

  function open(genre) {
    if (!initialized) init();
    if (!genre) return;

    const tracks = window.PocuLibrary.all().filter(t => t.genre === genre && t.preview);
    if (!tracks.length) return;

    currentGenre = genre;

    /* Same generated artwork as the genre tile. */
    els.cover.classList.add("genre-art");
    els.cover.style.backgroundImage = genreArtwork(genre);
    els.cover.textContent = "";

    /* Заголовок / подпись / инфо */
    els.name.textContent = genre;
    els.sub.textContent = `${tracks.length} ${plural(tracks.length)}`;

    const totalSec = tracks.reduce((s, t) => s + (t.duration || 0), 0);
    const totalMin = Math.round(totalSec / 60);
    const infoParts = [];
    if (totalMin > 0) infoParts.push(`${totalMin} мин.`);
    els.info.textContent = infoParts.join(' • ');

    /* Кнопки */
    els.actions.replaceChildren();
    const playAll = document.createElement('button');
    playAll.className = 'btn btn-primary';
    playAll.textContent = 'Играть всё';
    playAll.addEventListener('click', () => window.PocuPlayer.playQueue(tracks, 0, { type: 'genre', title: genre }));

    const shuffleBtn = document.createElement('button');
    shuffleBtn.className = 'btn btn-secondary btn-icon-only shuffle-icon-btn';
    shuffleBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7h2.5a5 5 0 0 1 3.5 1.5l6 7a5 5 0 0 0 3.5 1.5H21"/><path d="m17 13 4 4-4 4"/><path d="M3 17h2.5a5 5 0 0 0 3.5-1.5l6-7A5 5 0 0 1 18.5 7H21"/><path d="m17 3 4 4-4 4"/></svg>';
    shuffleBtn.setAttribute('aria-label', '\u041f\u0435\u0440\u0435\u043c\u0435\u0448\u0430\u0442\u044c');
    shuffleBtn.addEventListener('click', () => {
      const s = [...tracks].sort(() => Math.random() - 0.5);
      window.PocuPlayer.playQueue(s, 0, { type: 'genre', title: genre });
    });

    els.actions.append(playAll, shuffleBtn);

    /* Треки */
    els.tracks.replaceChildren();
    const frag = document.createDocumentFragment();
    tracks.forEach((t, i) => {
      frag.appendChild(PocuTrackCard.create(t, {
        index: i,
        onPlay: () => window.PocuPlayer.play(t)
      }));
    });
    els.tracks.appendChild(frag);

    window.PocuLayers?.front?.(els.screen);

    els.screen.classList.add('open');
    els.screen.setAttribute('aria-hidden', 'false');
    document.body.classList.add('genre-open');

    requestAnimationFrame(() => {
      const inner = els.screen.querySelector('.genre-overlay-inner');
      if (inner) inner.scrollTop = 0;
    });

    PocuTrackCard.syncPlaying(els.tracks, window.PocuPlayer.getState());
    PocuTrackCard.syncHearts(els.tracks, window.PocuStore.favorites.all());
  }

  function close() {
    if (!els.screen) return;
    currentGenre = null;
    window.PocuLayers?.reset?.(els.screen);
    els.screen.classList.remove('open');
    els.screen.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('genre-open');
  }

  function plural(n) {
    const m = n % 100;
    if (m >= 11 && m <= 14) return '\u0442\u0440\u0435\u043a\u043e\u0432';
    const l = n % 10;
    if (l === 1) return '\u0442\u0440\u0435\u043a';
    if (l >= 2 && l <= 4) return '\u0442\u0440\u0435\u043a\u0430';
    return '\u0442\u0440\u0435\u043a\u043e\u0432';
  }

  return { init, open, close };
})();
