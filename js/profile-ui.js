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
    let totalComplete = 0;
    const byGenre  = new Map();
    const byArtist = new Map();

    for (const [id, s] of Object.entries(stats)) {
      const t = map.get(id);
      const plays    = s.plays    || 0;
      const complete = s.complete || 0;
      totalPlays += plays;
      totalComplete += complete;
      if (!t) continue;

      if (t.genre && plays > 0) {
        const g = byGenre.get(t.genre) || { plays: 0, complete: 0 };
        g.plays += plays;
        g.complete += complete;
        byGenre.set(t.genre, g);
      }
      if (plays > 0) {
        const parts = window.PocuArtists?.splitTrackArtists?.(t) || [t.artist];
        const main = parts[0] || t.artist;
        if (main) byArtist.set(main, (byArtist.get(main) || 0) + plays);
      }
    }

    const completionRate = totalPlays > 0
      ? Math.round((totalComplete / totalPlays) * 100)
      : 0;

    const topGenres = [...byGenre.entries()]
      .filter(([_, v]) => v.plays >= 3)
      .map(([name, v]) => ({
        name,
        plays: v.plays,
        rate: v.plays > 0 ? Math.round((v.complete / v.plays) * 100) : 0
      }))
      .sort((a, b) => (b.rate - a.rate) || (b.plays - a.plays))
      .slice(0, 3);

    const topArtists = [...byArtist.entries()]
      .map(([name, plays]) => ({ name, plays }))
      .sort((a, b) => b.plays - a.plays)
      .slice(0, 3);

    /* Anti-skip: часто скипаемые треки */
    const antiSkip = [];
    for (const [id, s] of Object.entries(stats)) {
      const t = map.get(id);
      const plays = s.plays || 0;
      const skips = s.skips || 0;
      if (!t || plays < 3 || skips < 2) continue;
      const skipRate = Math.round((skips / plays) * 100);
      if (skipRate < 40) continue;
      antiSkip.push({ track: t, plays, skips, skipRate });
    }
    antiSkip.sort((a, b) => b.skipRate - a.skipRate);
    const antiSkipTop = antiSkip.slice(0, 3);

    /* Любимое время суток — из recent (полная история с timestamp) */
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
      totalPlays, totalComplete, completionRate,
      topGenres, topArtists,
      antiSkip: antiSkipTop,
      favoriteSlot,
      hasEnoughData: totalPlays >= 5
    };
  }

  function renderPulseInsights() {
    const el = els.pulse;
    if (!el) return;

    const data = computePulseInsights();

    if (!data.hasEnoughData) {
      el.innerHTML = window.PocuState?.html ? window.PocuState.html({
        iconName: 'chart',
        title: 'Pulse изучает ваш вкус',
        sub: 'Слушайте больше музыки — здесь появится аналитика',
        compact: true
      }) : '<p class="hint">Pulse изучает ваш вкус. Слушайте больше музыки.</p>';
      return;
    }

    let html = '';

    /* Завершённость */
    html += `
      <div class="pulse-insights-completion">
        <div class="pulse-insights-completion-head">
          <span>Завершённость</span>
          <span class="pulse-insights-completion-value">${data.completionRate}%</span>
        </div>
        <div class="pulse-insights-progress">
          <div class="pulse-insights-progress-fill" style="width:${data.completionRate}%"></div>
        </div>
        <div class="pulse-insights-sub">${data.totalComplete} из ${data.totalPlays} дослушано</div>
      </div>
    `;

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
            <span class="pulse-insights-meta">${g.rate}% · ${g.plays}</span>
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

    /* Anti-skip */
    if (data.antiSkip.length) {
      html += `<div class="pulse-insights-block"><div class="pulse-insights-title">Часто пропускаете</div>`;
      data.antiSkip.forEach(t => {
        html += `
          <div class="pulse-insights-item pulse-insights-item--skip">
            <span class="pulse-insights-name">${escapeHtml(t.track.title)}</span>
            <span class="pulse-insights-meta">${t.skipRate}% skip</span>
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

  return { init };
})();