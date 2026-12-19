(() => {
  'use strict';

  const PLAY_ICON = '<svg class="icon-play" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg><svg class="icon-pause" viewBox="0 0 24 24" fill="currentColor"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>';
  let playerSyncBound = false;
  const MENU_ICON = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>';

  function enhance(tile, options = {}) {
    if (!tile) return tile;
    const artWrap = options.artWrap || tile.querySelector('.home-tile-art-wrap, .recent-art-wrap');
    const info = options.info || tile.querySelector('.home-tile-info, .recent-tile-info');
    if (!artWrap) return tile;

    tile.classList.add('pocu-tile-unified');
    if (options.playbackSource) { tile.dataset.pocuSourceType = String(options.playbackSource.type || ''); tile.dataset.pocuSourceTitle = String(options.playbackSource.title || ''); }
    bindPlayerSync();
    artWrap.classList.add('home-tile-art-wrap');
    const art = artWrap.querySelector('.home-tile-art, .recent-art');
    art?.classList.add('home-tile-art');

    let overlay = artWrap.querySelector('.home-tile-play-overlay');
    if (!overlay) {
      overlay = document.createElement('button');
      overlay.type = 'button';
      overlay.className = 'home-tile-play-overlay';
      overlay.setAttribute('aria-label', '?????????????');
      overlay.innerHTML = PLAY_ICON;
      artWrap.appendChild(overlay);
    }
    if (!overlay.dataset.pocuPlayBound && typeof options.onPlay === 'function') {
      overlay.dataset.pocuPlayBound = '1';
      overlay.setAttribute('aria-hidden', 'false');
      overlay.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        const mobile = window.matchMedia?.('(max-width: 899px) and (hover: none)').matches;
        if (mobile && tile.classList.contains('playing')) {
          window.PocuPlayer?.togglePlay?.();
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
        menu.setAttribute('aria-label', 'Действия');
        menu.innerHTML = MENU_ICON;
        info.appendChild(menu);
      }
      if (menu && !hadMenu && !menu.dataset.pocuMenuBound) {
        menu.dataset.pocuMenuBound = '1';
        menu.addEventListener('click', e => {
          e.preventDefault();
          e.stopPropagation();
          const track = typeof options.getMenuTrack === 'function' ? options.getMenuTrack() : options.menuTrack;
          if (!track) return;
          const rect = menu.getBoundingClientRect();
          window.PocuContextMenu?.openAt?.(track, rect.right, rect.top);
        });
        menu.addEventListener('keydown', e => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          e.stopPropagation();
          menu.click();
        });
      }
    }
    return tile;
  }

  function bindPlayerSync() {
    if (playerSyncBound || !window.PocuPlayer?.subscribe) return;
    playerSyncBound = true;
    window.PocuPlayer.subscribe(state => {
      const source = state.source || {};
      document.querySelectorAll('.pocu-tile-unified[data-pocu-source-type]').forEach(tile => {
        tile.classList.toggle('playing', !!(state.playing && source.type === tile.dataset.pocuSourceType && source.title === tile.dataset.pocuSourceTitle));
      });
    });
  }
  window.PocuTileUI = { enhance };
})();
