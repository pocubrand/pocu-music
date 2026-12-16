/* Pocu Music — UI плейлистов (entity layout v3: inline edit) */
window.PocuPlaylistsUI = (() => {
  let els = {};
  let initialized = false;
  let current = null;
  let stopPlaylistRealtime = null;
  let playlistRealtimeTimer = null;
  let plMenuOverlay = null;
  let plMenu = null;

  const ICON_EDIT = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
  const ICON_TRASH = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M10 11v6M14 11v6"/></svg>';
  const ICON_MORE = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="6" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="18" cy="12" r="2"/></svg>';
  const MENU_ICONS = {
    publish: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/></svg>',
    collaborators: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.7 10.7 6.6-4.4M8.7 13.3l6.6 4.4"/></svg>',
    delete: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v5M14 11v5"/></svg>',
    playlist: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h12M4 12h12M4 18h7"/><circle cx="18" cy="17" r="3"/><path d="M21 17V8l-3 1"/></svg>',
    add: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>'
  };

  function init() {
    if (initialized) return;
    initialized = true;

    let screen = document.getElementById('playlistScreen');
    if (!screen) {
      screen = document.createElement('div');
      screen.className = 'playlist-overlay';
      screen.id = 'playlistScreen';
      document.body.appendChild(screen);
    }
    screen.setAttribute('aria-hidden', 'true');
    screen.innerHTML = `
      <div class="playlist-overlay-inner entity-page">
        <div class="entity-header">
          <button class="back-btn entity-back" id="playlistBackBtn" aria-label="Назад">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none"
                 stroke="currentColor" stroke-width="2"
                 stroke-linecap="round" stroke-linejoin="round">
              <path d="m15 18-6-6 6-6"/>
            </svg>
            <span>Назад</span>
          </button>
          <div class="entity-cover-wrap" id="playlistCoverWrap">
            <div class="entity-cover" id="playlistCover"></div>
            <button class="cover-trash-btn" id="playlistCoverTrash" type="button" aria-label="Удалить обложку" style="display:none">${ICON_TRASH}</button>
            <button class="cover-edit-btn" id="playlistCoverEdit" type="button" aria-label="Сменить обложку">${ICON_EDIT}</button>
          </div>
          <div class="entity-meta">
            <div class="entity-type" id="playlistType">Плейлист</div>
            <h1 class="entity-title" id="playlistTitle">
              <span class="entity-title-text" id="playlistTitleText">—</span>
              <button class="inline-edit-btn" id="playlistTitleEdit" type="button" aria-label="Переименовать">${ICON_EDIT}</button>
            </h1>
            <div class="entity-sub" id="playlistAuthor"></div>
            <div class="entity-info" id="playlistInfo"></div>
            <div class="entity-info entity-info--desc" id="playlistDesc">
              <span class="entity-desc-text" id="playlistDescText"></span>
              <button class="inline-edit-btn" id="playlistDescEdit" type="button" aria-label="Изменить описание">${ICON_EDIT}</button>
            </div>
            <div class="entity-actions" id="playlistActions"></div>
          </div>
        </div>
        <div class="entity-tracks" id="playlistTracks"></div>
      </div>
    `;

    els = {
      libPlaylists:   document.getElementById('libPlaylists'),
      sheet:          document.getElementById('sheet-create-playlist'),
      sheetInput:     document.getElementById('sheetPlaylistName'),
      sheetCreateBtn: document.getElementById('sheetCreateBtn'),
      sheetCancelBtn: document.getElementById('sheetCancelBtn'),
      screen:         screen,
      back:           screen.querySelector('#playlistBackBtn'),
      coverWrap:      screen.querySelector('#playlistCoverWrap'),
      cover:          screen.querySelector('#playlistCover'),
      coverEdit:      screen.querySelector('#playlistCoverEdit'),
      coverTrash:     screen.querySelector('#playlistCoverTrash'),
      type:           screen.querySelector('#playlistType'),
      title:          screen.querySelector('#playlistTitle'),
      titleText:      screen.querySelector('#playlistTitleText'),
      titleEdit:      screen.querySelector('#playlistTitleEdit'),
      author:         screen.querySelector('#playlistAuthor'),
      info:           screen.querySelector('#playlistInfo'),
      desc:           screen.querySelector('#playlistDesc'),
      descText:       screen.querySelector('#playlistDescText'),
      descEdit:       screen.querySelector('#playlistDescEdit'),
      actions:        screen.querySelector('#playlistActions'),
      tracks:         screen.querySelector('#playlistTracks')
    };

    document.getElementById('createPlaylistBtn')?.addEventListener('click', openSheet);
    els.sheetCancelBtn?.addEventListener('click', closeSheet);
    els.sheetCreateBtn?.addEventListener('click', createPlaylist);
    els.sheet?.addEventListener('click', e => { if (e.target === els.sheet) closeSheet(); });
    els.back.addEventListener('click', closeScreen);

    /* --- Inline edit: обложка (только через карандаш) --- */
    els.coverEdit.addEventListener('click', e => {
      e.stopPropagation();
      if (current?.mode === 'own') pickCover();
    });
    els.coverTrash.addEventListener('click', e => {
      e.stopPropagation();
      if (current?.mode === 'own') deleteCover();
    });

    /* --- Inline edit: название --- */
    els.titleEdit.addEventListener('click', e => {
      e.stopPropagation();
      if (current?.mode === 'own') startInlineTitleEdit();
    });
    els.title.addEventListener('click', e => {
      if (current?.mode !== 'own') return;
      if (els.titleEdit.contains(e.target)) return;
      if (els.title.querySelector('.inline-edit-input')) return;
      startInlineTitleEdit();
    });

    /* --- Inline edit: описание --- */
    els.descEdit.addEventListener('click', e => {
      e.stopPropagation();
      if (current?.mode === 'own') startInlineDescEdit();
    });
    els.desc.addEventListener('click', e => {
      if (current?.mode !== 'own') return;
      if (els.descEdit.contains(e.target)) return;
      if (els.desc.querySelector('.inline-edit-input')) return;
      startInlineDescEdit();
    });

    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      if (plMenuOverlay?.classList.contains('open')) { closePlaylistMenu(); return; }
      if (current) closeScreen();
    });

    window.PocuStore.subscribe(state => {
      renderPlaylists(state.playlists);
      if (current && current.mode === 'own') {
        /* если идёт inline-редактирование, не перерисовываем — иначе потеряем фокус */
        if (els.title.querySelector('.inline-edit-input')) return;
        if (els.desc.querySelector('.inline-edit-input'))  return;
        const fresh = window.PocuStore.playlists.get(current.id);
        if (fresh) current.data = fresh;
        renderScreen();
      }
    });

    window.PocuPlayer.subscribe(state => {
      if (!current) return;
      PocuTrackCard.syncPlaying(els.tracks, state);
    });

    window.addEventListener('online',  () => { if (current?.mode === 'public') refreshPublic(); });
    window.addEventListener('offline', () => { if (current?.mode === 'public') renderScreen(); });
  }

  /* ============ Список плейлистов в «Избранном» ============ */
  function renderPlaylists(ownPlaylists) {
    if (!els.libPlaylists) return;
    els.libPlaylists.replaceChildren();

    const liked = window.PocuStore.favoritePlaylists.all();
    const items = [
      ...ownPlaylists.map(pl => ({ pl, mode: 'own' })),
      ...liked.map(pl => ({ pl, mode: 'public' }))
    ];

    if (!items.length) {
      els.libPlaylists.innerHTML = '<p class="hint">У тебя пока нет плейлистов</p>';
      return;
    }
    items.forEach(({ pl, mode }) => els.libPlaylists.appendChild(createPlaylistTile(pl, mode)));
  }

  function createPlaylistTile(pl, mode) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'home-tile';
    el.dataset.playlistId = pl.id;

    const artWrap = document.createElement('div');
    artWrap.className = 'home-tile-art-wrap';
    const art = document.createElement('div');
    art.className = 'home-tile-art';

    if (pl.coverUrl) {
      art.style.backgroundImage = `url("${pl.coverUrl}")`;
    } else {
      const first = pl.trackIds?.[0] ? window.PocuLibrary.get(pl.trackIds[0]) : null;
      if (first?.artwork) art.style.backgroundImage = `url("${first.artwork}")`;
      else {
        art.classList.add('home-tile-art--placeholder');
        art.textContent = (pl.name || '?').slice(0, 1).toUpperCase();
        art.style.background = 'linear-gradient(135deg, #7c5cff, #ff409e)';
      }
    }
    artWrap.appendChild(art);

    if (pl.isPublic) {
      const badge = document.createElement('div');
      badge.className = 'playlist-public-badge';
      badge.innerHTML = '<svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/></svg>';
      artWrap.appendChild(badge);
    }

    const info = document.createElement('div');
    info.className = 'home-tile-info';
    const text = document.createElement('div');
    text.className = 'home-tile-text';
    const name = document.createElement('div');
    name.className = 'home-tile-name';
    name.textContent = pl.name;
    const count = document.createElement('div');
    count.className = 'home-tile-artist';
    count.textContent = mode === 'public' && pl.authorName
      ? `${pl.authorName} · ${pl.trackIds.length} трек.`
      : `${pl.trackIds.length} ${plural(pl.trackIds.length)}`;
    text.append(name, count);
    info.appendChild(text);
    el.append(artWrap, info);

    const playlistTracks = () => (pl.trackIds || []).map(id => window.PocuLibrary.get(id)).filter(Boolean);
    window.PocuTileUI?.enhance?.(el, {
      artWrap, info, showMenu: false,
      onPlay: () => { const tracks = playlistTracks(); if (tracks.length) window.PocuPlayer.playQueue(tracks, 0, { type: 'playlist', title: pl.name }); }
    });
    el.addEventListener('click', () => openPlaylist(pl.id, mode));
    return el;
  }

  function plural(n) {
    const m = n % 100;
    if (m >= 11 && m <= 14) return 'треков';
    const l = n % 10;
    if (l === 1) return 'трек';
    if (l >= 2 && l <= 4) return 'трека';
    return 'треков';
  }

  /* ============ Sheet создания ============ */
  function openSheet() {
    els.sheetInput.value = '';
    els.sheet.classList.add('open');
    setTimeout(() => els.sheetInput.focus(), 100);
  }
  function closeSheet() {
    els.sheet.classList.remove('open');
    els.sheetInput.blur();
  }
  function createPlaylist() {
    const name = els.sheetInput.value.trim();
    if (!name) { els.sheetInput.focus(); return; }
    const user = window.PocuSupabase?.getUser?.();
    const pl = window.PocuStore.playlists.create(name, {
      authorName: window.PocuStore.profile.get().displayName
        || (user?.email || '').split('@')[0] || ''
    });
    window.PocuSupabase?.syncPlaylistCreate(pl);
    closeSheet();
  }

  /* ============ Открытие / закрытие ============ */
  function openPlaylist(id, mode) {
    if (!initialized) init();

    if (mode === 'own') {
      const pl = window.PocuStore.playlists.get(id);
      if (!pl) return;
      current = { id, mode: 'own', data: pl };
    } else {
      const cached = window.PocuStore.favoritePlaylists.get(id);
      current = { id, mode: 'public', data: cached || null, loading: !cached };
    }

    window.PocuRouter?.setHash?.('playlist', id);
    window.PocuLayers?.front?.(els.screen);

    els.screen.classList.add('open');
    els.screen.setAttribute('aria-hidden', 'false');
    document.body.classList.add('playlist-open');

    requestAnimationFrame(() => {
      const inner = els.screen.querySelector('.playlist-overlay-inner');
      if (inner) inner.scrollTop = 0;
    });

    renderScreen();
    if (current.mode === 'public' && !current.data) refreshPublic();
    else if (current.mode === 'own') subscribeToPlaylistUpdates(id);
  }

  function subscribeToPlaylistUpdates(playlistId) {
    stopPlaylistRealtime?.();
    stopPlaylistRealtime = window.PocuSupabase?.subscribePlaylistTracks?.(playlistId, () => {
      clearTimeout(playlistRealtimeTimer);
      playlistRealtimeTimer = setTimeout(async () => {
        if (!current || current.id !== playlistId) return;
        const latest = await window.PocuSupabase?.fetchPublicPlaylistById?.(playlistId);
        if (!latest || !current || current.id !== playlistId) return;
        if (current.mode === 'own') {
          const own = window.PocuStore.playlists.get(playlistId);
          if (!own) return;
          own.trackIds = latest.trackIds.slice();
          current.data = own;
          window.PocuStore.persist?.();
        } else {
          current.data = latest;
          current.mode = latest.isCollaborator ? 'collab' : 'public';
        }
        renderScreen();
      }, 120);
    }) || null;
  }

  function openPlaylistScreen(id) { openPlaylist(id, resolveMode(id)); }

  function openSmartMix(mix) {
    if (!mix || !Array.isArray(mix.tracks) || !mix.tracks.length) return;
    if (!initialized) init();
    current = { id: 'pocu-mix:' + (mix.key || 'custom'), mode: 'smartmix', data: {
      name: mix.title || 'Персональная подборка', description: mix.subtitle || '',
      coverUrl: mix.coverUrl || mix.tracks[0]?.artwork || '', trackIds: mix.tracks.map(track => track.id)
    }};
    window.PocuLayers?.front?.(els.screen);
    els.screen.classList.add('open');
    els.screen.setAttribute('aria-hidden', 'false');
    document.body.classList.add('playlist-open');
    const inner = els.screen.querySelector('.playlist-overlay-inner');
    if (inner) inner.scrollTop = 0;
    renderScreen();
  }

  function resolveMode(id) {
    if (window.PocuStore.playlists.get(id)) return 'own';
    return 'public';
  }

  async function refreshPublic() {
    if (!current || current.mode !== 'public') return;
    const data = await window.PocuSupabase?.fetchPublicPlaylistById?.(current.id);
    if (data) {
      current.data = data;
      current.mode = data.isCollaborator ? 'collab' : 'public';
      current.loading = false;
      if (current.mode === 'collab' || current.mode === 'own') subscribeToPlaylistUpdates(current.id);
      if (window.PocuStore.favoritePlaylists.has(data.id)) {
        window.PocuStore.favoritePlaylists.remove(data.id);
        window.PocuStore.favoritePlaylists.add(data);
      }
      renderScreen();
    } else {
      current.loading = false;
      if (!navigator.onLine) renderScreen();
    }
  }

  async function refreshOpenPlaylist(id) {
    if (!current || current.id !== id) return;
    if (current.mode === 'own') {
      current.data = window.PocuStore.playlists.get(id);
      renderScreen();
      return;
    }
    const data = await window.PocuSupabase?.fetchPublicPlaylistById?.(id);
    if (!data || !current || current.id !== id) return;
    current.data = data;
    current.mode = data.isCollaborator ? 'collab' : 'public';
    renderScreen();
  }

  function closeScreen() {
    if (!els.screen) return;
    stopPlaylistRealtime?.();
    stopPlaylistRealtime = null;
    clearTimeout(playlistRealtimeTimer);
    current = null;
    window.PocuRouter?.clearHash?.();
    window.PocuLayers?.reset?.(els.screen);
    els.screen.classList.remove('open');
    els.screen.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('playlist-open');
  }

  /* ============ Рендер ============ */
  function renderScreen() {
    if (!current) return;

    if (current.loading) {
      els.type.textContent = 'Плейлист';
      els.titleText.textContent = '—';
      els.author.textContent = '';
      els.author.style.display = 'none';
      els.info.innerHTML = '<div class="shimmer" style="height:14px;width:60%"></div>';
      els.desc.style.display = 'none';
      els.cover.style.background = '';
      els.cover.style.backgroundImage = '';
      els.cover.textContent = '';
      els.coverEdit.style.display = 'none';
      els.coverTrash.style.display = 'none';
      els.titleEdit.style.display = 'none';
      els.descEdit.style.display = 'none';
      els.actions.innerHTML = '';
      els.tracks.innerHTML = '';
      return;
    }

    if (!current.data) {
      els.type.textContent = 'Плейлист';
      els.titleText.textContent = navigator.onLine ? 'Плейлист не найден' : 'Нет соединения';
      els.author.textContent = '';
      els.author.style.display = 'none';
      els.info.textContent = navigator.onLine
        ? 'Возможно, он был удалён или стал приватным'
        : 'Публичные плейлисты недоступны офлайн';
      els.desc.style.display = 'none';
      els.cover.style.background = '';
      els.cover.style.backgroundImage = '';
      els.cover.textContent = '?';
      els.coverEdit.style.display = 'none';
      els.coverTrash.style.display = 'none';
      els.titleEdit.style.display = 'none';
      els.descEdit.style.display = 'none';
      els.actions.innerHTML = '';
      els.tracks.innerHTML = '';
      return;
    }

    const pl = current.data;
    const isOwn = current.mode === 'own';
    const isSmartMix = current.mode === 'smartmix';
    const canEditTracks = isOwn || current.mode === 'collab';

    /* --- обложка --- */
    let coverSrc = pl.coverUrl || '';
    if (!coverSrc) {
      const first = pl.trackIds?.[0] ? window.PocuLibrary.get(pl.trackIds[0]) : null;
      if (first?.artwork) coverSrc = first.artwork;
    }
    if (coverSrc) {
      els.cover.style.background = '';
      els.cover.style.backgroundImage = `url("${coverSrc}")`;
      els.cover.textContent = '';
    } else {
      els.cover.style.background = '';
      els.cover.style.backgroundImage = 'linear-gradient(135deg, #7c5cff, #ff409e)';
      els.cover.textContent = (pl.name || '?').slice(0, 1).toUpperCase();
    }

    /* --- тип / название / автор --- */
    els.type.textContent = isSmartMix ? 'Персональная подборка' : (isOwn ? 'Мой плейлист' : 'Плейлист');
    els.titleText.textContent = pl.name || 'Без названия';

    if (!isOwn && !isSmartMix) {
      els.author.textContent = pl.authorName || 'Аноним';
      els.author.style.display = '';
      const canOpenAuthor = !!pl.authorId && pl.authorName && pl.authorName !== 'Аноним' && pl.authorName !== 'Пользователь';
      els.author.classList.toggle('entity-sub--link', canOpenAuthor);
      els.author.style.cursor = canOpenAuthor ? 'pointer' : '';
      if (canOpenAuthor) {
        els.author.setAttribute('role', 'button');
        els.author.setAttribute('tabindex', '0');
      } else {
        els.author.removeAttribute('role');
        els.author.setAttribute('tabindex', '-1');
      }
      els.author.onclick = canOpenAuthor ? () => window.PocuProfileUI?.openPublicProfile?.(pl.authorId) : null;
      els.author.onkeydown = canOpenAuthor ? e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          window.PocuProfileUI?.openPublicProfile?.(pl.authorId);
        }
      } : null;
    } else {
      els.author.onclick = null;
      els.author.onkeydown = null;
      els.author.classList.remove('entity-sub--link');
      els.author.removeAttribute('role');
      els.author.setAttribute('tabindex', '-1');
      els.author.style.cursor = '';
      els.author.textContent = '';
      els.author.style.display = 'none';
    }

    /* --- инфо --- */
    const ordered = resolveOrderedTracks(pl);
    const totalSec = ordered.reduce((s, t) => s + (t.duration || 0), 0);
    const totalMin = Math.round(totalSec / 60);
    const infoParts = [`${ordered.length} ${plural(ordered.length)}`];
    if (totalMin > 0) infoParts.push(`${totalMin} мин.`);
    if (isOwn) infoParts.push(pl.isPublic ? 'Публичный' : 'Приватный');
    else if (current.mode === 'collab') infoParts.push('Совместный доступ');
    els.info.textContent = infoParts.join(' • ');

    /* --- описание --- */
    if (pl.description) {
      els.descText.textContent = pl.description;
      els.descText.classList.remove('is-empty');
      els.desc.style.display = '';
    } else if (isOwn) {
      els.descText.textContent = 'Добавить описание';
      els.descText.classList.add('is-empty');
      els.desc.style.display = '';
    } else {
      els.desc.style.display = 'none';
    }

    /* --- inline-кнопки только у владельца --- */
    els.coverEdit.style.display  = isOwn ? '' : 'none';
    els.coverTrash.style.display = (isOwn && pl.coverUrl) ? '' : 'none';
    els.titleEdit.style.display  = isOwn ? '' : 'none';
    els.descEdit.style.display   = isOwn ? '' : 'none';
    els.cover.style.cursor       = '';                    /* обложка больше не кликабельна */
    els.titleText.style.cursor   = isOwn ? 'pointer' : '';
    els.descText.style.cursor    = isOwn ? 'pointer' : '';

    renderActions(pl, ordered, isOwn);
    renderTracks(pl, ordered, canEditTracks);
  }

  function resolveOrderedTracks(pl) {
    const lib = window.PocuLibrary.all();
    const map = new Map(lib.map(t => [t.id, t]));
    return (pl.trackIds || []).map(id => map.get(id)).filter(Boolean);
  }

  /* ============ Действия ============ */
  function renderActions(pl, ordered, isOwn) {
    els.actions.replaceChildren();
    const user = window.PocuSupabase?.getUser?.();

    if (ordered.length) {
      const playBtn = document.createElement('button');
      playBtn.className = 'btn btn-primary';
      playBtn.textContent = 'Играть всё';
      playBtn.addEventListener('click', () => {
        if (ordered.length) window.PocuPlayer.playQueue(ordered, 0, { type: current?.mode === 'smartmix' ? 'mix' : 'playlist', title: current?.data?.name || current?.title || 'Подборка' });
      });
      els.actions.appendChild(playBtn);

      const shuffleBtn = document.createElement('button');
      shuffleBtn.className = 'btn btn-secondary btn-icon-only shuffle-icon-btn';
      shuffleBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7h2.5a5 5 0 0 1 3.5 1.5l6 7a5 5 0 0 0 3.5 1.5H21"/><path d="m17 13 4 4-4 4"/><path d="M3 17h2.5a5 5 0 0 0 3.5-1.5l6-7A5 5 0 0 1 18.5 7H21"/><path d="m17 3 4 4-4 4"/></svg>';
      shuffleBtn.setAttribute('aria-label', '\u041f\u0435\u0440\u0435\u043c\u0435\u0448\u0430\u0442\u044c');
      shuffleBtn.addEventListener('click', () => {
        const s = [...ordered].sort(() => Math.random() - 0.5);
        window.PocuPlayer.playQueue(s, 0, { type: current?.mode === 'smartmix' ? 'mix' : 'playlist', title: current?.data?.name || current?.title || 'Подборка' });
      });
      els.actions.appendChild(shuffleBtn);
    }

    if (current?.mode === 'collab') {
      const addTracksBtn = document.createElement('button');
      addTracksBtn.type = 'button';
      addTracksBtn.className = 'btn btn-secondary';
      addTracksBtn.textContent = 'Добавить треки';
      addTracksBtn.addEventListener('click', () => openCollaborativeTrackPicker(pl));
      els.actions.appendChild(addTracksBtn);
    }

    let moreBtn = null;
    if (current?.mode !== 'smartmix') {
      moreBtn = document.createElement('button');
      moreBtn.type = 'button';
      moreBtn.className = 'entity-menu';
      moreBtn.setAttribute('aria-label', 'Ещё');
      moreBtn.innerHTML = ICON_MORE;
      moreBtn.addEventListener('click', e => {
        e.stopPropagation();
        openPlaylistMenu(moreBtn, pl, isOwn, user);
      });
    }

    if (!isOwn && current?.mode !== 'smartmix') {
      const isLiked = window.PocuStore.favoritePlaylists.has(pl.id);
      const heart = document.createElement('button');
      heart.type = 'button';
      heart.className = 'fav-heart';
      if (isLiked) heart.classList.add('active');
      heart.setAttribute('aria-label', isLiked ? 'Убрать из избранного' : 'В избранное');
      heart.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
             stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 20.2s-7.2-4.4-7.2-9.3A4.2 4.2 0 0 1 12 8.2a4.2 4.2 0 0 1 7.2 2.7c0 4.9-7.2 9.3-7.2 9.3z"/>
        </svg>`;
      heart.addEventListener('click', () => {
        if (!user) { toast('Войдите, чтобы сохранять плейлисты'); return; }
        const wasLiked = window.PocuStore.favoritePlaylists.has(pl.id);
        if (wasLiked) {
          window.PocuStore.favoritePlaylists.remove(pl.id);
          window.PocuSupabase?.syncFavoritePlaylist(pl.id, false);
          heart.classList.remove('active');
          heart.setAttribute('aria-label', 'В избранное');
        } else {
          window.PocuStore.favoritePlaylists.add({
            id: pl.id,
            name: pl.name,
            description: pl.description || '',
            coverUrl: pl.coverUrl || '',
            authorId: pl.authorId,
            authorName: pl.authorName,
            trackIds: (pl.trackIds || []).slice()
          });
          window.PocuSupabase?.syncFavoritePlaylist(pl.id, true);
          heart.classList.add('active');
          heart.setAttribute('aria-label', 'Убрать из избранного');
          heart.classList.add('just-activated');
          setTimeout(() => heart.classList.remove('just-activated'), 450);
        }
      });
      els.actions.appendChild(heart);
    }

    if (moreBtn) els.actions.appendChild(moreBtn);
  }

  /* ============ Треки ============ */
  function renderTracks(pl, ordered, canEditTracks = current?.mode === 'own') {
    els.tracks.replaceChildren();
    if (!ordered.length) {
      els.tracks.innerHTML = PocuState.html({
        iconName: 'playlist',
        title: 'Плейлист пуст',
        sub: 'Добавь треки через ⋯ на странице трека'
      });
      return;
    }

    const frag = document.createDocumentFragment();
    ordered.forEach((track, i) => {
      frag.appendChild(PocuTrackCard.create(track, {
        index: i,
        showHeart: false,
        showRemove: canEditTracks,
        onPlay: () => window.PocuPlayer.play(track),
        onRemove: canEditTracks ? () => {
          if (current.mode === 'own') window.PocuStore.playlists.removeTrack(pl.id, track.id);
          else current.data.trackIds = (current.data.trackIds || []).filter(id => id !== track.id);
          window.PocuSupabase?.syncPlaylistTrackRemove(pl.id, track.id);
          if (current.mode === 'collab') renderScreen();
        } : undefined
      }));
    });
    els.tracks.appendChild(frag);

    PocuTrackCard.syncPlaying(els.tracks, window.PocuPlayer.getState());
    PocuTrackCard.syncHearts(els.tracks, window.PocuStore.favorites.all());
  }

  /* ============ Inline edit: название ============ */
  function startInlineTitleEdit() {
    if (!current || current.mode !== 'own' || !current.data) return;
    if (els.title.querySelector('.inline-edit-input')) return;

    const id = current.id;
    const oldVal = current.data.name || '';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'inline-edit-input inline-edit-input--title';
    input.value = oldVal;
    input.maxLength = 100;
    input.setAttribute('aria-label', 'Название плейлиста');

    els.titleText.style.display = 'none';
    els.titleEdit.style.display = 'none';
    els.title.appendChild(input);
    requestAnimationFrame(() => { input.focus(); input.select(); });

    let done = false;
    const finish = (save) => {
      if (done) return;
      done = true;
      const v = input.value.trim();
      input.remove();
      els.titleText.style.display = '';
      els.titleEdit.style.display = '';
      if (save && v && v !== oldVal && current && current.id === id) {
        window.PocuStore.playlists.rename(id, v);
        window.PocuSupabase?.syncPlaylistRename?.(id, v);
        current.data = window.PocuStore.playlists.get(id);
      }
      if (current && current.id === id) renderScreen();
    };

    input.addEventListener('keydown', e => {
      if (e.key === 'Enter')  { e.preventDefault(); finish(true); }
      if (e.key === 'Escape') { e.preventDefault(); finish(false); }
    });
    input.addEventListener('blur', () => finish(true));
  }

  /* ============ Inline edit: описание ============ */
  function startInlineDescEdit() {
    if (!current || current.mode !== 'own' || !current.data) return;
    if (els.desc.querySelector('.inline-edit-input')) return;

    const id = current.id;
    const oldVal = current.data.description || '';
    const ta = document.createElement('textarea');
    ta.className = 'inline-edit-input inline-edit-input--desc';
    ta.value = oldVal;
    ta.maxLength = 200;
    ta.placeholder = 'О чём этот плейлист?';
    ta.setAttribute('aria-label', 'Описание плейлиста');

    els.descText.style.display = 'none';
    els.descEdit.style.display = 'none';
    els.desc.appendChild(ta);
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(ta.value.length, ta.value.length);
    });

    let done = false;
    const finish = (save) => {
      if (done) return;
      done = true;
      const v = ta.value.trim();
      ta.remove();
      els.descText.style.display = '';
      els.descEdit.style.display = '';
      if (save && v !== oldVal && current && current.id === id) {
        window.PocuStore.playlists.update(id, { description: v });
        window.PocuSupabase?.syncPlaylistUpdate?.(id, { description: v });
        current.data = window.PocuStore.playlists.get(id);
      }
      if (current && current.id === id) renderScreen();
    };

    ta.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); finish(false); return; }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        finish(true);
      }
    });
    ta.addEventListener('blur', () => finish(true));
  }

  /* ============ Публичность ============ */
  function togglePublic(pl, user) {
    if (!user) {
      toast('Войдите, чтобы публиковать плейлисты');
      return;
    }
    const nextValue = !pl.isPublic;
    if (nextValue && !pl.coverUrl && !pl.description) {
      const ok = confirm('Плейлист будет виден всем в поиске. Продолжить?');
      if (!ok) return;
    }
    window.PocuStore.playlists.update(pl.id, { isPublic: nextValue });
    window.PocuSupabase?.syncPlaylistUpdate(pl.id, { isPublic: nextValue });
    current.data = window.PocuStore.playlists.get(pl.id);
    renderScreen();
  }

  /* ============ Обложка ============ */
  function pickCover() {
    if (!current || current.mode !== 'own') return;
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*';
    fileInput.onchange = async e => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 8 * 1024 * 1024) { toast('Файл больше 8 МБ'); return; }
      toast('Загрузка обложки...');
      const url = await window.PocuSupabase?.uploadPlaylistCover?.(current.id, file);
      if (!url) { toast('Не удалось загрузить'); return; }
      window.PocuStore.playlists.update(current.id, { coverUrl: url });
      window.PocuSupabase?.syncPlaylistUpdate(current.id, { coverUrl: url });
      current.data = window.PocuStore.playlists.get(current.id);
      renderScreen();
      toast('Обложка обновлена');
    };
    fileInput.click();
  }

  function deleteCover() {
    if (!current || current.mode !== 'own' || !current.data) return;
    if (!current.data.coverUrl) return;
    if (!confirm('Удалить обложку плейлиста?')) return;

    window.PocuStore.playlists.update(current.id, { coverUrl: '' });
    window.PocuSupabase?.syncPlaylistUpdate(current.id, { coverUrl: '' });
    current.data = window.PocuStore.playlists.get(current.id);
    renderScreen();
    toast('Обложка удалена');
  }

  /* ============ Confirm sheet ============ */
  function ensureConfirmSheet() {
    if (document.getElementById('sheetConfirmDelete')) return;
    const s = document.createElement('div');
    s.className = 'sheet-overlay';
    s.id = 'sheetConfirmDelete';
    s.innerHTML = `
      <div class="sheet-panel">
        <div class="sheet-header"><h2>Удалить плейлист?</h2></div>
        <div class="sheet-body"><p id="confirmDeleteText" style="font-size:14px;line-height:1.5;color:var(--text-dim);margin:0"></p></div>
        <div class="sheet-actions">
          <button class="btn btn-secondary" id="confirmDeleteCancel">Отмена</button>
          <button class="btn btn-primary" id="confirmDeleteOk">Удалить</button>
        </div>
      </div>`;
    document.body.appendChild(s);
    s.addEventListener('click', e => { if (e.target === s) s.classList.remove('open'); });
    s.querySelector('#confirmDeleteCancel').addEventListener('click', () => s.classList.remove('open'));
  }

  /* ============ Контекст-меню [...] ============ */
  function ensurePlaylistMenu() {
    if (document.getElementById('playlistContextOverlay')) return;
    plMenuOverlay = document.createElement('div');
    plMenuOverlay.className = 'context-overlay';
    plMenuOverlay.id = 'playlistContextOverlay';
    plMenu = document.createElement('div');
    plMenu.className = 'context-menu';
    plMenu.id = 'playlistContextMenu';
    plMenu.setAttribute('role', 'menu');
    plMenuOverlay.appendChild(plMenu);
    document.body.appendChild(plMenuOverlay);

    plMenuOverlay.addEventListener('click', e => {
      if (e.target === plMenuOverlay) closePlaylistMenu();
    });
  }

  function openPlaylistMenu(anchor, pl, isOwn, user) {
    ensurePlaylistMenu();

    const items = [];
    if (isOwn) {
      items.push({ action: 'toggle-public', label: pl.isPublic ? 'Скрыть из поиска' : 'Опубликовать', icon: MENU_ICONS.publish });
      items.push({ action: 'collaborate', label: 'Совместный доступ', icon: MENU_ICONS.collaborators });
    }
    items.push({ action: 'share', label: 'Поделиться', icon: MENU_ICONS.share });
    if (isOwn) {
      items.push({ action: 'delete', label: 'Удалить плейлист', danger: true, icon: MENU_ICONS.delete });
    }

    plMenu.innerHTML = items.map(it => `
      <button class="context-item" data-action="${it.action}">
        <span class="context-icon">${it.icon}</span>
        <span class="context-label"${it.danger ? ' style="color:#ff4d8d"' : ''}>${escapeHtml(it.label)}</span>
      </button>
    `).join('');

    plMenu.querySelectorAll('[data-action]').forEach(btn => {
      btn.addEventListener('click', () => {
        const a = btn.dataset.action;
        closePlaylistMenu();
        if (a === 'toggle-public') togglePublic(pl, user);
        else if (a === 'collaborate') openCollaboratorsSheet(pl);
        else if (a === 'share')    sharePlaylist(pl);
        else if (a === 'delete')   confirmDeletePlaylist(pl);
      });
    });

    plMenuOverlay.classList.add('open');
    positionPlaylistMenu(anchor);
  }

  function positionPlaylistMenu(anchor) {
    const m = 16, vw = window.innerWidth, vh = window.innerHeight;

    plMenu.style.left = '0px';
    plMenu.style.top = '0px';
    plMenu.style.maxHeight = '';
    plMenu.style.overflowY = '';

    const r1 = plMenu.getBoundingClientRect();
    if (r1.height > vh - 2 * m) {
      plMenu.style.maxHeight = (vh - 2 * m) + 'px';
      plMenu.style.overflowY = 'auto';
    }

    const rect = plMenu.getBoundingClientRect();
    const a = anchor.getBoundingClientRect();

    let left = a.right - rect.width;
    if (left < m) left = m;
    if (left + rect.width > vw - m) left = vw - rect.width - m;

    let top = a.bottom + 6;
    if (top + rect.height > vh - m) {
      top = a.top - rect.height - 6;
      if (top < m) top = m;
    }

    plMenu.style.left = left + 'px';
    plMenu.style.top  = top + 'px';
  }

  function closePlaylistMenu() {
    plMenuOverlay?.classList.remove('open');
  }

  let collaborativeTrackSheet = null;
  let collaborativeTrackSearchTimer = null;

  function openCollaborativeTrackPicker(pl) {
    if (!collaborativeTrackSheet) {
      collaborativeTrackSheet = document.createElement('div');
      collaborativeTrackSheet.className = 'sheet-overlay';
      collaborativeTrackSheet.id = 'sheet-collaborative-tracks';
      collaborativeTrackSheet.innerHTML = `
        <div class="sheet-panel">
          <div class="sheet-header"><h2>Добавить треки</h2></div>
          <div class="sheet-body">
            <input type="search" data-shared-track-search placeholder="Найти трек или исполнителя" autocomplete="off">
            <div data-shared-track-results></div>
          </div>
          <div class="sheet-actions"><button class="btn btn-secondary" type="button" data-shared-track-close>Готово</button></div>
        </div>`;
      document.body.appendChild(collaborativeTrackSheet);
      collaborativeTrackSheet.querySelector('[data-shared-track-close]')?.addEventListener('click', () => collaborativeTrackSheet.classList.remove('open'));
      collaborativeTrackSheet.addEventListener('click', e => { if (e.target === collaborativeTrackSheet) collaborativeTrackSheet.classList.remove('open'); });
      collaborativeTrackSheet.querySelector('[data-shared-track-search]')?.addEventListener('input', e => {
        clearTimeout(collaborativeTrackSearchTimer);
        const query = e.target.value.trim();
        collaborativeTrackSearchTimer = setTimeout(() => {
          const active = current;
          if (active?.id === collaborativeTrackSheet.dataset.playlistId) renderCollaborativeTrackResults(active.data, query);
        }, 140);
      });
    }
    collaborativeTrackSheet.dataset.playlistId = pl.id;
    collaborativeTrackSheet.querySelector('[data-shared-track-search]').value = '';
    collaborativeTrackSheet.querySelector('[data-shared-track-results]').replaceChildren();
    collaborativeTrackSheet.classList.add('open');
    collaborativeTrackSheet.querySelector('[data-shared-track-search]').focus();
  }

  function renderCollaborativeTrackResults(pl, query) {
    const target = collaborativeTrackSheet?.querySelector('[data-shared-track-results]');
    if (!target || !current || current.id !== pl.id || current.mode !== 'collab') return;
    target.replaceChildren();
    if (query.length < 2) return;
    const existing = new Set(current.data.trackIds || []);
    const matches = window.PocuLibrary.search(query).filter(track => !existing.has(track.id)).slice(0, 20);
    if (!matches.length) {
      const empty = document.createElement('div');
      empty.className = 'hint';
      empty.textContent = 'Новых совпадений не найдено';
      target.appendChild(empty);
      return;
    }
    matches.forEach(track => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'settings-row';
      row.textContent = `${track.title} — ${track.artist}`;
      row.addEventListener('click', async () => {
        row.disabled = true;
        try {
          const saved = await window.PocuSupabase.syncPlaylistTrackAdd(pl.id, track.id);
          if (!saved) throw new Error('track was not saved');
          if (!current || current.id !== pl.id) return;
          if (!current.data.trackIds.includes(track.id)) current.data.trackIds.push(track.id);
          renderScreen();
          row.textContent = 'Добавлено';
          row.disabled = true;
        } catch (e) {
          row.disabled = false;
          toast('Не удалось добавить трек');
        }
      });
      target.appendChild(row);
    });
  }

  let collaboratorsSheet = null;
  let collaboratorsSearchTimer = null;

  function openCollaboratorsSheet(pl) {
    if (!window.PocuSupabase?.fetchPlaylistCollaborators) return;
    if (!collaboratorsSheet) {
      collaboratorsSheet = document.createElement('div');
      collaboratorsSheet.className = 'sheet-overlay';
      collaboratorsSheet.id = 'sheet-playlist-collaborators';
      collaboratorsSheet.innerHTML = `
        <div class="sheet-panel">
          <div class="sheet-header"><h2>Совместный доступ</h2></div>
          <div class="sheet-body">
            <div class="hint">Добавляй пользователей с публичным профилем. Они смогут добавлять и удалять треки.</div>
            <input type="search" data-collab-search placeholder="Найти пользователя" autocomplete="off">
            <div data-collab-results></div>
            <div class="section-head"><h2>Участники</h2></div>
            <div data-collab-members></div>
          </div>
          <div class="sheet-actions"><button class="btn btn-secondary" type="button" data-collab-close>Готово</button></div>
        </div>`;
      document.body.appendChild(collaboratorsSheet);
      collaboratorsSheet.querySelector('[data-collab-close]')?.addEventListener('click', () => collaboratorsSheet.classList.remove('open'));
      collaboratorsSheet.addEventListener('click', e => { if (e.target === collaboratorsSheet) collaboratorsSheet.classList.remove('open'); });
      collaboratorsSheet.querySelector('[data-collab-search]')?.addEventListener('input', e => {
        clearTimeout(collaboratorsSearchTimer);
        const query = e.target.value.trim();
        collaboratorsSearchTimer = setTimeout(() => {
          const activeId = collaboratorsSheet.dataset.playlistId;
          const activePlaylist = window.PocuStore.playlists.get(activeId);
          if (activePlaylist) searchCollaboratorUsers(activePlaylist, query);
        }, 180);
      });
    }
    collaboratorsSheet.dataset.playlistId = pl.id;
    collaboratorsSheet.querySelector('[data-collab-search]').value = '';
    collaboratorsSheet.querySelector('[data-collab-results]').replaceChildren();
    collaboratorsSheet.classList.add('open');
    renderCollaboratorMembers(pl);
  }

  async function renderCollaboratorMembers(pl) {
    const target = collaboratorsSheet?.querySelector('[data-collab-members]');
    if (!target) return;
    target.textContent = 'Загрузка…';
    const members = await window.PocuSupabase.fetchPlaylistCollaborators(pl.id);
    if (!collaboratorsSheet?.classList.contains('open') || collaboratorsSheet.dataset.playlistId !== pl.id) return;
    target.replaceChildren();
    if (!members.length) {
      const empty = document.createElement('div');
      empty.className = 'hint';
      empty.textContent = 'Пока никто не добавлен';
      target.appendChild(empty);
      return;
    }
    members.forEach(member => {
      const row = document.createElement('div');
      row.className = 'settings-row';
      const name = document.createElement('span');
      name.textContent = member.displayName;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'btn-text';
      remove.textContent = 'Убрать';
      remove.addEventListener('click', async () => {
        const result = await window.PocuSupabase.removePlaylistCollaborator(pl.id, member.userId);
        if (result?.error) { toast('Не удалось убрать участника'); return; }
        renderCollaboratorMembers(pl);
      });
      row.append(name, remove);
      target.appendChild(row);
    });
  }

  async function searchCollaboratorUsers(pl, query) {
    const target = collaboratorsSheet?.querySelector('[data-collab-results]');
    if (!target) return;
    target.replaceChildren();
    if (query.length < 2) return;
    const [profiles, members] = await Promise.all([
      window.PocuSupabase.fetchPublicProfiles(query, 12),
      window.PocuSupabase.fetchPlaylistCollaborators(pl.id)
    ]);
    if (!collaboratorsSheet?.classList.contains('open') || collaboratorsSheet.dataset.playlistId !== pl.id) return;
    const existing = new Set(members.map(m => m.userId));
    const myId = window.PocuSupabase.getUser()?.id;
    const matches = profiles.filter(p => p.id !== myId && !existing.has(p.id));
    if (!matches.length) {
      const empty = document.createElement('div');
      empty.className = 'hint';
      empty.textContent = 'Никого не найдено';
      target.appendChild(empty);
      return;
    }
    matches.forEach(profile => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'settings-row';
      row.textContent = profile.displayName;
      row.addEventListener('click', async () => {
        row.disabled = true;
        const result = await window.PocuSupabase.addPlaylistCollaborator(pl.id, profile.id);
        if (result?.error) { row.disabled = false; toast('Не удалось добавить пользователя'); return; }
        toast('Пользователь добавлен');
        searchCollaboratorUsers(pl, query);
        renderCollaboratorMembers(pl);
      });
      target.appendChild(row);
    });
  }

  function sharePlaylist(pl) {
    const url = window.PocuRouter?.build?.('playlist', pl.id) || location.href;
    const text = `Плейлист «${pl.name}» в Pocu Music`;
    if (window.PocuShare?.share) window.PocuShare.share(url, pl.name, text);
    else if (navigator.share) navigator.share({ title: pl.name, text, url }).catch(() => {});
  }

  function confirmDeletePlaylist(pl) {
    ensureConfirmSheet();
    const sh = document.getElementById('sheetConfirmDelete');
    const t = sh.querySelector('#confirmDeleteText');
    const ok = sh.querySelector('#confirmDeleteOk');
    t.textContent = `Плейлист «${pl.name}» будет удалён безвозвратно.`;
    ok.onclick = () => {
      sh.classList.remove('open');
      window.PocuStore.playlists.delete(pl.id);
      window.PocuSupabase?.syncPlaylistDelete(pl.id);
      closeScreen();
    };
    sh.classList.add('open');
  }

  /* ============ helpers ============ */
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c =>
      ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
  }
  function toast(t) {
    let el = document.getElementById('pocuToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'pocuToast';
      el.className = 'pulse-toast';
      document.body.appendChild(el);
    }
    el.textContent = t;
    window.PocuPulse?.positionToast?.(el);
    requestAnimationFrame(() => el.classList.add('show'));
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('show'), 2000);
  }

  return {
    init,
    openPlaylistScreen,
    openSmartMix,
    openPlaylist,
    refreshOpenPlaylist,
    closePlaylistScreen: closeScreen,
    renderPlaylists,
    openCreateSheet: openSheet
  };
})();