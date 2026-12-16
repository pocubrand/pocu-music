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
  function fallbackAuroraColors(seed) {
    let hash = 2166136261;
    for (const char of String(seed || 'pocu')) {
      hash ^= char.charCodeAt(0);
      hash = Math.imul(hash, 16777619);
    }
    const baseHue = (hash >>> 0) % 360;
    const hslToRgb = (h, s, l) => {
      h = ((h % 360) + 360) % 360 / 360;
      s /= 100; l /= 100;
      const hue = (p, q, t) => {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1 / 6) return p + (q - p) * 6 * t;
        if (t < 1 / 2) return q;
        if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
        return p;
      };
      if (!s) return [l, l, l].map(v => Math.round(v * 255));
      const q = l < .5 ? l * (1 + s) : l + s - l * s;
      const a = 2 * l - q;
      return [hue(a, q, h + 1 / 3), hue(a, q, h), hue(a, q, h - 1 / 3)]
        .map(v => Math.round(v * 255));
    };
    return [baseHue, baseHue + 34, baseHue - 34].map(h => hslToRgb(h, 78, 58));
  }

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
          console.warn('[aurora] extract failed; using track palette:', err);
          const fallback = fallbackAuroraColors(imageUrl);
          colorCache.set(imageUrl, fallback);
          resolve(fallback);
        }
      };
      img.onerror = () => {
        const fallback = fallbackAuroraColors(imageUrl);
        colorCache.set(imageUrl, fallback);
        resolve(fallback);
      };
      img.src = imageUrl;
    });
    colorPromises.set(imageUrl, promise);
    return promise;
  }

  let auroraVisualFrame = 0;
  let auroraVisualLastTick = 0;
  let auroraVisualLastFrame = 0;
  let auroraBlobMotion = [];
  const auroraVisualState = { hit: 0 };

  function updateAuroraBlobMotion(now, dt, desktop) {
    if (!els.pulseAurora) return;
    if (!auroraBlobMotion.length) {
      auroraBlobMotion = Array.from(els.pulseAurora.querySelectorAll(".aurora-blob")).map((element, index) => ({
        element, index, x: 0, y: 0, velocityX: 0, velocityY: 0,
        targetX: (Math.random() - .5) * (desktop ? 150 : 104),
        targetY: (Math.random() - .5) * (desktop ? 120 : 82),
        nextChange: now + 1400 + Math.random() * 900
      }));
    }
    const sx = desktop ? 150 : 104;
    const sy = desktop ? 120 : 82;
    const seconds = Math.min(.05, Math.max(.012, dt / 1000));
    for (const blob of auroraBlobMotion) {
      if (now >= blob.nextChange) {
        blob.targetX = (Math.random() - .5) * sx;
        blob.targetY = (Math.random() - .5) * sy;
        blob.nextChange = now + 2800 + Math.random() * 2400;
      }

      // Critically damped motion: direction changes ease in without snapping or overshooting.
      const omega = 1.25 + blob.index * .10;
      const accelerationX = omega * omega * (blob.targetX - blob.x) - 2 * omega * blob.velocityX;
      const accelerationY = omega * omega * (blob.targetY - blob.y) - 2 * omega * blob.velocityY;
      blob.velocityX += accelerationX * seconds;
      blob.velocityY += accelerationY * seconds;
      blob.x += blob.velocityX * seconds;
      blob.y += blob.velocityY * seconds;
      blob.element.style.translate = blob.x.toFixed(1) + "px " + blob.y.toFixed(1) + "px";
    }
  }

  function updateAuroraVisualizer(now = 0) {
    auroraVisualFrame=requestAnimationFrame(updateAuroraVisualizer);
    if(!els.pulseAurora||document.hidden||now-auroraVisualLastTick<24)return;
    auroraVisualLastTick=now;
    const visible=!!document.querySelector('.screen[data-screen="home"].active');
    const playing=visible&&!!window.PocuPlayer?.getState?.().playing;
    const target=playing?(window.PocuPlayer.getVisualData?.()||{kick:0}):{kick:0};
    const desktop=!!window.matchMedia?.("(min-width: 900px)").matches;
    const dt=Math.min(48,Math.max(12,now-(auroraVisualLastFrame||now)));auroraVisualLastFrame=now;
    const kick=playing?Math.max(0,Math.min(1,Number(target.kick)||0)):0;
    const wanted=kick*.54, attack=wanted>auroraVisualState.hit;
    auroraVisualState.hit+=(wanted-auroraVisualState.hit)*(attack?.82:1-Math.exp(-dt/88));
    els.pulseAurora.style.setProperty("--pulse-bass","0");
    els.pulseAurora.style.setProperty("--pulse-mid","0");
    els.pulseAurora.style.setProperty("--pulse-treble","0");
    els.pulseAurora.style.setProperty("--pulse-hit",auroraVisualState.hit.toFixed(3));
    els.pulseAurora.style.setProperty("--pulse-reactivity",auroraVisualState.hit.toFixed(3));
    updateAuroraBlobMotion(now,dt,desktop);
  }
  function startAuroraVisualizer() {
    if (auroraVisualFrame) cancelAnimationFrame(auroraVisualFrame);
    auroraVisualFrame = requestAnimationFrame(updateAuroraVisualizer);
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
      pulseSourcePill:  document.getElementById('pulseSourcePill'),
      pulseSourceLabel: document.getElementById('pulseSourceLabel'),
      pulseSourceReset: document.getElementById('pulseSourceReset'),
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
            label: 'Обновить Pulse',
            icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>',
            onClick: () => window.PocuPulse?.refresh?.(),
            after: 'pulse'
          }, {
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
        if (track) {
          e.stopPropagation();
          window.PocuTrackCard.openTarget(track);
        }
      });
    }

    if (els.pulseTitle) {
      els.pulseTitle.addEventListener('click', e => {
        const track = window.PocuPlayer.current;
        if (track) {
          e.stopPropagation();
          window.PocuTrackCard.openTarget(track);
        }
      });
    }

    if (els.pulseArtist) {
      els.pulseArtist.addEventListener('click', e => {
        const track = window.PocuPlayer.current;
        if (track) {
          e.stopPropagation();
          const parts = window.PocuArtists.splitTrackArtists(track);
          const name = parts[0] || track.artist;
          if (name) window.PocuArtistUI?.openArtist?.(name);
        }
      });
    }

    els.pulseSourcePill?.setAttribute('role', 'button');
    els.pulseSourcePill?.setAttribute('tabindex', '0');
    els.pulseSourcePill?.setAttribute('aria-label', 'Вернуться к обычному Pocu Pulse');
    const returnToPulse = () => window.PocuPulse?.start?.(true);
    els.pulseSourcePill?.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      returnToPulse();
    });
    els.pulseSourcePill?.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        returnToPulse();
      }
    });
    els.pulseSourceReset?.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      returnToPulse();
    });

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

    startAuroraVisualizer();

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
      const isActiveMix = s.source?.type === 'mix' && s.source?.title === tile.dataset.mixTitle;
      tile.classList.toggle('playing', !!(s.playing && isActiveMix && mixIds.includes(String(curId))));
    });
  }

  function syncPulseActions() {
    const st = window.PocuPlayer.getState();
    const track = st.track;
    const hasTrack = !!track;
    const hasQueue = hasTrack && (st.queue || []).length > 1;
    const canNext = hasTrack && (hasQueue || st.source?.type !== 'pulse');

    if (els.pulseLike) {
      els.pulseLike.classList.toggle('disabled', !hasTrack);
      els.pulseLike.classList.toggle('active', !!(hasTrack && window.PocuStore.favorites.has(track.id)));
    }
    if (els.pulseDislike) {
      els.pulseDislike.classList.toggle('disabled', !hasTrack);
      els.pulseDislike.classList.toggle('active', !!(hasTrack && window.PocuStore.disliked.has(track.id)));
    }
    if (els.pulsePrev) els.pulsePrev.classList.toggle('disabled', !hasQueue);
    if (els.pulseNext) els.pulseNext.classList.toggle('disabled', !canNext);
    if (els.pulseMenuBtn) els.pulseMenuBtn.classList.toggle('disabled', !track);
  }

  function togglePulse() {
    try {
      const pulse = window.PocuPulse;
      if (!pulse) { console.error('[home-ui] PocuPulse не загружен'); return; }
      const state = window.PocuPlayer.getState();
      if (state.track) { window.PocuPlayer.togglePlay(); return; }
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
    if (!state.track) {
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
    const playing = !!playerState.playing;
    const track = playerState.track;
    const hasTrack = !!track;
    const source = playerState.source;
    const isPulseSource = !source || source.type === 'pulse';
    const sourceLabel = source?.title || 'Pocu Pulse';

    els.pulsePlay?.classList.toggle('playing', playing);
    if (els.pulseSourceLabel && els.pulseSourceLabel.textContent !== sourceLabel) {
      els.pulseSourceLabel.textContent = sourceLabel;
    }
    if (els.pulseSourceReset) els.pulseSourceReset.hidden = isPulseSource;
    els.pulseSourcePill?.classList.toggle('is-external', !isPulseSource);

    if (hasTrack) {
      if (els.pulseProgressText) els.pulseProgressText.textContent = track.title;
      if (els.pulseProgressFill) {
        const dur = playerState.duration || 0;
        const time = playerState.time || 0;
        els.pulseProgressFill.style.transform = `scaleX(${dur > 0 ? time / dur : 0})`;
      }
      if (els.pulseArtImg && track.artwork) {
        if (els.pulseArtImg.src !== track.artwork) els.pulseArtImg.src = track.artwork;
        els.pulseArtCard?.classList.add('has-track');
        const currentUrl = track.artwork;
        extractAuroraColors(currentUrl).then(colors => {
          if (window.PocuPlayer.current?.artwork === currentUrl) applyAuroraColors(colors);
        });
      } else {
        els.pulseArtCard?.classList.remove('has-track');
      }
      if (els.pulseTitle && els.pulseTitle.textContent !== track.title) els.pulseTitle.textContent = track.title;
      if (els.pulseArtist && els.pulseArtist.textContent !== track.artist) els.pulseArtist.textContent = track.artist;
      els.pulseCard.classList.add('live');
      els.pulseCard.classList.toggle('paused', !playing);
      safe(() => renderQueue(playerState));
    } else {
      if (els.pulseProgressText) els.pulseProgressText.textContent = 'Pocu Pulse';
      if (els.pulseProgressFill) els.pulseProgressFill.style.transform = 'scaleX(0)';
      els.pulseCard.classList.remove('live', 'paused');
      els.pulseArtCard?.classList.remove('has-track');
      if (els.pulseTitle) els.pulseTitle.textContent = 'Pocu Pulse';
      if (els.pulseArtist) els.pulseArtist.textContent = 'Твой личный поток — на основе вкусов';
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
          identity = window.crypto?.randomUUID?.() || ('guest-' + Math.random().toString(36).slice(2));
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

    // Keep the glass palette in Pocu's cool blue-violet range, with a restrained pink accent.
    const hue = 205 + Math.floor(random() * 48);
    const hue2 = (hue + 28 + Math.floor(random() * 38)) % 360;
    const hue3 = (hue + 92 + Math.floor(random() * 48)) % 360;
    const colors = [
      `hsl(${hue} 82% 61%)`,
      `hsl(${hue2} 86% 59%)`,
      `hsl(${hue3} 78% 55%)`
    ];
    // One coherent Pocu visual language: every personal mix gets its own liquid-glass sculpture.
    const variant = 4;
    const rotate = Math.floor(random() * 50) - 25;
    const shiftX = Math.floor(random() * 90) - 45;
    const shiftY = Math.floor(random() * 80) - 40;
    const scale = (0.88 + random() * 0.22).toFixed(2);

    let sculpture = '';
    if (variant === 4) {
      const blobX = Math.floor(random() * 36) - 18;
      const blobY = Math.floor(random() * 34) - 17;
      const bubbleX = 105 + Math.floor(random() * 430);
      const bubbleY = 110 + Math.floor(random() * 420);
      const bubbleR = 20 + Math.floor(random() * 30);
      const tilt = Math.floor(random() * 36) - 18;
      sculpture = `
        <g transform="translate(${shiftX + blobX} ${shiftY + blobY}) rotate(${rotate + tilt} 320 320) scale(${scale})">
          <ellipse cx="320" cy="418" rx="218" ry="92" fill="url(#shadow)" filter="url(#soft)"/>
          <path d="M104 326C116 265 166 232 218 222C260 214 277 178 324 170C375 161 405 198 447 207C501 219 542 261 535 318C529 369 482 396 433 402C389 407 365 449 315 458C263 467 229 432 187 421C132 407 92 382 104 326Z" fill="url(#formA)" filter="url(#depth)"/>
          <path d="M124 313C143 266 185 249 228 242C278 233 286 195 326 190C371 184 401 221 445 229C490 237 519 270 513 313C506 355 463 374 421 377C373 380 354 424 311 430C269 436 238 404 197 395C151 385 111 359 124 313Z" fill="url(#formB)" opacity=".88"/>
          <path d="M133 306C160 267 198 263 235 255C281 245 294 207 329 205C368 202 397 237 440 244C473 250 497 273 495 302" fill="none" stroke="#fff" stroke-opacity=".78" stroke-width="5" stroke-linecap="round" filter="url(#soft)"/>
          <path d="M133 306C160 267 198 263 235 255C281 245 294 207 329 205C368 202 397 237 440 244C473 250 497 273 495 302" fill="none" stroke="#fff" stroke-opacity=".62" stroke-width="2.2" stroke-linecap="round"/>
          <path d="M154 365C218 420 268 415 311 395C355 375 382 342 427 344C462 345 485 330 501 306" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="2"/>
          <ellipse cx="258" cy="266" rx="76" ry="25" transform="rotate(-22 258 266)" fill="#fff" opacity=".22" filter="url(#soft)"/>
          <ellipse cx="258" cy="266" rx="42" ry="9" transform="rotate(-22 258 266)" fill="#fff" opacity=".48" filter="url(#soft)"/>
          <path d="M188 386C238 417 277 418 313 402" fill="none" stroke="${colors[2]}" stroke-opacity=".68" stroke-width="13" stroke-linecap="round" filter="url(#soft)"/>
          <circle cx="${bubbleX}" cy="${bubbleY}" r="${bubbleR}" fill="url(#formC)" fill-opacity=".52" stroke="#fff" stroke-opacity=".72" stroke-width="2"/>
          <circle cx="${bubbleX - bubbleR * .28}" cy="${bubbleY - bubbleR * .3}" r="${(bubbleR * .2).toFixed(1)}" fill="#fff" opacity=".88" filter="url(#soft)"/>
          <path d="M${bubbleX - bubbleR * .55} ${bubbleY - bubbleR * .25}A${bubbleR} ${bubbleR} 0 0 1 ${bubbleX + bubbleR * .42} ${bubbleY - bubbleR * .65}" fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="2" stroke-linecap="round"/>
        </g>`;
    } else if (variant === 0) {
      sculpture = `
        <g transform="translate(${shiftX} ${shiftY}) rotate(${rotate} 320 320) scale(${scale})">
          <ellipse cx="320" cy="330" rx="226" ry="176" fill="url(#shadow)" filter="url(#soft)"/>
          <path d="M142 335C142 216 234 124 354 139C461 151 527 236 508 344C492 435 411 504 307 493C204 482 142 431 142 335Z" fill="url(#formA)" filter="url(#depth)"/>
          <path d="M191 296C212 208 286 172 367 184C439 195 478 254 461 322C446 381 390 425 321 417C247 409 175 365 191 296Z" fill="url(#formB)" opacity=".92"/>
          <ellipse cx="292" cy="235" rx="92" ry="43" transform="rotate(-27 292 235)" fill="#fff" opacity=".16" filter="url(#soft)"/>
          <ellipse cx="322" cy="322" rx="246" ry="112" transform="rotate(-31 322 322)" fill="none" stroke="url(#edge)" stroke-width="3" opacity=".76"/>
          <path d="M100 385C174 494 365 526 500 403" fill="none" stroke="#fff" stroke-opacity=".23" stroke-width="2"/>
        </g>`;
    } else if (variant === 1) {
      sculpture = `
        <g transform="translate(${shiftX} ${shiftY}) rotate(${rotate} 320 320)">
          <path d="M72 390C147 173 269 105 391 173C475 219 512 317 568 282C550 418 449 519 325 470C218 428 161 317 72 390Z" fill="url(#formA)" filter="url(#depth)"/>
          <path d="M83 392C190 333 212 190 326 166C420 147 472 227 536 278C438 262 394 314 344 390C261 515 156 469 83 392Z" fill="url(#formB)" opacity=".94"/>
          <path d="M105 399C223 373 252 245 340 221C416 201 461 257 523 294" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="3" stroke-linecap="round"/>
          <path d="M146 442C257 482 336 375 389 309C435 252 475 257 531 287" fill="none" stroke="#fff" stroke-opacity=".2" stroke-width="18" stroke-linecap="round" filter="url(#soft)"/>
          <circle cx="320" cy="320" r="72" fill="url(#formC)" opacity=".9"/>
        </g>`;
    } else if (variant === 2) {
      sculpture = `
        <g transform="translate(${shiftX} ${shiftY}) rotate(${rotate} 320 320)">
          <ellipse cx="320" cy="378" rx="226" ry="100" fill="url(#shadow)" filter="url(#soft)"/>
          <path d="M112 330C112 242 205 171 320 171C435 171 528 242 528 330C528 414 435 478 320 478C205 478 112 414 112 330Z" fill="url(#formA)" filter="url(#depth)"/>
          <ellipse cx="320" cy="306" rx="178" ry="105" fill="url(#formB)"/>
          <ellipse cx="320" cy="281" rx="126" ry="69" fill="url(#formC)"/>
          <ellipse cx="320" cy="260" rx="67" ry="34" fill="#fff" opacity=".2" filter="url(#soft)"/>
          <path d="M112 330C112 418 205 486 320 486C435 486 528 418 528 330" fill="none" stroke="#fff" stroke-opacity=".36" stroke-width="2"/>
          <ellipse cx="320" cy="330" rx="210" ry="120" fill="none" stroke="#fff" stroke-opacity=".15" stroke-width="2"/>
        </g>`;
    } else {
      sculpture = `
        <g transform="translate(${shiftX} ${shiftY}) rotate(${rotate} 320 320)">
          <path d="M320 104C389 180 480 195 489 284C499 375 408 436 320 527C232 436 141 375 151 284C160 195 251 180 320 104Z" fill="url(#formA)" filter="url(#depth)"/>
          <path d="M320 144C367 213 438 224 443 291C449 360 382 405 320 467C258 405 191 360 197 291C202 224 273 213 320 144Z" fill="url(#formB)" opacity=".9"/>
          <ellipse cx="260" cy="272" rx="66" ry="126" transform="rotate(-28 260 272)" fill="#fff" opacity=".12" filter="url(#soft)"/>
          <ellipse cx="380" cy="344" rx="57" ry="104" transform="rotate(31 380 344)" fill="${colors[2]}" opacity=".35"/>
          <circle cx="320" cy="320" r="58" fill="url(#formC)" stroke="#fff" stroke-opacity=".25" stroke-width="2"/>
          <path d="M320 104C389 180 480 195 489 284" fill="none" stroke="#fff" stroke-opacity=".42" stroke-width="3"/>
        </g>`;
    }

    const sparkles = Array.from({ length: 18 }, () => {
      const x = Math.round(54 + random() * 532);
      const y = Math.round(48 + random() * 544);
      const r = (0.8 + random() * 2.2).toFixed(1);
      const opacity = (0.18 + random() * 0.48).toFixed(2);
      return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="#fff" opacity="' + opacity + '"/>';
    }).join('');

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640">
      <defs>
        <linearGradient id="base" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#11111b"/><stop offset=".52" stop-color="#191a2a"/><stop offset="1" stop-color="#090b13"/></linearGradient>
        <linearGradient id="formA" x1=".12" y1=".08" x2=".88" y2=".94"><stop stop-color="${colors[1]}"/><stop offset=".46" stop-color="${colors[0]}"/><stop offset="1" stop-color="${colors[2]}"/></linearGradient>
        <linearGradient id="formB" x1=".9" y1=".08" x2=".12" y2=".95"><stop stop-color="#fff" stop-opacity=".42"/><stop offset=".28" stop-color="${colors[1]}" stop-opacity=".82"/><stop offset="1" stop-color="${colors[2]}" stop-opacity=".9"/></linearGradient>
        <radialGradient id="formC" cx=".28" cy=".2" r=".82"><stop stop-color="#fff" stop-opacity=".76"/><stop offset=".22" stop-color="${colors[0]}"/><stop offset="1" stop-color="${colors[2]}"/></radialGradient>
        <linearGradient id="edge" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" stop-opacity=".05"/><stop offset=".5" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity=".08"/></linearGradient>
        <radialGradient id="ambient"><stop stop-color="${colors[0]}" stop-opacity=".42"/><stop offset="1" stop-color="${colors[0]}" stop-opacity="0"/></radialGradient>
        <radialGradient id="shadow"><stop stop-color="#000" stop-opacity=".7"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
        <filter id="soft"><feGaussianBlur stdDeviation="24"/></filter>
        <filter id="depth" x="-40%" y="-40%" width="180%" height="190%"><feGaussianBlur in="SourceAlpha" stdDeviation="17" result="blur"/><feOffset in="blur" dy="24" result="offset"/><feComponentTransfer in="offset" result="shadow"><feFuncA type="linear" slope=".68"/></feComponentTransfer><feMerge><feMergeNode in="shadow"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
        <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".78" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="table" tableValues="0 .12"/></feComponentTransfer></filter>
      </defs>
      <rect width="640" height="640" fill="url(#base)"/>
      <circle cx="170" cy="150" r="300" fill="url(#ambient)"/>
      <circle cx="520" cy="510" r="240" fill="${colors[2]}" opacity=".11" filter="url(#soft)"/>
      <g>${sculpture}</g>
      <g fill="none" stroke="url(#edge)" stroke-width="1.5" opacity=".48"><ellipse cx="320" cy="320" rx="268" ry="104" transform="rotate(-34 320 320)"/><ellipse cx="320" cy="320" rx="244" ry="154" transform="rotate(48 320 320)" opacity=".42"/></g>
      <g>${sparkles}</g>
      <path d="M72 500C180 570 430 586 568 450" fill="none" stroke="#fff" stroke-opacity=".12" stroke-width="1.5"/>
      <rect width="640" height="640" filter="url(#grain)" opacity=".22" style="mix-blend-mode:soft-light"/>
      <rect x="18" y="18" width="604" height="604" rx="32" fill="none" stroke="#fff" stroke-opacity=".09" stroke-width="2"/>
    </svg>`;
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
      const recommendationPool = window.PocuRecommendations?.recommendations?.(library.length) || [];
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
      ].map(mix => ({ ...mix, tracks: uniqueTracks(mix.tracks) }))
        .filter(mix => mix.tracks.length);
      const numberedPool = recommendationPool.filter(track => track?.id != null && !usedTrackIds.has(String(track.id)));
      const numberedMixes = Array.from({ length: 4 }, (_, index) => ({
        key: 'mix-' + (index + 1),
        title: 'Твой микс ' + String(index + 1).padStart(2, '0'),
        subtitle: 'Персональная подборка на основе твоего вкуса',
        tracks: uniqueTracks(numberedPool.slice(index * 20, (index + 1) * 20))
      }));
      mixesSnapshot = [...baseMixes, ...numberedMixes].filter(mix => mix.tracks.length);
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
      tile.dataset.mixTitle = mix.title;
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
      const playMix = () => window.PocuPlayer.playQueue(mix.tracks, 0, { type: 'mix', title: mix.title });
      const openMix = () => window.PocuPlaylistsUI?.openSmartMix?.({ key: mix.key, title: mix.title, subtitle: mix.subtitle, tracks: mix.tracks, coverUrl: cover });
      window.PocuTileUI?.enhance?.(tile, { artWrap, info, showMenu: false, onPlay: playMix });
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
        window.PocuPlayer.play(track);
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
        window.PocuPlayer.play(track);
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
        window.PocuPlayer.play(track);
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
      const text = document.createElement('div');
      text.className = 'home-tile-text';
      const name = document.createElement('div');
      name.className = 'home-tile-name';
      name.textContent = pl.name;
      const count = document.createElement('div');
      count.className = 'home-tile-artist';
      count.textContent = pl.shared ? 'Совместный · ' + pl.trackIds.length + ' треков' : pl.trackIds.length + ' треков';
      text.append(name, count);
      info.appendChild(text);
      el.append(artWrap, info);
      const playlistTracks = () => (pl.trackIds || []).map(id => window.PocuLibrary.get(id)).filter(Boolean);
      window.PocuTileUI?.enhance?.(el, {
        artWrap, info,
        getMenuTrack: () => playlistTracks()[0] || null,
        onPlay: () => { const tracks = playlistTracks(); if (tracks.length) window.PocuPlayer.playQueue(tracks, 0, { type: 'playlist', title: pl.name }); }
      });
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
    const tile = document.createElement('div');
    tile.className = 'home-tile';
    tile.setAttribute('role', 'button');
    tile.setAttribute('tabindex', '0');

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
    const artistTracks = () => {
      const popular = window.PocuArtists?.popularTracksFor?.(id) || [];
      const source = popular.length ? popular : (window.PocuArtists?.tracksFor?.(id) || []);
      return source.filter(track => !!track.preview).slice(0, 5);
    };
    window.PocuTileUI?.enhance?.(tile, {
      artWrap, info,
      showMenu: false, playbackSource: { type: 'artist', title: name },
      onPlay: () => { const tracks = artistTracks(); if (tracks.length) window.PocuPlayer.playQueue(tracks, 0, { type: 'artist', title: name }); }
    });
    tile.addEventListener('click', () => window.PocuArtistUI?.openArtist?.(id));
    tile.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); window.PocuArtistUI?.openArtist?.(id); } });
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
        window.PocuPlayer.play(track);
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
    window.PocuTileUI?.enhance?.(el, { artWrap, info, menuTrack: track, onPlay: onClick });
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