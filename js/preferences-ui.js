/* Pocu Music — immersive music taste picker */
window.PocuPreferencesUI = (() => {
  let els = {};
  let initialized = false;
  let selectedGenres = new Set();
  let selectedArtists = new Set();
  let lastSelectedArtist = null;
  let lastSelectedGenre = null;
  let wheelFrame = 0;
  let dragState = null;
  let suppressClickUntil = 0;
  let inertiaFrame = 0;

  const escapeAttr = value => String(value || '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));

  function init() {
    if (initialized) return;
    initialized = true;
    const screen = document.createElement('section');
    screen.className = 'prefs-experience';
    screen.id = 'sheet-prefs';
    screen.setAttribute('aria-hidden', 'true');
    screen.innerHTML = `
      <div class="prefs-experience-inner">
        <header class="prefs-topbar">
          <button class="prefs-back" id="prefsBack" type="button" aria-label="Назад"><span aria-hidden="true">‹</span><span>Назад</span></button>
          <div class="prefs-step" aria-hidden="true"></div>
          <div class="prefs-top-spacer"></div>
        </header>
        <div class="prefs-intro">
          <div class="prefs-eyebrow">POCU MUSIC · ДЛЯ ВАС</div>
          <h1>Что вам нравится?</h1>
          <p>Выберите любимых исполнителей и жанры — мы настроим рекомендации под ваш вкус.</p>
          <div class="prefs-selection-count" id="prefsSelectionCount">Выбрано: 0</div>
        </div>
        <section class="prefs-section prefs-artists-section">
          <div class="prefs-section-heading"><div class="prefs-heading-title"><span class="prefs-section-kicker">01 / ИСПОЛНИТЕЛИ</span><h2>Ваши артисты</h2></div><label class="prefs-search"><span aria-hidden="true">⌕</span><input id="prefsArtistSearch" type="search" placeholder="Поиск..." autocomplete="off"></label><span class="prefs-hint">Листайте в стороны <span aria-hidden="true">↔</span></span></div>
          <div class="prefs-wheel-wrap"><div class="prefs-wheel" id="prefsArtists" aria-label="Выбор исполнителей"></div></div>
        </section>
        <section class="prefs-section prefs-genres-section">
          <div class="prefs-section-heading"><div class="prefs-heading-title"><span class="prefs-section-kicker">02 / ЗВУЧАНИЕ</span><h2>Любимые жанры</h2></div><label class="prefs-search"><span aria-hidden="true">⌕</span><input id="prefsGenreSearch" type="search" placeholder="Поиск..." autocomplete="off"></label><span class="prefs-hint">Можно выбрать несколько</span></div>
          <div class="prefs-wheel-wrap prefs-wheel-wrap--genres"><div class="prefs-wheel" id="prefsGenres" aria-label="Выбор жанров"></div></div>
        </section>
        <footer class="prefs-footer">
          <button class="prefs-reset" id="prefsClear" type="button">Сбросить выбор</button>
          <button class="prefs-save" id="prefsSave" type="button"><span>Сохранить предпочтения</span><span aria-hidden="true">↗</span></button>
        </footer>
      </div>`;
    document.body.appendChild(screen);
    els = {
      sheet: screen,
      genres: screen.querySelector('#prefsGenres'),
      artists: screen.querySelector('#prefsArtists'),
      clear: screen.querySelector('#prefsClear'),
      save: screen.querySelector('#prefsSave'),
      count: screen.querySelector('#prefsSelectionCount'),
      back: screen.querySelector('#prefsBack'),
      artistSearch: screen.querySelector('#prefsArtistSearch'),
      genreSearch: screen.querySelector('#prefsGenreSearch'),
    };
    [els.artists, els.genres].forEach(wheel => {
      wheel.addEventListener('scroll', updateWheel, { passive: true });
      wheel.addEventListener('pointerdown', e => {
        if (e.pointerType !== 'mouse' || e.button !== 0) return;
        if (inertiaFrame) cancelAnimationFrame(inertiaFrame);
        inertiaFrame = 0;
        dragState = { wheel, pointerId: e.pointerId, startX: e.clientX, startScroll: wheel.scrollLeft, lastX: e.clientX, lastTime: performance.now(), velocity: 0, moved: false };
      });
      wheel.addEventListener('click', e => {
        if (Date.now() < suppressClickUntil) { e.preventDefault(); e.stopPropagation(); }
      }, true);
    });
    document.addEventListener('pointermove', e => {
      if (!dragState || dragState.pointerId !== e.pointerId) return;
      const delta = e.clientX - dragState.startX;
      if (Math.abs(delta) > 4) {
        dragState.moved = true;
        dragState.wheel.classList.add('is-dragging');
      }
      if (dragState.moved) {
        const now = performance.now();
        const elapsed = Math.max(1, now - dragState.lastTime);
        const instantVelocity = -(e.clientX - dragState.lastX) / elapsed;
        dragState.velocity = dragState.velocity * 0.62 + instantVelocity * 0.38;
        dragState.lastX = e.clientX;
        dragState.lastTime = now;
        dragState.wheel.scrollLeft = dragState.startScroll - delta;
        e.preventDefault();
      }
    }, { passive: false });
    const finishDrag = e => {
      if (!dragState || dragState.pointerId !== e.pointerId) return;
      const state = dragState;
      if (state.moved) suppressClickUntil = Date.now() + 220;
      state.wheel.classList.remove('is-dragging');
      dragState = null;
      let velocity = Math.max(-2.8, Math.min(2.8, state.velocity * 16));
      let previous = performance.now();
      const coast = now => {
        const elapsed = Math.min(32, now - previous);
        previous = now;
        const maxScroll = Math.max(0, state.wheel.scrollWidth - state.wheel.clientWidth);
        const nextScroll = state.wheel.scrollLeft + velocity * elapsed;
        if (nextScroll <= 0 || nextScroll >= maxScroll) velocity = 0;
        state.wheel.scrollLeft = Math.max(0, Math.min(maxScroll, nextScroll));
        velocity *= Math.pow(0.94, elapsed / 16.67);
        if (Math.abs(velocity) > 0.035) inertiaFrame = requestAnimationFrame(coast);
        else inertiaFrame = 0;
      };
      if (state.moved && Math.abs(velocity) > 0.12) inertiaFrame = requestAnimationFrame(coast);
    };
    document.addEventListener('pointerup', finishDrag);
    document.addEventListener('pointercancel', finishDrag);
    els.artistSearch.addEventListener('input', () => filterItems(els.artists, els.artistSearch.value));
    els.genreSearch.addEventListener('input', () => filterItems(els.genres, els.genreSearch.value));
    window.addEventListener('resize', updateWheel, { passive: true });
    els.save.addEventListener('click', save);
    els.clear.addEventListener('click', () => {
      selectedGenres.clear(); selectedArtists.clear(); lastSelectedArtist = null; lastSelectedGenre = null;
      renderGenres(); renderArtists(); updateCount();
    });
    els.back.addEventListener('click', close);
    // Empty backdrop clicks intentionally do not dismiss this full-screen picker.
    screen.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  }

  function collectArtists(tracks) {
    const counts = new Map();
    tracks.forEach(t => {
      const names = window.PocuArtists?.splitTrackArtists?.(t) || [t.artist];
      names.forEach(name => { if (name) counts.set(name, (counts.get(name) || 0) + 1); });
    });
    const catalog = window.PocuArtists?.all?.() || [];
    const byName = new Map(catalog.map(a => [a.name.toLowerCase(), a]));
    return [...counts.entries()].map(([name, count]) => {
      const meta = byName.get(name.toLowerCase()) || catalog.find(a => (a.aliases || []).some(x => x.toLowerCase() === name.toLowerCase()));
      const track = tracks.find(t => String(t.artist || '').toLowerCase().includes(name.toLowerCase()) && t.artwork);
      return { name, count, photo: meta?.photo || track?.artwork || '', id: meta?.id || name };
    }).sort((a,b) => b.count-a.count || a.name.localeCompare(b.name, 'ru'));
  }

  function preferenceMaps(tracks) {
    const artistGenres = new Map(), genreArtists = new Map();
    tracks.forEach(track => {
      const genre = String(track.genre || '').trim();
      const names = window.PocuArtists?.splitTrackArtists?.(track) || [track.artist];
      names.filter(Boolean).forEach(name => {
        if (!artistGenres.has(name)) artistGenres.set(name, new Set());
        if (genre) artistGenres.get(name).add(genre);
        if (genre) {
          if (!genreArtists.has(genre)) genreArtists.set(genre, new Set());
          genreArtists.get(genre).add(name);
        }
      });
    });
    return { artistGenres, genreArtists };
  }

  function artistAffinity(name, tracks) {
    const { artistGenres } = preferenceMaps(tracks);
    const genres = artistGenres.get(name) || new Set();
    let score = [...genres].filter(genre => selectedGenres.has(genre)).length * 5;
    selectedArtists.forEach(selected => {
      if (selected === name) return;
      const base = artistGenres.get(selected) || new Set();
      score += [...genres].filter(genre => base.has(genre)).length;
    });
    return score;
  }

  function genreAffinity(genre, tracks) {
    const { genreArtists } = preferenceMaps(tracks);
    const artists = genreArtists.get(genre) || new Set();
    let score = selectedGenres.has(genre) ? 10000 : 0;
    score += [...artists].filter(name => selectedArtists.has(name)).length * 5;
    selectedGenres.forEach(selected => {
      if (selected === genre) return;
      const base = genreArtists.get(selected) || new Set();
      score += [...artists].filter(name => base.has(name)).length;
    });
    return score;
  }

  function renderArtists() {
    const tracks = window.PocuLibrary.all();
    const previousAnchor = lastSelectedArtist ? [...els.artists.querySelectorAll('.prefs-artist')].findIndex(item => item.dataset.artist === lastSelectedArtist) : -1;
    const artists = collectArtists(tracks).sort((a, b) => (selectedArtists.has(b.name) ? 10000 : artistAffinity(b.name, tracks)) - (selectedArtists.has(a.name) ? 10000 : artistAffinity(a.name, tracks)) || b.count - a.count);
    if (lastSelectedArtist && previousAnchor >= 0) {
      const anchorIndex = artists.findIndex(item => item.name === lastSelectedArtist);
      if (anchorIndex >= 0) { const [anchor] = artists.splice(anchorIndex, 1); artists.splice(Math.min(previousAnchor, artists.length), 0, anchor); }
    }
    els.artists.replaceChildren();
    if (!artists.length) {
      els.artists.innerHTML = '<div class="prefs-empty">В библиотеке пока нет исполнителей.</div>';
      return;
    }
    const fragment = document.createDocumentFragment();
    artists.forEach((artist, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'prefs-artist' + (selectedArtists.has(artist.name) ? ' is-selected' : '');
      button.dataset.artist = artist.name;
      button.setAttribute('aria-pressed', String(selectedArtists.has(artist.name)));
      button.style.setProperty('--artist-index', index);
      const image = document.createElement('span');
      image.className = 'prefs-artist-image';
      if (artist.photo) {
        const img = document.createElement('img'); img.src = artist.photo; img.alt = ''; img.loading = 'lazy';
        img.onerror = () => { img.remove(); image.classList.add('is-empty'); };
        image.appendChild(img);
      } else image.classList.add('is-empty');
      const check = document.createElement('span'); check.className = 'prefs-artist-check'; check.textContent = '✓';
      const name = document.createElement('span'); name.className = 'prefs-artist-name'; name.textContent = artist.name;
      button.append(image, check, name);
      button.addEventListener('click', () => {
        if (selectedArtists.has(artist.name)) { selectedArtists.delete(artist.name); lastSelectedArtist = null; } else { selectedArtists.add(artist.name); lastSelectedArtist = artist.name; }
        button.classList.toggle('is-selected', selectedArtists.has(artist.name));
        button.setAttribute('aria-pressed', String(selectedArtists.has(artist.name)));
        updateCount();
        renderArtists(); renderGenres();
      });
      fragment.appendChild(button);
    });
    els.artists.appendChild(fragment);
    filterItems(els.artists, els.artistSearch?.value || '');
    updateWheel();
  }

  function renderGenres() {
    const tracks = window.PocuLibrary.all();
    const groups = new Map();
    tracks.forEach(track => {
      const genre = String(track.genre || '').trim();
      if (genre) groups.set(genre, (groups.get(genre) || 0) + 1);
    });
    const previousAnchor = lastSelectedGenre ? [...els.genres.querySelectorAll('.prefs-genre')].findIndex(item => item.dataset.genre === lastSelectedGenre) : -1;
    const genres = [...groups.entries()].sort((a, b) => genreAffinity(b[0], tracks) - genreAffinity(a[0], tracks) || b[1] - a[1] || a[0].localeCompare(b[0], 'ru'));
    if (lastSelectedGenre && previousAnchor >= 0) {
      const anchorIndex = genres.findIndex(item => item[0] === lastSelectedGenre);
      if (anchorIndex >= 0) { const [anchor] = genres.splice(anchorIndex, 1); genres.splice(Math.min(previousAnchor, genres.length), 0, anchor); }
    }
    els.genres.replaceChildren();
    if (!genres.length) {
      els.genres.innerHTML = '<div class="prefs-empty">\u0416\u0430\u043d\u0440\u044b \u043f\u043e\u044f\u0432\u044f\u0442\u0441\u044f \u043f\u043e\u0441\u043b\u0435 \u0434\u043e\u0431\u0430\u0432\u043b\u0435\u043d\u0438\u044f \u043c\u0443\u0437\u044b\u043a\u0438 \u0432 \u0431\u0438\u0431\u043b\u0438\u043e\u0442\u0435\u043a\u0443.</div>';
      return;
    }
    const fragment = document.createDocumentFragment();
    genres.forEach(([genre, count]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'prefs-genre' + (selectedGenres.has(genre) ? ' is-selected' : '');
      button.setAttribute('aria-pressed', String(selectedGenres.has(genre)));
      button.dataset.genre = genre;
      const image = document.createElement('span');
      image.className = 'prefs-genre-image';
      const artwork = window.PocuChartsUI?.genreArtwork?.(genre);
      if (artwork) image.style.backgroundImage = artwork;
      else image.classList.add('is-empty');
      const check = document.createElement('span');
      check.className = 'prefs-genre-check'; check.textContent = '\u2713';
      const name = document.createElement('span');
      name.className = 'prefs-genre-name'; name.textContent = genre;
      button.append(image, check, name);
      button.addEventListener('click', () => {
        if (selectedGenres.has(genre)) { selectedGenres.delete(genre); lastSelectedGenre = null; }
        else { selectedGenres.add(genre); lastSelectedGenre = genre; }
        button.classList.toggle('is-selected', selectedGenres.has(genre));
        button.setAttribute('aria-pressed', String(selectedGenres.has(genre)));
        updateCount();
        renderArtists(); renderGenres();
      });
      fragment.appendChild(button);
    });
    els.genres.appendChild(fragment);
    filterItems(els.genres, els.genreSearch?.value || '');
    updateWheel();
  }

  function filterItems(container, query) {
    const term = String(query || '').trim().toLocaleLowerCase('ru');
    container.querySelectorAll('.prefs-artist, .prefs-genre').forEach(item => {
      const label = item.dataset.artist || item.dataset.genre || '';
      item.hidden = !!term && !label.toLocaleLowerCase('ru').includes(term);
    });
    updateWheel();
  }

  function plural(n, one, few, many) {
    const n10 = n % 10, n100 = n % 100;
    return n10 === 1 && n100 !== 11 ? one : n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14) ? few : many;
  }

  function updateCount() {
    const total = selectedGenres.size + selectedArtists.size;
    els.save.classList.toggle('has-selection', total > 0);
  }

  function updateWheel() {
    if (wheelFrame) cancelAnimationFrame(wheelFrame);
    wheelFrame = requestAnimationFrame(() => {
      [els.artists, els.genres].filter(Boolean).forEach(wheel => {
        const visibleItems = [...wheel.querySelectorAll('.prefs-artist:not([hidden]), .prefs-genre:not([hidden])')];
        const contentWidth = visibleItems.reduce((sum, item) => sum + item.offsetWidth, 0)
          + Math.max(0, visibleItems.length - 1) * (parseFloat(getComputedStyle(wheel).columnGap) || 0);
        const fits = contentWidth <= wheel.clientWidth + 1;
        const wasCentered = wheel.classList.contains('is-centered');
        wheel.classList.toggle('is-centered', fits);
        if (fits && !wasCentered) wheel.scrollLeft = 0;
        const center = wheel.getBoundingClientRect().left + wheel.clientWidth / 2;
        visibleItems.forEach(item => {
          const rect = item.getBoundingClientRect();
          const distance = Math.min(1, Math.abs((rect.left + rect.width / 2) - center) / Math.max(1, wheel.clientWidth * .55));
          const signed = ((rect.left + rect.width / 2) - center) / Math.max(1, wheel.clientWidth * .55);
          item.style.setProperty('--wheel-scale', (1 - distance * .24).toFixed(3));
          item.style.setProperty('--wheel-opacity', (1 - distance * .38).toFixed(3));
          item.style.setProperty('--wheel-angle', Math.max(-34, Math.min(34, signed * 34)) + 'deg');
        });
      });
    });
  }

  function open() {
    if (!initialized) init();
    const prefs = window.PocuStore.preferences.get();
    selectedGenres = new Set(prefs.genres || []);
    selectedArtists = new Set(prefs.artists || []);
    Promise.all([window.PocuLibrary.load?.(), window.PocuArtists?.load?.()]).then(() => {
      if (!els.sheet.classList.contains('open')) return;
      renderGenres(); renderArtists(); updateCount(); renderArtists(); renderGenres();
    });
    renderGenres(); renderArtists(); updateCount(); renderArtists(); renderGenres();
    els.sheet.classList.add('open');
    els.sheet.setAttribute('aria-hidden', 'false');
    requestAnimationFrame(updateWheel);
    document.body.classList.add('prefs-open');
    els.sheet.querySelector('.prefs-back')?.focus({ preventScroll: true });
  }

  function save() {
    window.PocuStore.preferences.set({ genres: [...selectedGenres], artists: [...selectedArtists] });
    close();
  }

  function close() {
    if (!els.sheet) return;
    els.sheet.classList.remove('open');
    els.sheet.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('prefs-open');
  }

  return { init, open, close };
})();
