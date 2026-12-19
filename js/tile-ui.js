(() => {
  'use strict';

  const PLAY_ICON = '<svg class="icon-play" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg><svg class="icon-pause" viewBox="0 0 24 24" fill="currentColor"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>';
  const MENU_ICON = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>';
  let playerSyncBound = false;

  function isCurrentTile(tile, state) {
    const trackId = state.track?.id;
    if (trackId != null && tile.dataset.id != null && String(tile.dataset.id) === String(trackId)) return true;

    const source = state.source || {};
    const sourceType = tile.dataset.pocuSourceType;
    const sourceTitle = tile.dataset.pocuSourceTitle;
    if (sourceType && sourceTitle && source.type === sourceType && source.title === sourceTitle) return true;

    if (source.type === 'mix' && tile.dataset.mixTitle === source.title) {
      const ids = tile._mixQueueIds || [];
      return trackId != null && ids.map(String).includes(String(trackId));
    }
    return false;
  }

  function syncTiles(state) {
    const mobile = window.matchMedia?.('(max-width: 899px) and (hover: none)').matches;
    const source = state.source || {};
    document.querySelectorAll('.pocu-tile-unified').forEach(tile => {
      // Keep the existing desktop state behavior unchanged.
      const active = mobile
        ? isCurrentTile(tile, state)
        : !!(tile.dataset.pocuSourceType && tile.dataset.pocuSourceTitle &&
             source.type === tile.dataset.pocuSourceType && source.title === tile.dataset.pocuSourceTitle);
      tile.classList.toggle('playing', !!state.playing && active);
    });
  }

  function bindPlayerSync() {
    if (playerSyncBound || !window.PocuPlayer?.subscribe) return;
    playerSyncBound = true;
    window.PocuPlayer.subscribe(syncTiles);
  }

  function refresh() {
    if (window.PocuPlayer?.getState) syncTiles(window.PocuPlayer.getState());
  }

  function enhance(tile, options = {}) {
    if (!tile) return tile;
    const artWrap = options.artWrap || tile.querySelector('.home-tile-art-wrap, .recent-art-wrap');
    const info = options.info || tile.querySelector('.home-tile-info, .recent-tile-info');
    if (!artWrap) return tile;

    tile.classList.add('pocu-tile-unified');
    if (options.playbackSource) {
      tile.dataset.pocuSourceType = String(options.playbackSource.type || '');
      tile.dataset.pocuSourceTitle = String(options.playbackSource.title || '');
    }
    bindPlayerSync();
    artWrap.classList.add('home-tile-art-wrap');
    const art = artWrap.querySelector('.home-tile-art, .recent-art');
    art?.classList.add('home-tile-art');

    let overlay = artWrap.querySelector('.home-tile-play-overlay');
    if (!overlay) {
      overlay = document.createElement('button');
      overlay.type = 'button';
      overlay.className = 'home-tile-play-overlay';
      overlay.innerHTML = PLAY_ICON;
      artWrap.appendChild(overlay);
    }
    if (overlay.tagName === 'BUTTON') overlay.type = 'button';
    overlay.setAttribute('aria-label', 'Пауза');
    overlay.setAttribute('aria-hidden', 'false');

    if (!overlay.dataset.pocuPlayBound && typeof options.onPlay === 'function') {
      overlay.dataset.pocuPlayBound = '1';
      overlay.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();

        const player = window.PocuPlayer;
        if (!player) return;
        const state = player.getState?.() || {};
        const mobile = window.matchMedia?.('(max-width: 899px) and (hover: none)').matches;
        if (mobile && state.playing && isCurrentTile(tile, state)) {
          player.togglePlay?.();
          return;
        }
        options.onPlay();
      });
    }

    if (info) {
      info.classList.add('home-tile-info');
      const text = info.querySelector('.home-tile-text, .recent-tile-text');
      text?.classList.add('home-tile-text');
      const name = text?.querySelector('.home-tile-name, .recent-title');
      name?.classList.add('home-tile-name');
      const subtitle = text?.querySelector('.home-tile-artist, .recent-artist');
      subtitle?.classList.add('home-tile-artist');

      let menu = info.querySelector('.tile-menu');
      const hadMenu = !!menu;
      if (options.showMenu === false) {
        if (menu) menu.remove();
        menu = null;
      } else if (!menu) {
        menu = document.createElement('div');
        menu.className = 'tile-menu';
        menu.setAttribute('role', 'button');
        menu.setAttribute('tabindex', '0');
        menu.setAttribute('aria-label', 'Открыть меню');
        menu.innerHTML = MENU_ICON;
        info.appendChild(menu);
      }
      if (menu && !hadMenu && !menu.dataset.pocuMenuBound) {
        menu.dataset.pocuMenuBound = '1';
        menu.addEventListener('click', event => {
          event.preventDefault();
          event.stopPropagation();
          const track = typeof options.getMenuTrack === 'function' ? options.getMenuTrack() : options.menuTrack;
          if (!track) return;
          const rect = menu.getBoundingClientRect();
          window.PocuContextMenu?.openAt?.(track, rect.right, rect.top);
        });
        menu.addEventListener('keydown', event => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          event.stopPropagation();
          menu.click();
        });
      }
    }

    if (window.PocuPlayer?.getState) syncTiles(window.PocuPlayer.getState());
    return tile;
  }

  window.PocuTileUI = { enhance, refresh };
})();
