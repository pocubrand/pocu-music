/* Pocu Music — точка входа: таб-бар, роутер, SW, инициализация */
(() => {
  'use strict';

  const SIDEBAR_KEY = 'pocu.sidebar.collapsed';
  try { if (localStorage.getItem(SIDEBAR_KEY) === '1') document.body.classList.add('sidebar-collapsed'); } catch {}

  const sidebarToggle = document.getElementById('sidebarToggle');
  sidebarToggle?.addEventListener('click', () => {
    document.body.classList.toggle('sidebar-collapsed');
    try { localStorage.setItem(SIDEBAR_KEY, document.body.classList.contains('sidebar-collapsed') ? '1' : '0'); } catch {}
  });

  const tabbar  = document.getElementById('tabbar');
  const bubble  = document.getElementById('bubble');
  const main    = document.getElementById('main');
  const items   = [...tabbar.querySelectorAll('.tab-item[data-tab]')];
  const screens = [...document.querySelectorAll('.screen')];

  let BUBBLE = 58;
  const LENS   = 74;
  const tabNames = items.map(i => i.dataset.tab);

  let centers = [], activeIndex = 0, bubbleX = 0, drag = null;

  function measure() {
    items.forEach(it => it.style.transform = '');
    const barRect = tabbar.getBoundingClientRect();
    /* читаем актуальную ширину капсулы из CSS */
    if (bubble) {
      const bw = bubble.getBoundingClientRect().width;
      if (bw > 0) BUBBLE = bw;
    }
    centers = items.map(it => {
      const r = it.getBoundingClientRect();
      return r.left - barRect.left + r.width / 2;
    });
    bubbleX = centers[activeIndex] ?? 0;
  }

  function paintBubble(animate = true, scale = 1) {
    if (!bubble) return;
    if (!animate) bubble.classList.add('no-anim');
    bubble.style.transform = `translate3d(${bubbleX - BUBBLE / 2}px, -50%, 0) scale(${scale})`;
    updateLens(bubbleX);
    if (!animate) requestAnimationFrame(() => requestAnimationFrame(() => bubble.classList.remove('no-anim')));
  }

  function updateLens(x) {
    for (let i = 0; i < items.length; i++) {
      const d = Math.abs(x - centers[i]);
      const t = Math.max(0, 1 - d / LENS);
      items[i].style.transform = `translateY(${-3.2 * Math.pow(t, 2)}px) scale(${1 + 0.42 * Math.pow(t, 1.7)})`;
      items[i].style.opacity   = (0.6 + 0.4 * Math.pow(t, .75)).toFixed(3);
    }
  }

  function nearestIndex(x) {
    let best = 0, bestD = Infinity;
    centers.forEach((c, i) => { const d = Math.abs(c - x); if (d < bestD) { bestD = d; best = i; } });
    return best;
  }

  function selectTab(index, fromRoute = false) {
    if (index < 0 || index >= items.length) return;

    if (window.PocuPlaylistsUI) {
      const pl = document.getElementById('playlistScreen');
      if (pl?.classList.contains('open')) window.PocuPlaylistsUI.closePlaylistScreen?.();
    }
    if (window.PocuArtistUI) {
      const a = document.getElementById('artistScreen');
      if (a?.classList.contains('open')) window.PocuArtistUI.closeArtist();
    }
    if (window.PocuAlbumUI) {
      const al = document.getElementById('albumScreen');
      if (al?.classList.contains('open')) window.PocuAlbumUI.closeAlbum();
    }
    if (window.PocuGenreUI) {
      const g = document.getElementById('genreScreen');
      if (g?.classList.contains('open')) window.PocuGenreUI.close();
    }
    const hs = document.getElementById('historyScreen');
    if (hs?.classList.contains('open')) {
      hs.classList.remove('open');
      hs.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('playlist-open');
    }
    if (window.PocuTrackUI) {
      const tr = document.getElementById('trackScreen');
      if (tr?.classList.contains('open')) window.PocuTrackUI.close();
    }
    if (window.PocuLegalUI && window.PocuLegalUI.isOpen?.()) {
      window.PocuLegalUI.close();
    }

    activeIndex = index;
    bubbleX = centers[index];
    paintBubble(true);
    updateLens(bubbleX);
    items.forEach((it, i) => it.classList.toggle('active', i === index));
    showScreen(tabNames[index]);
    if (!fromRoute) window.PocuRouter?.setScreen?.(tabNames[index]);
    main?.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function showScreen(name) {
    screens.forEach(s => {
      const on = s.dataset.screen === name;
      s.classList.toggle('active', on);
      if (!on) return;
      [...s.children].forEach((el, i) => {
        el.style.animation = 'none';
        void el.offsetWidth;
        el.style.animation = '';
        el.style.animationDelay = `${Math.min(i * 55, 420)}ms`;
      });
    });
  }

  tabbar.addEventListener('pointerdown', e => {
    if (drag) return;
    if (bubble.offsetParent === null) return;
    if (!e.target.closest('.tab-item[data-tab]')) return;
    drag = { id: e.pointerId, startX: e.clientX, startBubble: bubbleX, moved: false };
    tabbar.setPointerCapture(e.pointerId);
    tabbar.classList.add('dragging');
    bubble.classList.add('lifted');
  });

  tabbar.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.startX;
    if (Math.abs(dx) > 4) drag.moved = true;
    const min = centers[0], max = centers[centers.length - 1];
    const x = Math.max(min, Math.min(max, drag.startBubble + dx));
    bubbleX = x;
    bubble.style.transform = `translate3d(${x - BUBBLE / 2}px, -50%, 0) scale(1.06)`;
    updateLens(x);
  });

  let suppressClick = false;
  function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const moved = drag.moved;
    drag = null;
    tabbar.classList.remove('dragging');
    bubble.classList.remove('lifted');
    if (moved) {
      const index = nearestIndex(bubbleX);
      selectTab(index);
      suppressClick = true;
      setTimeout(() => suppressClick = false, 300);
    } else {
      const index = nearestIndex(bubbleX);
      bubbleX = centers[index];
      paintBubble(true);
      updateLens(bubbleX);
    }
  }
  tabbar.addEventListener('pointerup', endDrag);
  tabbar.addEventListener('pointercancel', endDrag);

  tabbar.addEventListener('click', e => {
    if (suppressClick) return;
    if (e.target.closest('.sidebar-toggle')) return;
    if (e.target.closest('.tab-item-settings')) return;
    const item = e.target.closest('.tab-item[data-tab]');
    if (!item) return;
    const index = items.indexOf(item);
    if (index === -1) return;
    bubbleX = centers[index];
    selectTab(index);
  });

  requestAnimationFrame(() => {
    measure();
    const homeIdx = tabNames.indexOf('home');
    if (homeIdx >= 0) {
      activeIndex = homeIdx;
      bubbleX = centers[homeIdx];
      items.forEach((it, i) => it.classList.toggle('active', i === homeIdx));
    } else {
      bubbleX = centers[0];
      items[0]?.classList.add('active');
    }
    paintBubble(false);
    updateLens(bubbleX);
  });

  window.addEventListener('resize', () => { measure(); paintBubble(false); });
  window.addEventListener('orientationchange', () => setTimeout(() => { measure(); paintBubble(false); }, 320));
  if (document.fonts?.ready) document.fonts.ready.then(() => { measure(); paintBubble(false); });

  function safeInit(label, fn) {
    try {
      if (typeof fn !== 'function') { console.warn(`[init] ${label}: не функция`); return; }
      fn();
    } catch (e) { console.error(`[init] ${label} упал:`, e); }
  }

  /* ========== Clean URL router ==========
     Public URLs: /charts, /track/<artist>/<track-id>, /artist/<id>,
     /album/<artist>/<album-slug>, /playlist/<id>, /user/<id>.
     Legacy one-part track paths and #hash links remain supported. */
  window.PocuRouter = (() => {
    let dispatching = false;
    let basePath = '/';
    try {
      const appScript = [...document.scripts].find(s => /(?:^|\/)js\/app\.js(?:\?|$)/.test(s.src));
      if (appScript) basePath = new URL('../', appScript.src).pathname;
    } catch {}
    if (!basePath.endsWith('/')) basePath += '/';

    const screenNames = new Set(['home', 'search', 'charts', 'favorites', 'profile', 'settings']);
    const entityNames = new Set(['track', 'artist', 'album', 'playlist', 'user', 'genre', 'terms', 'privacy', 'dmca']);

    function decodeParts(value) {
      return String(value || '').split('/').filter(Boolean).map(part => {
        try { return decodeURIComponent(part); } catch { return part; }
      });
    }

    function parsePath() {
      const pathname = location.pathname;
      if (!pathname.startsWith(basePath)) return null;
      const parts = decodeParts(pathname.slice(basePath.length));
      if (!parts.length) return { type: 'screen', params: ['home'] };
      if (screenNames.has(parts[0])) return { type: 'screen', params: [parts[0]] };
      if (entityNames.has(parts[0])) return { type: parts[0], params: parts.slice(1) };
      return null;
    }

    function parseHash() {
      const raw = (location.hash || '').replace(/^#\/?/, '');
      if (!raw) return null;
      const parts = decodeParts(raw);
      return parts[0] ? { type: parts[0], params: parts.slice(1) } : null;
    }

    function slugify(value) {
      const map = {
        а:'a', б:'b', в:'v', г:'g', д:'d', е:'e', ё:'yo', ж:'zh', з:'z', и:'i', й:'y',
        к:'k', л:'l', м:'m', н:'n', о:'o', п:'p', р:'r', с:'s', т:'t', у:'u', ф:'f',
        х:'kh', ц:'ts', ч:'ch', ш:'sh', щ:'shch', ъ:'', ы:'y', ь:'', э:'e', ю:'yu', я:'ya'
      };
      return String(value || '').toLowerCase().split('').map(ch => map[ch] ?? ch)
        .join('').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    }

    function artistSlugFor(name, track = null) {
      if (track?.artistId) return String(track.artistId);
      const needle = String(name || '').toLowerCase().trim();
      const artist = window.PocuArtists?.all?.().find(a =>
        String(a.name || '').toLowerCase() === needle ||
        (a.aliases || []).some(alias => String(alias).toLowerCase() === needle)
      );
      return artist?.id || slugify(name);
    }

    function normalizeEntityParts(type, parts = []) {
      if (type === 'track') {
        const track = window.PocuLibrary?.get?.(parts[parts.length - 1]);
        if (track) {
          const artistSlug = artistSlugFor(track.artist, track);
          const titleSlug = slugify(track.title);
          const sameSlug = (window.PocuLibrary?.all?.() || []).filter(item =>
            artistSlugFor(item.artist, item) === artistSlug && slugify(item.title) === titleSlug
          );
          // Use a readable title slug; append the stable ID only when this artist has a collision.
          return [artistSlug, sameSlug.length > 1 ? `${titleSlug}--${track.id}` : titleSlug];
        }
      }
      if (type === 'album' && parts.length >= 2) {
        return [artistSlugFor(parts[0]), slugify(parts[1])];
      }
      return parts;
    }

    function pathFor(type, parts = []) {
      const normalized = type === 'screen' ? parts : normalizeEntityParts(type, parts);
      const segments = type === 'screen' && normalized[0] === 'home'
        ? []
        : [type === 'screen' ? normalized[0] : type, ...normalized.slice(type === 'screen' ? 1 : 0)];
      return basePath + segments.map(p => encodeURIComponent(String(p ?? ''))).join('/');
    }

    function build(type, ...parts) {
      return location.origin + pathFor(type, parts);
    }

    function setScreen(name) {
      if (!screenNames.has(name)) return;
      const next = pathFor('screen', [name]);
      if (location.pathname === next && !location.hash) return;
      try { history.pushState({ pocuMusicRoute: true }, '', next); } catch {}
    }

    function setHash(type, ...parts) {
      if (!entityNames.has(type)) return;
      const next = pathFor(type, parts);
      if (location.pathname === next && !location.hash) return;
      // Remember the screen/entity behind this page so its own Back button
      // returns to the correct place, not always to Home.
      const returnTo = location.pathname + location.search;
      try { history.pushState({ pocuMusicRoute: true, pocuReturnTo: returnTo }, '', next); } catch {}
    }

    function clearHash() {
      if (dispatching) return;
      if (location.pathname === basePath && !location.hash) return;
      const returnTo = history.state?.pocuReturnTo || basePath;
      try { history.replaceState(null, '', returnTo); } catch {}
    }

    function closeOpenEntities() {
      if (document.getElementById('trackScreen')?.classList.contains('open')) window.PocuTrackUI?.close?.();
      if (document.getElementById('artistScreen')?.classList.contains('open')) window.PocuArtistUI?.closeArtist?.();
      if (document.getElementById('albumScreen')?.classList.contains('open')) window.PocuAlbumUI?.closeAlbum?.();
      if (document.getElementById('playlistScreen')?.classList.contains('open')) window.PocuPlaylistsUI?.closePlaylistScreen?.();
      if (document.getElementById('genreScreen')?.classList.contains('open')) window.PocuGenreUI?.close?.();
      if (document.getElementById('publicProfileScreen')?.classList.contains('open')) window.PocuProfileUI?.closePublicProfile?.(false);
      if (window.PocuLegalUI?.isOpen?.()) window.PocuLegalUI.close();
    }

    function dispatch() {
      let route = parseHash();
      if (!route) route = parsePath();
      if (!route) {
        try { history.replaceState(null, '', basePath); } catch {}
        route = { type: 'screen', params: ['home'] };
      }
      const { type, params } = route;
      dispatching = true;
      try {
        closeOpenEntities();
        if (type === 'screen' && screenNames.has(params[0])) {
          if (params[0] === 'settings') window.PocuSettingsUI?.openScreen?.();
          else {
            const index = tabNames.indexOf(params[0]);
            if (index >= 0) selectTab(index, true);
          }
        } else if (type === 'track' && params[0]) {
          let track = null;
          if (params.length > 1) {
            const allTracks = window.PocuLibrary?.all?.() || [];
            track = allTracks.find(item =>
              artistSlugFor(item.artist, item) === params[0] &&
              `${slugify(item.title)}--${item.id}` === params[1]
            ) || allTracks.find(item =>
              (artistSlugFor(item.artist, item) === params[0] || slugify(item.artist) === params[0]) &&
              slugify(item.title) === params[1]
            );
          } else {
            track = window.PocuLibrary?.get?.(params[0]); // one-part legacy URLs remain supported
          }
          if (track) window.PocuTrackUI?.open?.(track.id);
        } else if (type === 'playlist' && params[0]) {
          window.PocuPlaylistsUI?.openPlaylistScreen?.(params[0]);
        } else if (type === 'user' && params[0]) {
          window.PocuProfileUI?.openPublicProfile?.(params[0]);
        } else if (type === 'album' && params[0] && params[1]) {
          const allAlbums = window.PocuLibrary?.allAlbums?.() || [];
          const match = allAlbums.find(item =>
            (artistSlugFor(item.artist) === params[0] || slugify(item.artist) === params[0]) &&
            slugify(item.album) === params[1]
          );
          // Keep older URLs with readable/cyrillic artist and album names working.
          const legacy = match || allAlbums.find(item => item.artist === params[0] && item.album === params[1]);
          if (legacy) window.PocuAlbumUI?.open?.(legacy.artist, legacy.album);
        } else if (type === 'artist' && params[0]) {
          window.PocuArtistUI?.openArtist?.(params[0]);
        } else if (type === 'genre' && params[0]) {
          window.PocuGenreUI?.open?.(params[0]);
        } else if (type === 'terms' || type === 'privacy' || type === 'dmca') {
          window.PocuLegalUI?.open?.(type);
        } else {
          const index = tabNames.indexOf('home');
          if (index >= 0) selectTab(index, true);
        }
      } catch (e) {
        console.warn('[router] dispatch failed', e);
      } finally {
        dispatching = false;
      }
    }

    function restoreFallbackRoute() {
      const params = new URLSearchParams(location.search);
      const fallback = params.get('__pocu_route');
      if (!fallback) return;
      const safe = fallback.replace(/^\/+/, '');
      const next = basePath + safe;
      try { history.replaceState(null, '', next); } catch {}
    }

    function init() {
      restoreFallbackRoute();
      window.addEventListener('popstate', dispatch);
      window.addEventListener('hashchange', dispatch);
    }

    return { init, prepareOAuthCallback: restoreFallbackRoute, dispatch, build, setHash, clearHash, setScreen, basePath };
  })();

  /* ========== Хелпер шаринга ========== */
  window.PocuShare = (() => {
    function toast(text) {
      const el = document.createElement('div');
      el.className = 'pulse-toast';
      el.textContent = text;
      window.PocuPulse?.positionToast?.(el);
      document.body.appendChild(el);
      requestAnimationFrame(() => el.classList.add('show'));
      setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 400); }, 1800);
    }

    async function share(url, title, text) {
      try {
        if (navigator.share) {
          await navigator.share({ title, text, url });
          return;
        }
      } catch (e) {
        if (e?.name === 'AbortError') return;   // пользователь отменил системный шит — не фолбэчим
      }
      try {
        await navigator.clipboard.writeText(url);
        toast('Ссылка скопирована');
      } catch {
        try { window.prompt('Скопируйте ссылку:', url); } catch {}
      }
    }

    return { share, toast };
  })();

  (async () => {
    try { await window.PocuLibrary?.load?.(); } catch (e) { console.error('[init] Library.load:', e); }
    try { await window.PocuArtists?.load?.(); } catch (e) { console.error('[init] Artists.load:', e); }

    // Normalize OAuth callback URL before Supabase scans location.search for ?code=.
    safeInit('PocuRouter.prepareOAuthCallback', () => window.PocuRouter?.prepareOAuthCallback?.());

    safeInit('PocuAuthUI.init',     () => window.PocuAuthUI?.init?.());
    safeInit('PocuSyncQueue.init',   () => window.PocuSyncQueue?.init?.());
    safeInit('PocuSupabase.init',   () => window.PocuSupabase?.init?.());
    safeInit('PocuStore.load',      () => window.PocuStore?.load?.());
    safeInit('PocuPulse.init',      () => window.PocuPulse?.init?.());
    safeInit('PocuSearch.init',     () => window.PocuSearch?.init?.());
    safeInit('PocuUI.init',         () => window.PocuUI?.init?.());
    safeInit('PocuFavoritesUI.init',() => window.PocuFavoritesUI?.init?.());
    safeInit('PocuPlaylistsUI.init',() => window.PocuPlaylistsUI?.init?.());
    safeInit('PocuArtistUI.init',   () => window.PocuArtistUI?.init?.());
    safeInit('PocuAlbumUI.init',    () => window.PocuAlbumUI?.init?.());
    safeInit('PocuGenreUI.init',    () => window.PocuGenreUI?.init?.());
    safeInit('PocuTrackUI.init',    () => window.PocuTrackUI?.init?.());
    safeInit('PocuContextMenu.init',() => window.PocuContextMenu?.init?.());
    safeInit('PocuHomeUI.init',     () => window.PocuHomeUI?.init?.());
    safeInit('PocuChartsUI.init',   () => window.PocuChartsUI?.init?.());
    safeInit('PocuProfileUI.init',  () => window.PocuProfileUI?.init?.());
    safeInit('PocuSettingsUI.init', () => window.PocuSettingsUI?.init?.());
    safeInit('PocuEquilizerUI.init',  () => window.PocuEquilizerUI?.init?.());
    safeInit('PocuPreferencesUI.init', () => window.PocuPreferencesUI?.init?.());
    safeInit('PocuKeyboard.init',      () => window.PocuKeyboard?.init?.());
    safeInit('PocuLegalUI.init',       () => window.PocuLegalUI?.init?.());

    /* Deep-link: после того как все UI готовы, диспатчим хеш из URL */
    try { window.PocuRouter?.init?.(); } catch (e) { console.warn('[router] init', e); }
    setTimeout(() => { try { window.PocuRouter?.dispatch?.(); } catch (e) { console.warn('[router] dispatch', e); } }, 0);
  })();

  function setupEdgeSwipe() {
    const overlays = [
      { el: document.getElementById('playlistScreen'), close: () => window.PocuPlaylistsUI?.closePlaylistScreen() },
      { el: document.getElementById('artistScreen'),   close: () => window.PocuArtistUI?.closeArtist() },
      { el: document.getElementById('albumScreen'),    close: () => window.PocuAlbumUI?.closeAlbum() },
      { el: document.getElementById('genreScreen'),    close: () => window.PocuGenreUI?.close() },
      { el: document.getElementById('allGenresScreen'), close: () => window.PocuChartsUI?.closeAll?.('genres') },
      { el: document.getElementById('allNoveltiesScreen'), close: () => window.PocuChartsUI?.closeAll?.('new') },
      { el: document.getElementById('historyScreen'),  close: () => {
          const scr = document.getElementById('historyScreen');
          scr?.classList.remove('open');
          scr?.setAttribute('aria-hidden', 'true');
          document.body.classList.remove('playlist-open');
        }
      },
      { el: document.getElementById('trackScreen'), close: () => window.PocuTrackUI?.close?.() },
      { el: document.getElementById('legalScreen'), close: () => window.PocuLegalUI?.close?.() }
    ];

    overlays.forEach(({ el, close }) => {
      if (!el) return;
      let startX = 0, startY = 0, currentX = 0, isSwiping = false, pointerId = null;
      el.addEventListener('pointerdown', e => {
        if (!el.classList.contains('open')) return;
        if (e.clientX > 40) return;
        if (e.target.closest('button, input, .btn, .track, .back-btn')) return;
        pointerId = e.pointerId; startX = e.clientX; startY = e.clientY; currentX = 0; isSwiping = false;
      });
      el.addEventListener('pointermove', e => {
        if (e.pointerId !== pointerId) return;
        const dx = e.clientX - startX, dy = e.clientY - startY;
        if (!isSwiping) {
          if (Math.abs(dx) > Math.abs(dy) && dx > 5) {
            isSwiping = true; el.style.transition = 'none';
            try { el.setPointerCapture(e.pointerId); } catch {}
          }
        }
        if (isSwiping) {
          currentX = Math.max(0, dx);
          el.style.transform = `translateX(${currentX}px)`;
          el.style.opacity = String(Math.max(0.5, 1 - currentX / (window.innerWidth * 2)));
        }
      });
      const endSwipe = e => {
        if (e.pointerId !== pointerId) return;
        if (isSwiping) {
          el.style.transition = ''; el.style.transform = ''; el.style.opacity = '';
          if (currentX > window.innerWidth * 0.3) close();
        }
        pointerId = null; isSwiping = false;
      };
      el.addEventListener('pointerup', endSwipe);
      el.addEventListener('pointercancel', endSwipe);
    });
  }
  requestAnimationFrame(setupEdgeSwipe);

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(err => console.warn('[sw] register', err));
    });
  }
})();