/* Pocu Music — глобальные клавиатурные шорткаты (ПК) */
window.PocuKeyboard = (() => {
  let initialized = false;

  function isTouchOnly() {
    return window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  }

  function isTextInput(el) {
    if (!el) return false;
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (el.isContentEditable) return true;
    return false;
  }

  function isButtonOrLink(el) {
    if (!el) return false;
    const tag = el.tagName;
    if (tag === 'BUTTON' || tag === 'A') return true;
    if (el.getAttribute && el.getAttribute('role') === 'button') return true;
    return false;
  }

  /* Оверлеи, которые САМИ обрабатывают Escape (context-menu.js, eq-ui.js) */
  function isAnyManagedOverlayOpen() {
    return !!(
      document.querySelector('.track-drawer-overlay.open') ||
      document.getElementById('contextOverlay')?.classList.contains('open') ||
      document.getElementById('reportSheet')?.classList.contains('open') ||
      document.getElementById('sheet-eq')?.classList.contains('open')
    );
  }

  function closeSheetIfOpen(id) {
    const el = document.getElementById(id);
    if (el?.classList.contains('open')) {
      el.classList.remove('open');
      return true;
    }
    return false;
  }

  function effectiveZ(el) {
    const inline = parseInt(el.style.zIndex, 10);
    if (Number.isFinite(inline)) return inline;
    const computed = parseInt(getComputedStyle(el).zIndex, 10);
    if (Number.isFinite(computed)) return computed;
    return 0;
  }

  function closeTopMainOverlay() {
    // 1. Sheets, у которых нет своего Escape-обработчика
    if (closeSheetIfOpen('sheet-auth'))            return true;
    if (closeSheetIfOpen('sheet-recovery'))        return true;
    if (closeSheetIfOpen('sheet-prefs'))           return true;
    if (closeSheetIfOpen('sheet-create-playlist')) return true;

    // 2. Now-playing (всегда над остальными)
    const np = document.getElementById('nowPlaying');
    if (np?.classList.contains('open')) {
      window.PocuUI?.closeNowPlaying?.();
      return true;
    }

    // 3. Основные оверлеи — закрываем верхний по z-index
    const SEL = '.playlist-overlay.open, .artist-overlay.open, .track-overlay.open, ' +
                '.album-overlay.open, .genre-overlay.open';
    const overlays = [...document.querySelectorAll(SEL)];
    if (!overlays.length) return false;

    let top = null, topZ = -Infinity;
    for (const o of overlays) {
      const z = effectiveZ(o);
      if (z > topZ) { topZ = z; top = o; }
    }
    if (!top) return false;

    switch (top.id) {
      case 'trackScreen':    window.PocuTrackUI?.close?.();           return true;
      case 'albumScreen':    window.PocuAlbumUI?.closeAlbum?.();      return true;
      case 'artistScreen':   window.PocuArtistUI?.closeArtist?.();    return true;
      case 'genreScreen':    window.PocuGenreUI?.close?.();           return true;
      case 'playlistScreen': window.PocuPlaylistsUI?.closePlaylistScreen?.(); return true;
      case 'historyScreen':
        top.classList.remove('open');
        top.setAttribute('aria-hidden', 'true');
        document.body.classList.remove('playlist-open');
        return true;
    }

    // likedTracks / likedAlbums / allPlaylists / likedArtists —
    // используем их нативную кнопку «Назад», которая уже вызывает нужный close()
    const backBtn = top.querySelector(
      '#likedTracksBackBtn, #likedAlbumsBackBtn, #allPlaylistsBackBtn, #likedArtistsBackBtn'
    );
    if (backBtn) { backBtn.click(); return true; }

    // Fallback: просто снимаем .open
    top.classList.remove('open');
    top.setAttribute('aria-hidden', 'true');
    return true;
  }

  function handleKey(e) {
    if (e.isComposing) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const target = e.target;
    const player = window.PocuPlayer;
    if (!player) return;

    /* ---------- Space: play / pause ---------- */
    if (e.code === 'Space' || e.key === ' ') {
      if (e.repeat) return;
      if (isTextInput(target) || isButtonOrLink(target)) return;
      if (target?.closest?.('button, a, [role="button"]')) return;
      e.preventDefault();
      player.togglePlay();
      return;
    }

    /* ---------- ←/→ : seek ±5s ; Shift+←/→ : prev/next ---------- */
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      if (isTextInput(target)) return;
      if (target?.tagName === 'SELECT') return;
      if (target?.type === 'radio' || target?.type === 'range') return;
      e.preventDefault();
      if (e.shiftKey) {
        if (e.key === 'ArrowLeft') player.prev();
        else                       player.next();
      } else {
        const state = player.getState();
        const delta = e.key === 'ArrowRight' ? 5 : -5;
        player.seek((state.time || 0) + delta);
      }
      return;
    }

    /* ---------- L: like/unlike текущего трека ---------- */
    if (e.key === 'l' || e.key === 'L') {
      if (e.repeat) return;
      if (isTextInput(target)) return;
      const t = player.current;
      if (!t) return;
      e.preventDefault();
      const wasFav = window.PocuStore?.favorites?.has(t.id);
      window.PocuStore?.favorites?.toggle(t.id);
      window.PocuSupabase?.syncFavorite?.(t.id, !wasFav);
      window.PocuShare?.toast?.(wasFav ? 'Убрано из избранного' : 'Добавлено в избранное');
      return;
    }

    /* ---------- M: mute ---------- */
    if (e.key === 'm' || e.key === 'M') {
      if (e.repeat) return;
      if (isTextInput(target)) return;
      e.preventDefault();
      player.toggleMute();
      const s = player.getState();
      window.PocuShare?.toast?.(
        s.muted ? 'Без звука' : `Звук ${Math.round((s.volume || 0) * 100)}%`
      );
      return;
    }

    /* ---------- Escape: закрыть верхний оверлей ---------- */
    if (e.key === 'Escape' || e.key === 'Esc') {
      // Если открыт overlay с собственным Escape-обработчиком — не мешаем
      if (isAnyManagedOverlayOpen()) return;
      closeTopMainOverlay();
      return;
    }
  }

  function onKeyDown(e) {
    try { handleKey(e); }
    catch (err) { console.warn('[keyboard] error:', err); }
  }

  function init() {
    if (initialized) return;
    initialized = true;
    if (isTouchOnly()) return;
    // capture: true — гарантирует, что наш Escape-обработчик отработает
    // раньше document-обработчиков context-menu.js / eq-ui.js
    document.addEventListener('keydown', onKeyDown, { capture: true });
    console.log('[keyboard] shortcuts enabled');
  }

  return { init };
})();