/* Pocu Music — экран «Профиль» (entity layout + Pulse insights) */
window.PocuProfileUI = (() => {
  let els = {};
  let initialized = false;

  function init() {
    if (initialized) return;
    initialized = true;

    els = {
      guest:       document.getElementById('profileGuest'),
      content:     document.getElementById('profileContent'),
      loginBtn:    document.getElementById('profileLoginBtn'),
      avatar:      document.getElementById('profileAvatar'),
      displayName: document.getElementById('profileDisplayName'),
      email:       document.getElementById('profileEmail'),
      info:        document.getElementById('profileInfo'),
      actions:     document.getElementById('profileActions'),
      stats:       document.getElementById('profileStats'),
      pulse:       document.getElementById('profilePulse')
    };

    els.loginBtn?.addEventListener('click', () => window.PocuAuthUI?.openAuthSheet?.());

    document.addEventListener('pocu:auth', render);
    window.PocuStore.subscribe(() => render());
    document.addEventListener('click', e => {
      if (!e.target.closest('.tab-item, #sidebarSettingsBtn')) return;
      if (publicScreen?.classList.contains('open')) closePublicProfile(false);
    }, true);
    render();
  }

  function render() {
    const user = window.PocuSupabase?.getUser?.();
    const loggedIn = !!user;

    els.guest.hidden = loggedIn;
    els.content.hidden = !loggedIn;
    if (!loggedIn) return;

    const prof = window.PocuStore.profile.get();
    els.displayName.textContent = prof.displayName
      || (user.email ? user.email.split('@')[0] : 'Без имени');
    els.email.textContent = user.email || '';

    /* --- аватар --- */
    if (prof.avatarUrl) {
      els.avatar.style.backgroundImage = `url("${prof.avatarUrl}")`;
      els.avatar.textContent = '';
    } else {
      els.avatar.style.backgroundImage = '';
      els.avatar.textContent = (prof.displayName || user.email || '?').slice(0, 1).toUpperCase();
    }

    /* --- счётчики --- */
    const favCount    = window.PocuStore.favorites.all().length;
    const albumCount  = window.PocuStore.favoriteAlbums.all().length;
    const artistCount = window.PocuStore.favoriteArtists.all().length;
    const plCount     = window.PocuStore.playlists.all().length;

    const stats = window.PocuStore.skipStats.all();
    let totalPlays = 0;
    for (const s of Object.values(stats)) totalPlays += s.plays || 0;

    /* --- инфо-строка --- */
    if (els.info) {
      if (user.created_at) {
        const year = new Date(user.created_at).getFullYear();
        els.info.textContent = `В Pocu Music с ${year}`;
      } else {
        els.info.textContent = '';
      }
    }

    /* --- кнопка «Настройки» --- */
    if (els.actions) {
      els.actions.innerHTML = '';
      const settingsBtn = document.createElement('button');
      settingsBtn.type = 'button';
      settingsBtn.className = 'btn btn-secondary';
      settingsBtn.textContent = 'Настройки профиля';
      settingsBtn.addEventListener('click', () => {
        const trigger = document.getElementById('settingsBtn')
                     || document.getElementById('sidebarSettingsBtn');
        trigger?.click();
      });
      els.actions.appendChild(settingsBtn);
    }

    /* --- сетка статистики --- */
    els.stats.innerHTML = `
      <div class="profile-stat-card">
        <div class="profile-stat-value">${favCount}</div>
        <div class="profile-stat-label">Треков в избранном</div>
      </div>
      <div class="profile-stat-card">
        <div class="profile-stat-value">${albumCount}</div>
        <div class="profile-stat-label">Альбомов</div>
      </div>
      <div class="profile-stat-card">
        <div class="profile-stat-value">${artistCount}</div>
        <div class="profile-stat-label">Артистов</div>
      </div>
      <div class="profile-stat-card">
        <div class="profile-stat-value">${plCount}</div>
        <div class="profile-stat-label">Плейлистов</div>
      </div>
      <div class="profile-stat-card">
        <div class="profile-stat-value">${totalPlays}</div>
        <div class="profile-stat-label">Прослушано</div>
      </div>
    `;

    /* --- Pulse о вас --- */
    renderPulseInsights();
  }

  /* ============ Pulse Insights ============ */
  function computePulseInsights() {
    const stats = window.PocuStore.skipStats.all();
    const lib = window.PocuLibrary.all();
    const map = new Map(lib.map(t => [t.id, t]));

    let totalPlays = 0;
    const byGenre  = new Map();
    const byArtist = new Map();

    for (const [id, s] of Object.entries(stats)) {
      const t = map.get(id);
      const plays = s.plays || 0;
      totalPlays += plays;
      if (!t) continue;

      if (t.genre && plays > 0) {
        byGenre.set(t.genre, (byGenre.get(t.genre) || 0) + plays);
      }
      if (plays > 0) {
        const parts = window.PocuArtists?.splitTrackArtists?.(t) || [t.artist];
        const main = parts[0] || t.artist;
        if (main) byArtist.set(main, (byArtist.get(main) || 0) + plays);
      }
    }

    const topGenres = [...byGenre.entries()]
      .filter(([_, plays]) => plays >= 3)
      .map(([name, plays]) => ({ name, plays }))
      .sort((a, b) => b.plays - a.plays)
      .slice(0, 3);

    const topArtists = [...byArtist.entries()]
      .map(([name, plays]) => ({ name, plays }))
      .sort((a, b) => b.plays - a.plays)
      .slice(0, 3);

    /* Любимое время суток — из recent */
    let favoriteSlot = null;
    const recent = window.PocuStore.recent.all();
    if (recent.length >= 20) {
      const slots = { morning: 0, day: 0, evening: 0, night: 0 };
      for (const r of recent) {
        const h = new Date(r.t || 0).getHours();
        if (h >= 5 && h < 12) slots.morning++;
        else if (h >= 12 && h < 18) slots.day++;
        else if (h >= 18 && h < 23) slots.evening++;
        else slots.night++;
      }
      const sorted = Object.entries(slots).sort((a, b) => b[1] - a[1]);
      const [key, count] = sorted[0];
      if (count > 0) {
        const labels = {
          morning: 'Утро (5–12)',
          day:     'День (12–18)',
          evening: 'Вечер (18–23)',
          night:   'Ночь (23–5)'
        };
        favoriteSlot = {
          label: labels[key],
          percent: Math.round((count / recent.length) * 100)
        };
      }
    }

    return {
      totalPlays,
      topGenres, topArtists,
      favoriteSlot,
      hasEnoughData: totalPlays >= 5
    };
  }

  function renderPulseInsights() {
    const el = els.pulse;
    if (!el) return;

    const data = computePulseInsights();

    const hasAny = data.favoriteSlot
      || data.topGenres.length > 0
      || data.topArtists.length > 0;

    if (!data.hasEnoughData || !hasAny) {
      el.innerHTML = window.PocuState?.html ? window.PocuState.html({
        iconName: 'chart',
        title: 'Pulse изучает ваш вкус',
        sub: 'Слушайте больше музыки — здесь появится аналитика',
        compact: true
      }) : '<p class="hint">Pulse изучает ваш вкус. Слушайте больше музыки.</p>';
      return;
    }

    let html = '';

    /* Любимое время суток */
    if (data.favoriteSlot) {
      html += `
        <div class="pulse-insights-row">
          <span class="pulse-insights-label">Любимое время</span>
          <span class="pulse-insights-value">${escapeHtml(data.favoriteSlot.label)}</span>
        </div>
      `;
    }

    /* Топ-жанры */
    if (data.topGenres.length) {
      html += `<div class="pulse-insights-block"><div class="pulse-insights-title">Топ-жанры</div>`;
      data.topGenres.forEach((g, i) => {
        html += `
          <div class="pulse-insights-item">
            <span class="pulse-insights-rank">${i + 1}</span>
            <span class="pulse-insights-name">${escapeHtml(g.name)}</span>
            <span class="pulse-insights-meta">${g.plays}</span>
          </div>
        `;
      });
      html += `</div>`;
    }

    /* Топ-артисты */
    if (data.topArtists.length) {
      html += `<div class="pulse-insights-block"><div class="pulse-insights-title">Топ-артисты</div>`;
      data.topArtists.forEach((a, i) => {
        html += `
          <div class="pulse-insights-item">
            <span class="pulse-insights-rank">${i + 1}</span>
            <span class="pulse-insights-name">${escapeHtml(a.name)}</span>
            <span class="pulse-insights-meta">${a.plays}</span>
          </div>
        `;
      });
      html += `</div>`;
    }

    el.innerHTML = html;
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c =>
      ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
  }

  let publicScreen = null;
  let publicProfileRequest = 0;
  let publicProfilePreviousPlaylistOpen = false;

  async function openPublicProfile(userId) {
    init();
    if (!userId || !window.PocuSupabase?.fetchPublicProfileById) return;
    const requestId = ++publicProfileRequest;
    if (!publicScreen) {
      publicScreen = document.createElement('section');
      publicScreen.className = 'playlist-overlay public-profile-overlay';
      publicScreen.id = 'publicProfileScreen';
      publicScreen.setAttribute('aria-hidden', 'true');
      publicScreen.innerHTML = `
        <div class="playlist-overlay-inner entity-page">
          <button class="back-btn entity-back" type="button" data-profile-back>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>
            <span>Назад</span>
          </button>
          <div class="entity-header entity-header--profile">
            <div class="entity-cover-wrap entity-cover-wrap--round">
              <div class="entity-cover" data-public-avatar>?</div>
            </div>
            <div class="entity-meta">
              <div class="entity-type">Профиль</div>
              <h1 class="entity-title" data-public-name>Загрузка…</h1>
              <div class="entity-info" data-public-count></div>
            </div>
          </div>
          <div class="section-head"><h2>Плейлисты</h2></div>
          <div class="home-row" data-public-playlists></div>
          <div class="hint" data-public-empty hidden>У пользователя пока нет публичных плейлистов.</div>
        </div>`;
      document.body.appendChild(publicScreen);
      publicScreen.querySelector('[data-profile-back]')?.addEventListener('click', closePublicProfile);
      publicScreen.addEventListener('click', e => { if (e.target === publicScreen) closePublicProfile(); });
    }

    publicProfilePreviousPlaylistOpen = document.body.classList.contains('playlist-open');
    window.PocuLayers?.front?.(publicScreen);
    publicScreen.classList.add('open');
    publicScreen.setAttribute('aria-hidden', 'false');
    document.body.classList.add('playlist-open');
    window.PocuRouter?.setHash?.('user', userId);
    const nameEl = publicScreen.querySelector('[data-public-name]');
    const avatarEl = publicScreen.querySelector('[data-public-avatar]');
    const countEl = publicScreen.querySelector('[data-public-count]');
    const listEl = publicScreen.querySelector('[data-public-playlists]');
    nameEl.textContent = 'Загрузка…';
    listEl.replaceChildren();
    const profile = await window.PocuSupabase.fetchPublicProfileById(userId);
    if (requestId !== publicProfileRequest || !publicScreen.classList.contains('open')) return;
    if (!profile) {
      nameEl.textContent = 'Профиль недоступен';
      countEl.textContent = 'Профиль приватный или не существует';
      avatarEl.textContent = '?';
      return;
    }
    nameEl.textContent = profile.displayName;
    avatarEl.textContent = profile.avatarUrl ? '' : (profile.displayName || '?').slice(0,1).toUpperCase();
    avatarEl.style.backgroundImage = profile.avatarUrl ? `url("${profile.avatarUrl}")` : '';
    countEl.textContent = `${profile.playlists.length} публичных плейлистов`;
    const emptyEl = publicScreen.querySelector('[data-public-empty]');
    if (emptyEl) emptyEl.hidden = profile.playlists.length > 0;
    profile.playlists.forEach(pl => {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'home-tile';
      const artWrap = document.createElement('div');
      artWrap.className = 'home-tile-art-wrap';
      const art = document.createElement('div');
      art.className = 'home-tile-art';
      if (pl.coverUrl) art.style.backgroundImage = `url("${pl.coverUrl}")`;
      else { art.classList.add('home-tile-art--placeholder'); art.textContent = (pl.name || '?').slice(0,1).toUpperCase(); }
      artWrap.appendChild(art);
      const info = document.createElement('div');
      info.className = 'home-tile-info';
      const text = document.createElement('div');
      text.className = 'home-tile-text';
      const title = document.createElement('div');
      title.className = 'home-tile-name';
      title.textContent = pl.name;
      const sub = document.createElement('div');
      sub.className = 'home-tile-artist';
      sub.textContent = `${pl.trackIds.length} треков`;
      text.append(title, sub);
      info.appendChild(text);
      tile.append(artWrap, info);
      const playlistTracks = () => (pl.trackIds || []).map(id => window.PocuLibrary.get(id)).filter(Boolean);
      window.PocuTileUI?.enhance?.(tile, {
        artWrap, info, showMenu: false,
        getMenuTrack: () => playlistTracks()[0] || null,
        onPlay: () => { const tracks = playlistTracks(); if (tracks.length) window.PocuPlayer.playQueue(tracks, 0, { type: 'playlist', title: pl.name }); }
      });
      tile.addEventListener('click', () => window.PocuPlaylistsUI?.openPlaylist?.(pl.id, 'public'));
      listEl.appendChild(tile);
    });
  }

  function closePublicProfile(restorePreviousScreen = true) {
    if (!publicScreen) return;
    publicProfileRequest++;
    publicScreen.classList.remove('open');
    publicScreen.setAttribute('aria-hidden', 'true');
    window.PocuLayers?.reset?.(publicScreen);
    document.body.classList.toggle('playlist-open', !!(restorePreviousScreen && publicProfilePreviousPlaylistOpen));
    publicProfilePreviousPlaylistOpen = false;
    window.PocuRouter?.clearHash?.();
  }

  return { init, openPublicProfile, closePublicProfile };
})();