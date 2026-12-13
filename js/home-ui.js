/* Pocu Music — Главная: Pocu Pulse + подборки + prev/next в hero */
window.PocuHomeUI = (() => {
  let els = {};
  let initialized = false;

  let lastPicksHash       = '';
  let lastDiscoveryHash   = '';
  let lastRecentHash      = '';
  let lastPlaylistsHash   = '';
  let lastArtistsHash     = '';
  let lastSimilarHash     = '';
  let lastPocuArtistsHash = '';
  let lastTrackId         = null;
  let mixesSnapshot       = null;

  const colorCache    = new Map();
  const colorPromises = new Map();

  /* ---------- Aurora ---------- */
  function extractAuroraColors(imageUrl) {
    if (!imageUrl) return Promise.resolve(null);
    if (colorCache.has(imageUrl))    return Promise.resolve(colorCache.get(imageUrl));
    if (colorPromises.has(imageUrl)) return colorPromises.get(imageUrl);

    const promise = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = 40; c.height = 40;
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0, 40, 40);
          const data = ctx.getImageData(0, 0, 40, 40).data;
          const sample = (x, y) => {
            const i = (y * 40 + x) * 4;
            return [data[i], data[i + 1], data[i + 2]];
          };
          const raw = [sample(8, 8), sample(32, 32), sample(20, 20)];
          const enhanced = raw.map(([r, g, b]) => {
            const avg = (r + g + b) / 3;
            const boost = 1.7;
            const nr = Math.min(255, Math.round(avg + (r - avg) * boost));
            const ng = Math.min(255, Math.round(avg + (g - avg) * boost));
            const nb = Math.min(255, Math.round(avg + (b - avg) * boost));
            const lum = (nr + ng + nb) / 3;
            const lift = lum < 60 ? 60 - lum : 0;
            return [
              Math.min(255, nr + lift),
              Math.min(255, ng + lift),
              Math.min(255, nb + lift)
            ];
          });
          colorCache.set(imageUrl, enhanced);
          resolve(enhanced);
        } catch (err) {
          console.warn('[aurora] extract failed:', err);
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = imageUrl;
    });
    colorPromises.set(imageUrl, promise);
    return promise;
  }

  function applyAuroraColors(colors) {
    if (!els.pulseCard || !Array.isArray(colors) || colors.length < 3) return;
    const toCss = (c) => `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
    els.pulseCard.style.setProperty('--aurora-1', toCss(colors[0]));
    els.pulseCard.style.setProperty('--aurora-2', toCss(colors[1]));
    els.pulseCard.style.setProperty('--aurora-3', toCss(colors[2]));
  }

  /* ---------- Greeting ---------- */
  const FUNNY_TITLES = [
    "Погрустим или оторвемся?",
    "Что включим в уши?",
    "Кто сегодня в плейлисте?",
    "Врубаем басы?",
    "Ищем новый вайб?",
    "Какие треки спасут этот день?",
    "Танцы до утра или джаз под кофе?",
    "Готов к музыкальному путешествию?",
    "Что сегодня в твоем сердце?",
    "Ловим настроение?",
    "Выбираю трек, пока завариваешь чай.",
    "Музыка — лучший психолог. С чего начнем?",
    "Окунемся в музыку?",
    "Настроение: музыка.",
    "Я твой личный дирижёр на сегодня."
  ];

  function updateGreeting() {
    const el = document.getElementById('homeGreeting');
    if (!el) return;
    const hour = new Date().getHours();
    let text = 'Добрый вечер';
    if (hour >= 5 && hour < 12) text = 'Доброе утро';
    else if (hour >= 12 && hour < 18) text = 'Добрый день';
    else if (hour >= 18 && hour < 23) text = 'Добрый вечер';
    else text = 'Доброй ночи';
    el.textContent = text;
  }

  function updateTitle() {
    const el = document.getElementById('homeTitle');
    if (!el) return;
    el.textContent = FUNNY_TITLES[Math.floor(Math.random() * FUNNY_TITLES.length)];
  }

  /* ---------- Safe wrapper ---------- */
  function safe(fn) {
    try { fn(); } catch (e) { console.warn('[home-ui]', fn.name || '?', e); }
  }

  /* ---------- init ---------- */
  function init() {
    if (initialized) return;
    initialized = true;

    els = {
      pulseCard:        document.getElementById('pulseCard'),
      pulseAurora:      document.getElementById('pulseAurora'),
      pulseArtCard:     document.getElementById('pulseArtCard'),
      pulseArtImg:      document.getElementById('pulseArtImg'),
      pulseTitle:       document.getElementById('pulseTitle'),
      pulseArtist:      document.getElementById('pulseArtist'),
      pulseBrand:       document.getElementById('pulseBrand'),
      pulseQueue:       document.getElementById('pulseQueue'),
      pulsePlay:        document.getElementById('pulsePlay'),
      pulsePrev:        document.getElementById('pulsePrev'),
      pulseNext:        document.getElementById('pulseNext'),
      pulseRefresh:     document.getElementById('pulseRefresh'),
      pulseEq:          document.getElementById('pulseEq'),
      pulseVolumeWrap:   document.querySelector('.pulse-btn-volume-wrap'),
      pulseVolumeBtn:    document.getElementById('pulseVolumeBtn'),
      pulseVolumeSlider: document.getElementById('pulseVolumeSlider'),
      pulseMenuBtn:      document.getElementById('pulseMenuBtn'),
      pulseLike:        document.getElementById('pulseLike'),
      pulseDislike:     document.getElementById('pulseDislike'),
      pulseInsightCard: document.getElementById('pulseInsightCard'),
      pulseInsightIcon: document.getElementById('pulseInsightIcon'),
      pulseInsightText: document.getElementById('pulseInsightText'),

      pulseProgressWrap: document.getElementById('pulseProgressWrap'),
      pulseProgressFill: document.getElementById('pulseProgressFill'),
      pulseProgressText: document.getElementById('pulseProgressText'),

      picksRow:         document.getElementById('homePicksRow'),
      picksSection:     document.getElementById('homePicks'),
      discoveryRow:     document.getElementById('homeDiscoveryRow'),
      discoverySection: document.getElementById('homeDiscovery'),
      mixesRow:         document.getElementById('homeMixesRow'),
      mixesSection:     document.getElementById('homeMixes'),
      recentRow:        document.getElementById('homeRecentRow'),
      recentSection:    document.getElementById('homeRecent'),
      playlistsRow:     document.getElementById('homePlaylistsRow'),
      playlistsSection: document.getElementById('homePlaylists'),
      artistsRow:       document.getElementById('homeArtistsRow'),
      artistsSection:   document.getElementById('homeArtists'),
      similarRow:       document.getElementById('homeSimilarRow'),
      similarSection:   document.getElementById('homeSimilar'),
      similarTitle:     document.getElementById('homeSimilarTitle'),
      pocuArtistsRow:   document.getElementById('homePocuArtistsRow'),
      pocuArtistsSection: document.getElementById('homePocuArtists')
    };

    updateGreeting();
    updateTitle();

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') updateGreeting();
    });

    document.addEventListener('pocu:auth', () => {
      mixesSnapshot = null;
      renderMixes.lastHash = '';
      safe(renderMixes);
    });

    document.addEventListener('pocu:tab-change', (e) => {
      if (e.detail && e.detail.tab === 'home') {
        updateTitle();
        updateGreeting();
      }
    });

    /* --- Hero controls --- */
    if (els.pulsePlay) {
      els.pulsePlay.addEventListener('click', e => {
        e.stopPropagation();
        togglePulse();
      });
    }
    if (els.pulsePrev) {
      els.pulsePrev.addEventListener('click', e => {
        e.stopPropagation();
        if (els.pulsePrev.classList.contains('disabled')) return;
        try { window.PocuPlayer.prev(); } catch (err) { console.warn(err); }
      });
    }
    if (els.pulseNext) {
      els.pulseNext.addEventListener('click', e => {
        e.stopPropagation();
        if (els.pulseNext.classList.contains('disabled')) return;
        try { window.PocuPlayer.next(); } catch (err) { console.warn(err); }
      });
    }
    if (els.pulseRefresh) {
      els.pulseRefresh.addEventListener('click', e => {
        e.stopPropagation();
        try { window.PocuPulse.refresh(); } catch (err) { console.error(err); }
      });
    }
    if (els.pulseEq) {
      els.pulseEq.addEventListener('click', e => {
        e.stopPropagation();
        window.PocuEquilizerUI?.open?.();
      });
    }
    /* --- Volume --- */
    if (els.pulseVolumeSlider) {
      els.pulseVolumeSlider.addEventListener('input', e => {
        window.PocuPlayer.setVolume(parseFloat(e.target.value));
      });
    }
    if (els.pulseVolumeBtn) {
      els.pulseVolumeBtn.addEventListener('click', e => {
        e.stopPropagation();
        window.PocuPlayer.toggleMute();
      });
    }
    if (els.pulseVolumeWrap) {
      els.pulseVolumeWrap.addEventListener('wheel', handleVolumeWheel, { passive: false });
    }

    /* --- Menu (открывает контекстное меню трека с доп. пунктом Эквалайзер) --- */
    if (els.pulseMenuBtn) {
      els.pulseMenuBtn.addEventListener('click', e => {
        e.stopPropagation();
        const track = window.PocuPlayer.current;
        if (!track) return;
        const rect = els.pulseMenuBtn.getBoundingClientRect();
        window.PocuContextMenu?.openAt?.(track, rect.left, rect.bottom, {
          extraItems: [{
            label: 'Эквалайзер',
            icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>',
            onClick: () => window.PocuEquilizerUI?.open?.(),
            after: 'play-end'
          }]
        });
      });
    }
    if (els.pulseProgressWrap) {
      els.pulseProgressWrap.addEventListener('click', e => {
        e.stopPropagation();
        const rect = els.pulseProgressWrap.getBoundingClientRect();
        const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const state = window.PocuPlayer.getState();
        if (state.duration > 0) {
          window.PocuPlayer.seek(pct * state.duration);
        }
      });
    }

    /* --- Aurora scatter on hover --- */
    if (els.pulseAurora) {
      const scatterTargets = [els.pulseArtCard, document.querySelector('.pulse-actions')].filter(Boolean);
      const onEnter = () => els.pulseAurora.classList.add('scatter');
      const onLeave = () => els.pulseAurora.classList.remove('scatter');
      scatterTargets.forEach(el => {
        el.addEventListener('mouseenter', onEnter);
        el.addEventListener('mouseleave', onLeave);
      });
    }

    /* --- Like --- */
    if (els.pulseLike) {
      els.pulseLike.addEventListener('click', e => {
        e.stopPropagation();
        if (els.pulseLike.classList.contains('disabled')) return;
        const track = window.PocuPlayer.current;
        if (!track) return;
        const nowFav = window.PocuStore.favorites.toggle(track.id);
        window.PocuSupabase?.syncFavorite?.(track.id, nowFav);
        els.pulseLike.classList.toggle('active', nowFav);
        if (nowFav) {
          els.pulseLike.classList.add('just-activated');
          setTimeout(() => els.pulseLike.classList.remove('just-activated'), 450);
        }
        els.pulseDislike?.classList.toggle('active', window.PocuStore.disliked.has(track.id));
      });
    }

    /* --- Dislike (с авто-скипом) --- */
    if (els.pulseDislike) {
      els.pulseDislike.addEventListener('click', e => {
        e.stopPropagation();
        if (els.pulseDislike.classList.contains('disabled')) return;
        const track = window.PocuPlayer.current;
        if (!track) return;
        const nowDisliked = window.PocuStore.disliked.toggle(track.id);
        window.PocuSupabase?.syncDislike?.(track.id, nowDisliked);
        els.pulseDislike.classList.toggle('active', nowDisliked);
        els.pulseLike?.classList.toggle('active', window.PocuStore.favorites.has(track.id));
        if (nowDisliked) {
          setTimeout(() => window.PocuPlayer.next(), 80);
        }
      });
    }

    /* --- Hero: клик по карточке + observer --- */
    if (els.pulseCard) {
      els.pulseCard.addEventListener('click', e => {
        if (e.target.closest('.pulse-actions')) return;
        if (e.target.closest('.pulse-insight')) return;
        if (e.target.closest('.pulse-btn')) return;
        togglePulse();
      });

      if ('IntersectionObserver' in window) {
        const observer = new IntersectionObserver((entries) => {
          entries.forEach(entry => {
            if (entry.intersectionRatio >= 0.4) {
              document.body.classList.add('pulse-hero-visible');
            } else {
              document.body.classList.remove('pulse-hero-visible');
            }
          });
        }, { threshold: [0.4] });
        observer.observe(els.pulseCard);
      }
    }

    if (els.pulseInsightCard) {
      els.pulseInsightCard.addEventListener('click', e => {
        e.stopPropagation();
        window.PocuPulseInsightsUI?.open?.();
      });
    }

    if (els.pulseArtCard) {
      els.pulseArtCard.addEventListener('click', e => {
        const track = window.PocuPlayer.current;
        if (track && window.PocuPulse?.active) {
          e.stopPropagation();
          window.PocuTrackCard.openTarget(track);
        }
      });
    }

    if (els.pulseTitle) {
      els.pulseTitle.addEventListener('click', e => {
        const track = window.PocuPlayer.current;
        if (track && window.PocuPulse?.active) {
          e.stopPropagation();
          window.PocuTrackCard.openTarget(track);
        }
      });
    }

    if (els.pulseArtist) {
      els.pulseArtist.addEventListener('click', e => {
        const track = window.PocuPlayer.current;
        if (track && window.PocuPulse?.active) {
          e.stopPropagation();
          const parts = window.PocuArtists.splitTrackArtists(track);
          const name = parts[0] || track.artist;
          if (name) window.PocuArtistUI?.openArtist?.(name);
        }
      });
    }

    document.addEventListener('pulse:update', renderPulseState);

    window.PocuPlayer.subscribe(state => {
      const currentId = state.track ? state.track.id : null;
      if (currentId !== lastTrackId) {
        lastTrackId = currentId;
        safe(renderPulseState);
        safe(renderSimilar);
        safe(renderMixes);
      } else {
        safe(renderPulseState);
      }
      safe(syncHomeTilesPlaying);
      safe(() => updateVolumeUI(state));
    });

    window.PocuStore.subscribe(() => {
      safe(renderPicks);
      safe(renderMixes);
      safe(renderPlaylists);
      safe(renderArtists);
      safe(renderRecent);
      safe(renderPocuArtists);
      safe(renderInsightCard);
      safe(syncPulseActions);
    });

    safe(renderAll);
    setTimeout(() => safe(setupSectionArrows), 80);
    safe(renderPulseState);
    safe(renderInsightCard);
    safe(() => updateVolumeUI(window.PocuPlayer.getState()));

    if (els.pulseCard) {
      els.pulseCard.style.setProperty('--aurora-1', 'rgb(124, 92, 255)');
      els.pulseCard.style.setProperty('--aurora-2', 'rgb(255, 64, 158)');
      els.pulseCard.style.setProperty('--aurora-3', 'rgb(56, 132, 255)');
    }

    console.log('[home-ui] init OK');
  }

  /* ---------- Sync helpers ---------- */
  function syncHomeTilesPlaying() {
    const s = window.PocuPlayer.getState();
    const curId = s.track?.id;
    [els.picksRow, els.discoveryRow, els.mixesRow, els.recentRow, els.similarRow].forEach(row => {
      if (!row) return;
      row.querySelectorAll('.home-tile[data-id]').forEach(el => {
        el.classList.toggle('playing', !!(s.playing && el.dataset.id === curId));
      });
    });
    const queueIds = (s.queue || []).map(track => String(track.id));
    els.mixesRow?.querySelectorAll('.home-tile').forEach(tile => {
      const mixIds = tile._mixQueueIds || [];
      const isActiveMix = mixIds.length > 0 && mixIds.length === queueIds.length && mixIds.every((id, i) => id === queueIds[i]);
      tile.classList.toggle('playing', !!(s.playing && isActiveMix && mixIds.includes(String(curId))));
    });
  }

  function syncPulseActions() {
    const st = window.PocuPlayer.getState();
    const track = st.track;
    const pulseActive = window.PocuPulse?.active;
    const hasTrack = !!track && pulseActive;
    const queueLen = window.PocuPulse?.queue?.length || 0;
    const hasQueue = pulseActive && queueLen > 1;

    if (els.pulseLike) {
      els.pulseLike.classList.toggle('disabled', !hasTrack);
      if (hasTrack) {
        els.pulseLike.classList.toggle('active', window.PocuStore.favorites.has(track.id));
      } else {
        els.pulseLike.classList.remove('active');
      }
    }
    if (els.pulseDislike) {
      els.pulseDislike.classList.toggle('disabled', !hasTrack);
      if (hasTrack) {
        els.pulseDislike.classList.toggle('active', window.PocuStore.disliked.has(track.id));
      } else {
        els.pulseDislike.classList.remove('active');
      }
    }
    if (els.pulsePrev) els.pulsePrev.classList.toggle('disabled', !hasQueue);
    if (els.pulseNext) els.pulseNext.classList.toggle('disabled', !hasQueue);
    if (els.pulseMenuBtn) {
      els.pulseMenuBtn.classList.toggle('disabled', !track);
    }
  }

  function togglePulse() {
    try {
      const pulse = window.PocuPulse;
      if (!pulse) { console.error('[home-ui] PocuPulse не загружен'); return; }
      const state = window.PocuPlayer.getState();
      const pulseQueue = pulse.queue;
      const trackInPulse = state.track && pulseQueue.some(t => t.id === state.track.id);
      if (pulse.active && trackInPulse) { window.PocuPlayer.togglePlay(); return; }
      pulse.start(true);
    } catch (e) { console.error('[home-ui] togglePulse failed:', e); }
  }

  /* ---------- Renders ---------- */
  function renderAll() {
    safe(renderPicks);
    safe(renderDiscovery);
    safe(renderMixes);
    safe(renderPlaylists);
    safe(renderArtists);
    safe(renderRecent);
    safe(renderSimilar);
    safe(renderPocuArtists);
  }

  function renderInsightCard() {
    if (!els.pulseInsightCard) return;
    if (!window.PocuPulse?.getInsight) return;
    const lib = window.PocuLibrary.all();
    if (!lib.length) { els.pulseInsightCard.hidden = true; return; }
    const insight = window.PocuPulse.getInsight();
    if (els.pulseInsightIcon) els.pulseInsightIcon.innerHTML = insight.icon || '';
    if (els.pulseInsightText) els.pulseInsightText.textContent = insight.text || 'Pulse изучает ваш вкус';
    els.pulseInsightCard.hidden = false;
  }

  let lastQueueHash = '';

  function renderQueue(state) {
    if (!els.pulseQueue) return;
    if (!window.PocuPulse?.active) {
      els.pulseQueue.innerHTML = '';
      lastQueueHash = '';
      return;
    }
    const upcoming = (state.queue || []).slice(state.queueIndex + 1, state.queueIndex + 4);
    const hash = upcoming.map(t => t.id).join(',');
    if (hash === lastQueueHash) return;
    lastQueueHash = hash;

    if (!upcoming.length) { els.pulseQueue.innerHTML = ''; return; }

    els.pulseQueue.innerHTML = upcoming.map(t => `
      <div class="pulse-queue-item">
        <img src="${t.artwork || ''}" alt="" onerror="this.style.visibility='hidden'">
        <div class="pulse-queue-item-meta">
          <div class="pulse-queue-item-title">${escHtml(t.title)}</div>
          <div class="pulse-queue-item-artist">${escHtml(t.artist)}</div>
        </div>
      </div>
    `).join('');
  }

  function escHtml(s) {
    return String(s).replace(/[&<>"']/g, c =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
    );
  }

  function renderPulseState() {
    if (!els.pulseCard) return;
    const playerState = window.PocuPlayer.getState();
    const pulseActive = window.PocuPulse && window.PocuPulse.active;
    const playing     = playerState.playing && pulseActive;
    const hasTrack    = !!playerState.track;
    const trackInPulse = pulseActive && hasTrack &&
      window.PocuPulse.queue.some(t => t.id === playerState.track.id);

    els.pulsePlay?.classList.toggle('playing', playing);

    /* Прогресс-бар — ВСЕГДА */
    if (hasTrack) {
      if (els.pulseProgressText) els.pulseProgressText.textContent = playerState.track.title;
      if (els.pulseProgressFill) {
        const dur = playerState.duration || 0;
        const time = playerState.time || 0;
        const pct = dur > 0 ? (time / dur) : 0;
        els.pulseProgressFill.style.transform = `scaleX(${pct})`;
      }
    } else {
      if (els.pulseProgressText) els.pulseProgressText.textContent = 'Pocu Pulse';
      if (els.pulseProgressFill) els.pulseProgressFill.style.transform = 'scaleX(0)';
    }

    if (trackInPulse) {
      if (els.pulseArtImg && playerState.track.artwork) {
        els.pulseArtImg.src = playerState.track.artwork;
        els.pulseArtCard?.classList.add('has-track');
      }
      if (playerState.track.artwork) {
        const currentUrl = playerState.track.artwork;
        extractAuroraColors(currentUrl).then(colors => {
          if (window.PocuPlayer.current?.artwork === currentUrl) applyAuroraColors(colors);
        });
      }
      if (els.pulseTitle && els.pulseTitle.textContent !== playerState.track.title) {
        els.pulseTitle.textContent = playerState.track.title;
      }
      if (els.pulseArtist && els.pulseArtist.textContent !== playerState.track.artist) {
        els.pulseArtist.textContent = playerState.track.artist;
      }
      els.pulseBrand.hidden = false;
      els.pulseCard.classList.add('live');
      els.pulseCard.classList.toggle('paused', !playing);
      safe(() => renderQueue(playerState));
    } else {
      els.pulseCard.classList.remove('live', 'paused');
      els.pulseArtCard?.classList.remove('has-track');
      if (els.pulseTitle && els.pulseTitle.textContent !== 'Pocu Pulse') {
        els.pulseTitle.textContent = 'Pocu Pulse';
      }
      if (els.pulseArtist && els.pulseArtist.textContent !== 'Твой личный поток — на основе вкусов') {
        els.pulseArtist.textContent = 'Твой личный поток — на основе вкусов';
      }
      els.pulseBrand.hidden = true;
      if (els.pulseQueue) els.pulseQueue.innerHTML = '';
      lastQueueHash = '';
    }

    safe(renderInsightCard);
    safe(syncPulseActions);
  }

  function buildMixArtwork(mixKey) {
    const user = window.PocuSupabase?.getUser?.();
    let identity = user?.id || '';
    if (!identity) {
      try {
        identity = localStorage.getItem('pocu.mix-art.identity') || '';
        if (!identity) {
          identity = (window.crypto?.randomUUID?.() || ('guest-' + Math.random().toString(36).slice(2)));
          localStorage.setItem('pocu.mix-art.identity', identity);
        }
      } catch { identity = 'guest-local'; }
    }
    const source = identity + ':' + mixKey;
    let seed = 2166136261;
    for (let i = 0; i < source.length; i++) {
      seed ^= source.charCodeAt(i);
      seed = Math.imul(seed, 16777619);
    }
    const random = () => {
      seed += 0x6D2B79F5;
      let t = seed;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const hue = Math.floor(random() * 360);
    const colors = [
      `hsl(${hue} 88% 66%)`,
      `hsl(${(hue + 42 + Math.floor(random() * 34)) % 360} 92% 62%)`,
      `hsl(${(hue + 185 + Math.floor(random() * 35)) % 360} 82% 58%)`
    ];
    const paths = Array.from({ length: 7 }, (_, i) => {
      const y = Math.floor(90 + random() * 460);
      const c1 = Math.floor(random() * 640);
      const c2 = Math.floor(random() * 640);
      const width = (2 + random() * 8).toFixed(1);
      return `<path d="M-40 ${y} C${c1} ${Math.floor(random() * 640)}, ${c2} ${Math.floor(random() * 640)}, 680 ${Math.floor(random() * 640)}" fill="none" stroke="${colors[i % 3]}" stroke-width="${width}" opacity="${(0.16 + random() * 0.3).toFixed(2)}" stroke-linecap="round"/>`;
    }).join('');
    const particles = Array.from({ length: 54 }, () => {
      const x = Math.floor(random() * 640), y = Math.floor(random() * 640);
      const radius = (0.8 + random() * 3.2).toFixed(1);
      return `<circle cx="${x}" cy="${y}" r="${radius}" fill="${colors[Math.floor(random() * 3)]}" opacity="${(0.2 + random() * 0.55).toFixed(2)}"/>`;
    }).join('');
    const rings = Array.from({ length: 5 }, (_, i) => {
      const cx = Math.floor(140 + random() * 360), cy = Math.floor(140 + random() * 360);
      const radius = Math.floor(55 + random() * 210);
      return `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="${colors[i % 3]}" stroke-width="${(1 + random() * 3).toFixed(1)}" opacity=".18"/>`;
    }).join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#11101d"/><stop offset=".52" stop-color="#19152b"/><stop offset="1" stop-color="#090d18"/></linearGradient><radialGradient id="glow"><stop stop-color="${colors[0]}" stop-opacity=".55"/><stop offset="1" stop-color="${colors[0]}" stop-opacity="0"/></radialGradient><filter id="blur"><feGaussianBlur stdDeviation="42"/></filter></defs><rect width="640" height="640" fill="url(#bg)"/><circle cx="170" cy="210" r="220" fill="url(#glow)" filter="url(#blur)"/><circle cx="490" cy="440" r="210" fill="${colors[2]}" opacity=".13" filter="url(#blur)"/><g>${rings}</g><g>${paths}</g><g>${particles}</g><path d="M-30 470 C120 330 210 590 360 420 S560 280 690 360" fill="none" stroke="${colors[1]}" stroke-width="24" opacity=".12" stroke-linecap="round"/><rect x="18" y="18" width="604" height="604" rx="34" fill="none" stroke="#ffffff" stroke-opacity=".08" stroke-width="2"/></svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function renderMixes() {
    if (!els.mixesSection || !els.mixesRow) return;
    const library = window.PocuLibrary.all();
    if (!library.length) { els.mixesSection.hidden = true; return; }
    if (!mixesSnapshot) {
      const current = window.PocuPlayer.current;
      const stats = window.PocuStore.skipStats.all();
      const byRepeat = library
        .map(track => ({ track, plays: Number(stats[track.id]?.plays || 0), last: Number(stats[track.id]?.lastPlay || 0) }))
        .filter(item => item.plays > 0)
        .sort((a,b) => b.plays - a.plays || b.last - a.last)
        .slice(0,20).map(item => item.track);
      const recommendationPool = window.PocuRecommendations?.recommendations?.(100) || [];
      const usedTrackIds = new Set();
      const uniqueTracks = tracks => tracks.filter(track => {
        if (!track || track.id == null) return false;
        const id = String(track.id);
        if (usedTrackIds.has(id)) return false;
        usedTrackIds.add(id);
        return true;
      });
      const baseMixes = [
        { key: 'for-you', title: 'Собрано для тебя', subtitle: 'Треки по твоему вкусу', tracks: recommendationPool.slice(0,20) },
        { key: 'discover', title: 'Музыкальные открытия', subtitle: 'Новые для тебя композиции', tracks: window.PocuRecommendations?.discovery?.(20) || [] },
        { key: 'on-repeat', title: 'На повторе', subtitle: 'То, что ты слушаешь чаще', tracks: byRepeat },
        { key: 'similar', title: 'Похожие по звучанию', subtitle: current ? `Рядом с «${current.title}»` : 'Похожее на текущий вкус', tracks: current ? (window.PocuRecommendations?.similar?.(current,20) || []) : [] }
      ];
      const numberedMixes = Array.from({ length: 4 }, (_, index) => ({
        key: 'mix-' + (index + 1),
        title: 'Твой микс ' + String(index + 1).padStart(2, '0'),
        subtitle: 'Персональная подборка на основе твоего вкуса',
        tracks: recommendationPool.slice((index + 1) * 20, (index + 2) * 20)
      }));
      mixesSnapshot = [...baseMixes, ...numberedMixes]
        .map(mix => ({ ...mix, tracks: uniqueTracks(mix.tracks) }))
        .filter(mix => mix.tracks.length);
    }
    const mixes = mixesSnapshot;
    if (!mixes.length) { els.mixesSection.hidden = true; return; }
    const hash = mixes.map(m => m.key + ':' + m.tracks.map(t => t.id).join(',')).join('|');
    if (hash === renderMixes.lastHash) return;
    renderMixes.lastHash = hash;
    els.mixesSection.hidden = false;
    els.mixesRow.replaceChildren();
    mixes.forEach(mix => {
      const tile = document.createElement('div');
      tile.className = 'home-tile';
      tile._mixQueueIds = mix.tracks.map(track => String(track.id));
      const artWrap = document.createElement('div');
      artWrap.className = 'home-tile-art-wrap';
      artWrap.setAttribute('role', 'button');
      artWrap.setAttribute('tabindex', '0');
      artWrap.setAttribute('aria-label', 'Воспроизвести подборку ' + mix.title);
      const art = document.createElement('div');
      art.className = 'home-tile-art';
      const cover = buildMixArtwork(mix.key);
      art.style.backgroundImage = 'url("' + cover + '")';
      const overlay = document.createElement('div');
      overlay.className = 'home-tile-play-overlay';
      overlay.innerHTML = '<svg class="icon-play" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg><svg class="icon-pause" viewBox="0 0 24 24" fill="currentColor"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>';
      artWrap.append(art, overlay);
      const info = document.createElement('div');
      info.className = 'home-tile-info';
      const text = document.createElement('div');
      text.className = 'home-tile-text';
      const title = document.createElement('div');
      title.className = 'home-tile-name';
      title.textContent = mix.title;
      const sub = document.createElement('div');
      sub.className = 'home-tile-artist';
      sub.textContent = mix.tracks.length + ' треков';
      text.append(title, sub);
      info.appendChild(text);
      tile.append(artWrap, info);
      const playMix = () => window.PocuPlayer.playQueue(mix.tracks, 0);
      const openMix = () => window.PocuPlaylistsUI?.openSmartMix?.({ key: mix.key, title: mix.title, subtitle: mix.subtitle, tracks: mix.tracks, coverUrl: cover });
      artWrap.addEventListener('click', playMix);
      artWrap.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); playMix(); } });
      title.setAttribute('role', 'button');
      title.setAttribute('tabindex', '0');
      title.addEventListener('click', openMix);
      title.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openMix(); } });
      els.mixesRow.appendChild(tile);
    });
    syncHomeTilesPlaying();
  }
  renderMixes.lastHash = '';

  function renderPicks() {
    if (!els.picksSection) return;
    const all = window.PocuLibrary.all();
    if (!all.length) {
      els.picksSection.hidden = false;
      els.picksRow.innerHTML = PocuState.html({
        iconName: 'music',
        title: 'Библиотека пуста',
        sub: 'Добавь треки — здесь появятся рекомендации',
        compact: true
      });
      lastPicksHash = '';
      return;
    }

    let picks = [];
    try {
      picks = window.PocuRecommendations?.recommendations?.(20) || [];
    } catch (e) {
      console.warn('[home-ui] recommendations failed:', e);
    }
    if (!picks.length) {
      els.picksSection.hidden = true;
      lastPicksHash = '';
      return;
    }
    picks = picks.slice(0, 20);

    const hash = picks.map(t => t.id).join(',');
    if (hash === lastPicksHash) return;
    lastPicksHash = hash;

    els.picksSection.hidden = false;
    els.picksRow.replaceChildren();
    picks.forEach(track => {
      els.picksRow.appendChild(createTile(track, () => {
        window.PocuPlayer.playQueue(picks, picks.indexOf(track));
      }));
    });
  }

  function renderDiscovery() {
    if (!els.discoverySection) return;
    let tracks = [];
    try {
      tracks = window.PocuRecommendations?.discovery?.(20) || [];
    } catch (e) {
      console.warn('[home-ui] discovery failed:', e);
    }
    if (!tracks.length) {
      els.discoverySection.hidden = true;
      lastDiscoveryHash = '';
      return;
    }

    const hash = tracks.map(t => t.id).join(',');
    if (hash === lastDiscoveryHash) return;
    lastDiscoveryHash = hash;
    els.discoverySection.hidden = false;
    els.discoveryRow.replaceChildren();
    tracks.forEach(track => {
      els.discoveryRow.appendChild(createTile(track, () => {
        window.PocuPlayer.playQueue(tracks, tracks.indexOf(track));
      }));
    });
  }

  function renderRecent() {
    if (!els.recentSection) return;
    const recents = window.PocuStore.recent.all();
    if (!recents.length) { els.recentSection.hidden = true; lastRecentHash = ''; return; }

    const all = window.PocuLibrary.all();
    const map = new Map(all.map(t => [t.id, t]));
    const seen = new Set();
    const ordered = [];
    for (const r of recents) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      const t = map.get(r.id);
      if (t) ordered.push(t);
      if (ordered.length >= 20) break;
    }
    if (!ordered.length) { els.recentSection.hidden = true; lastRecentHash = ''; return; }

    const hash = ordered.map(t => t.id).join(',');
    if (hash === lastRecentHash) return;
    lastRecentHash = hash;

    els.recentSection.hidden = false;
    els.recentRow.replaceChildren();
    ordered.forEach(track => {
      els.recentRow.appendChild(createTile(track, () => {
        window.PocuPlayer.playQueue(ordered, ordered.indexOf(track));
      }));
    });
  }

  let collaborativePlaylistsCache = [];
  let collaborativePlaylistsFetchedAt = 0;
  let collaborativePlaylistsRequest = 0;

  async function renderPlaylists() {
    if (!els.playlistsSection || !els.playlistsRow) return;
    const requestId = ++collaborativePlaylistsRequest;
    const own = window.PocuStore.playlists.all();
    let shared = collaborativePlaylistsCache;
    if (window.PocuSupabase?.getUser?.() && Date.now() - collaborativePlaylistsFetchedAt > 30000) {
      try {
        shared = await window.PocuSupabase.fetchCollaborativePlaylists?.() || [];
        collaborativePlaylistsCache = shared;
        collaborativePlaylistsFetchedAt = Date.now();
      } catch (e) { console.warn('[home-ui] shared playlists:', e); }
    }
    if (requestId !== collaborativePlaylistsRequest) return;
    const ownIds = new Set(own.map(p => p.id));
    const playlists = [...own.map(p => ({ ...p, shared: false })), ...shared.filter(p => !ownIds.has(p.id)).map(p => ({ ...p, shared: true }))];
    if (!playlists.length) { els.playlistsSection.hidden = true; lastPlaylistsHash = ''; return; }
    const hash = playlists.map(p => p.id + ':' + p.trackIds.length + ':' + (p.shared ? 1 : 0)).join('|');
    if (hash === lastPlaylistsHash) return;
    lastPlaylistsHash = hash;
    els.playlistsSection.hidden = false;
    els.playlistsRow.replaceChildren();
    playlists.forEach(pl => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'home-tile';
      const artWrap = document.createElement('div');
      artWrap.className = 'home-tile-art-wrap';
      const art = document.createElement('div');
      art.className = 'home-tile-art';
      const first = pl.trackIds[0] ? window.PocuLibrary.get(pl.trackIds[0]) : null;
      if (first && first.artwork) art.style.backgroundImage = 'url("' + first.artwork + '")';
      artWrap.appendChild(art);
      const info = document.createElement('div');
      info.className = 'home-tile-info';
      const name = document.createElement('div');
      name.className = 'home-tile-name';
      name.textContent = pl.name;
      const count = document.createElement('div');
      count.className = 'home-tile-artist';
      count.textContent = pl.shared ? 'Совместный · ' + pl.trackIds.length + ' треков' : pl.trackIds.length + ' треков';
      info.append(name, count);
      el.append(artWrap, info);
      el.addEventListener('click', () => window.PocuPlaylistsUI?.openPlaylistScreen?.(pl.id));
      els.playlistsRow.appendChild(el);
    });
  }

  function renderArtists() {
    if (!els.artistsSection) return;
    const ids = window.PocuStore.favoriteArtists.all();
    if (!ids.length) { els.artistsSection.hidden = true; lastArtistsHash = ''; return; }

    const lib = window.PocuLibrary.all();
    const hash = ids.join(',');
    if (hash === lastArtistsHash) return;
    lastArtistsHash = hash;

    els.artistsSection.hidden = false;
    els.artistsRow.replaceChildren();

    ids.forEach(id => {
      const pocu = window.PocuArtists?.get?.(id);
      let name, photo;
      if (pocu) {
        name = pocu.name; photo = pocu.photo;
      } else {
        name = id;
        const lower = id.toLowerCase();
        const tracks = lib.filter(t => window.PocuArtists.splitArtists(t.artist).includes(lower));
        photo = tracks.find(t => t.artwork)?.artwork || '';
      }
      els.artistsRow.appendChild(createArtistTile(id, name, photo));
    });
  }

  function createArtistTile(id, name, photo) {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'home-tile';

    const artWrap = document.createElement('div');
    artWrap.className = 'home-tile-art-wrap home-tile-art-wrap--round';

    const art = document.createElement('div');
    art.className = 'home-tile-art home-tile-art--round';
    if (photo) {
      art.style.backgroundImage = `url("${photo}")`;
    } else {
      art.classList.add('home-tile-art--placeholder');
      art.textContent = name.slice(0, 1).toUpperCase();
    }
    artWrap.appendChild(art);

    const info = document.createElement('div');
    info.className = 'home-tile-info';
    const text = document.createElement('div');
    text.className = 'home-tile-text';

    const nameEl = document.createElement('div');
    nameEl.className = 'home-tile-name';
    nameEl.textContent = name;

    text.appendChild(nameEl);
    info.appendChild(text);
    tile.append(artWrap, info);

    tile.addEventListener('click', () => window.PocuArtistUI?.openArtist?.(id));
    return tile;
  }

  function renderSimilar() {
    if (!els.similarSection) return;
    const last = window.PocuPlayer.current;
    if (!last) { els.similarSection.hidden = true; lastSimilarHash = ''; return; }

    const similar = window.PocuRecommendations?.similar?.(last, 20) || [];
    if (!similar.length) { els.similarSection.hidden = true; lastSimilarHash = ''; return; }

    const hash = `${last.id}::${similar.map(t => t.id).join(',')}`;
    if (hash === lastSimilarHash) return;
    lastSimilarHash = hash;

    els.similarSection.hidden = false;
    if (els.similarTitle) els.similarTitle.textContent = `Похожее на «${last.title}»`;
    els.similarRow.replaceChildren();
    similar.forEach(track => {
      els.similarRow.appendChild(createTile(track, () => {
        window.PocuPlayer.playQueue(similar, similar.indexOf(track));
      }));
    });
  }

  function renderPocuArtists() {
    if (!els.pocuArtistsSection) return;
    const lib = window.PocuLibrary.all();
    if (!lib.length) {
      els.pocuArtistsSection.hidden = true;
      lastPocuArtistsHash = '';
      return;
    }

    const allArtists = window.PocuArtists?.all?.() || [];
    if (!allArtists.length) {
      els.pocuArtistsSection.hidden = true;
      lastPocuArtistsHash = '';
      return;
    }

    // Отбираем артистов, у которых есть хотя бы один трек в библиотеке
    const ids = allArtists
      .filter(a => window.PocuArtists.tracksFor(a.id).length > 0)
      .map(a => a.id);

    if (!ids.length) {
      els.pocuArtistsSection.hidden = true;
      lastPocuArtistsHash = '';
      return;
    }

    const hash = ids.join(',');
    if (hash === lastPocuArtistsHash) return;
    lastPocuArtistsHash = hash;

    els.pocuArtistsSection.hidden = false;
    els.pocuArtistsRow.replaceChildren();

    ids.forEach(id => {
      const pocu = window.PocuArtists.get(id);
      const name = pocu?.name || id;
      const photo = pocu?.photo || '';
      els.pocuArtistsRow.appendChild(createArtistTile(id, name, photo));
    });
  }

  function createTile(track, onClick) {
    const el = document.createElement('div');
    el.className = 'home-tile';
    el.setAttribute('role', 'button');
    el.setAttribute('tabindex', '0');
    el.dataset.id = track.id;
    el.addEventListener('keydown', e => { if (e.key === 'Enter') onClick(); });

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
    window.PocuArtists.renderInline(artist, track);

    text.append(name, artist);

    const menuBtn = document.createElement('button');
    menuBtn.type = 'button';
    menuBtn.className = 'tile-menu';
    menuBtn.setAttribute('aria-label', 'Действия');
    menuBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>`;
    menuBtn.addEventListener('click', e => {
      e.stopPropagation();
      const r = menuBtn.getBoundingClientRect();
      window.PocuContextMenu?.openAt?.(track, r.right, r.top);
    });

    info.append(text, menuBtn);

    name.addEventListener('click', e => {
      e.stopPropagation();
      window.PocuTrackCard.openTarget(track);
    });

    el.append(artWrap, info);
    el.addEventListener('click', (e) => {
      if (window.PocuContextMenu?.isSuppressingClick?.()) {
        e.stopPropagation();
        e.preventDefault();
        return;
      }
      onClick();
    });
    return el;
  }

  /* ---------- Section arrows ---------- */
  function setupSectionArrows() {
    const sectionIds = [
      'homePicks', 'homeRecent', 'homePlaylists', 'homeMixes', 'homeDiscovery',
      'homeArtists', 'homeSimilar', 'homePocuArtists'
    ];

    sectionIds.forEach(id => {
      const section = document.getElementById(id);
      if (!section) return;
      const row = section.querySelector('.home-row');
      const head = section.querySelector('.section-head');
      if (!row || !head) return;
      if (head.querySelector('.section-arrows')) return;

      const arrows = document.createElement('div');
      arrows.className = 'section-arrows';
      arrows.innerHTML = `
        <button class="section-arrow section-arrow-prev" type="button" aria-label="Назад">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>
        </button>
        <button class="section-arrow section-arrow-next" type="button" aria-label="Вперёд">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>
        </button>
      `;
      head.appendChild(arrows);

      const prev = arrows.querySelector('.section-arrow-prev');
      const next = arrows.querySelector('.section-arrow-next');

      prev.addEventListener('click', () => scrollRowBy(row, -1));
      next.addEventListener('click', () => scrollRowBy(row, +1));
      row.addEventListener('scroll', () => updateArrowState(row, prev, next), { passive: true });

      const observer = new MutationObserver(() => updateArrowState(row, prev, next));
      observer.observe(row, { childList: true });

      updateArrowState(row, prev, next);
    });
  }

  function scrollRowBy(row, dir) {
    const card = row.querySelector('.home-tile');
    if (!card) return;
    const cardWidth = card.offsetWidth + 18;
    const visibleCards = Math.max(1, Math.floor(row.clientWidth / cardWidth));
    const step = Math.max(1, visibleCards - 1);
    row.scrollBy({ left: dir * step * cardWidth, behavior: 'smooth' });
  }

  function updateArrowState(row, prev, next) {
    const maxScroll = row.scrollWidth - row.clientWidth;
    const container = prev.parentElement;
    if (maxScroll <= 4) {
      container.style.display = 'none';
      return;
    }
    container.style.display = '';
    prev.disabled = row.scrollLeft <= 4;
    next.disabled = row.scrollLeft >= maxScroll - 4;
  }

  function handleVolumeWheel(e) {
    e.preventDefault();
    const dir = e.deltaY < 0 ? 1 : -1;
    const cur = window.PocuPlayer.getState().volume;
    const next = Math.max(0, Math.min(1, cur + dir * 0.05));
    window.PocuPlayer.setVolume(next);
  }

  function updateVolumeUI(state) {
    if (els.pulseVolumeSlider && document.activeElement !== els.pulseVolumeSlider) {
      els.pulseVolumeSlider.value = state.volume;
    }
    if (els.pulseVolumeBtn) {
      els.pulseVolumeBtn.classList.toggle('is-muted', state.muted || state.volume === 0);
    }
  }

  function refreshMixes() { safe(renderMixes); }

  return { init, refreshMixes };
})();