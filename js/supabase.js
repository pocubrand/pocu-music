/* Pocu Music — клиент Supabase */
window.PocuSupabase = (() => {
  const SUPABASE_URL = 'https://klxfjojwhnxoushohzao.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_kajeQkgBYiUlm9B-dqy-JQ_bbSYP9sv';

  let client = null;
  let currentUser = null;
  let handledInitial = false;

  function init() {
    if (typeof window.supabase === 'undefined') {
      console.warn('[supabase] Библиотека не загружена');
      return;
    }
    if (client) return client;

    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        flowType: 'pkce',
        detectSessionInUrl: true,
        persistSession: true,
        autoRefreshToken: true,
      },
    });

    client.auth.onAuthStateChange(async (event, session) => {
      const wasLoggedIn = !!currentUser;
      currentUser = session ? session.user : null;

      document.dispatchEvent(new CustomEvent('pocu:auth', { detail: { user: currentUser } }));

      if (event === 'PASSWORD_RECOVERY') {
        document.dispatchEvent(new CustomEvent('pocu:password-recovery'));
        return;
      }

      if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && currentUser) {
        if (handledInitial) return;
        handledInitial = true;
        await handleLoginSync();
      }

      if (event === 'SIGNED_OUT') {
        handledInitial = false;
        if (wasLoggedIn) window.PocuStore.resetToGuest();
      }
    });

    return client;
  }

  /* Обёртка: если офлайн или сетевая ошибка — кладём в очередь */
  async function queuedSync(queueType, payload, networkFn) {
    if (!currentUser || !client) return false;
    if (!navigator.onLine) {
      window.PocuSyncQueue?.enqueue(queueType, payload);
      return false;
    }
    try {
      await networkFn();
      return true;
    } catch (e) {
      console.warn('[sync] network fail, queue:', queueType, e.message || e);
      window.PocuSyncQueue?.enqueue(queueType, payload);
      return false;
    }
  }

  async function signIn(email, password) {
    if (!client) init();
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  }
  async function signUp(email, password) {
    if (!client) init();
    const { data, error } = await client.auth.signUp({ email, password });
    if (error) throw error;
    return data;
  }

  async function signInWithPocuId() {
    if (!client) init();
    const { data, error } = await client.auth.signInWithOAuth({
      // В Supabase Custom OIDC провайдер всегда имеет префикс 'custom:' + имя в настройках Supabase
      provider: 'custom:pocu-id',
      options: {
        scopes: 'openid profile email',
        redirectTo: window.location.origin + window.location.pathname,
      },
    });
    if (error) throw error;
    return data;
  }

  async function signOut() {
    if (!client) return;
    try { await client.auth.signOut(); } catch (e) { console.warn('[auth] signOut failed:', e); }
    currentUser = null;
    handledInitial = false;
    window.PocuStore.resetToGuest();
    document.dispatchEvent(new CustomEvent('pocu:auth', { detail: { user: null } }));
  }
  async function resetPassword(email) {
    if (!client) init();
    const { error } = await client.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin + window.location.pathname
    });
    if (error) throw error;
  }
  async function updatePassword(newPassword) {
    if (!client) init();
    const { data, error } = await client.auth.updateUser({ password: newPassword });
    if (error) throw error;
    return data;
  }
  function getUser() { return currentUser; }

  async function playbackRequest(payload) {
    if (!client) init();
    if (!client || !currentUser) return null;
    try {
      const { data, error } = await client.functions.invoke('pocu-music-playback-events', { body: payload });
      if (error) throw error;
      return data || null;
    } catch (e) {
      console.warn('[playback] event sync failed:', e.message || e);
      return null;
    }
  }

  // Serialize events per session so a delayed heartbeat cannot arrive after finish/pause.
  const playbackRequestQueues = new Map();
  function queuePlaybackRequest(sessionId, requestFn) {
    const previous = playbackRequestQueues.get(sessionId) || Promise.resolve();
    const pending = previous.catch(() => null).then(requestFn);
    let tracked;
    tracked = pending.finally(() => {
      if (playbackRequestQueues.get(sessionId) === tracked) playbackRequestQueues.delete(sessionId);
    });
    playbackRequestQueues.set(sessionId, tracked);
    return tracked;
  }
  async function startPlaybackSession(trackId, durationSeconds, sessionId, positionSeconds = 0) {
    const data = await queuePlaybackRequest(sessionId, () => playbackRequest({
      action: 'start',
      track_id: String(trackId),
      duration_seconds: Math.round(Number(durationSeconds) || 0),
      session_id: sessionId,
      position_seconds: Math.max(0, Number(positionSeconds) || 0)
    }));
    return data?.session_id || null;
  }

  async function updatePlaybackSession(action, sessionId, positionSeconds, reason = null) {
    if (!sessionId) return null;
    return queuePlaybackRequest(sessionId, () => playbackRequest({
      action,
      session_id: sessionId,
      position_seconds: Math.max(0, Number(positionSeconds) || 0),
      ...(reason ? { reason } : {})
    }));
  }

  function heartbeatPlaybackSession(sessionId, positionSeconds) {
    return updatePlaybackSession('heartbeat', sessionId, positionSeconds);
  }
  function pausePlaybackSession(sessionId, positionSeconds) {
    return updatePlaybackSession('pause', sessionId, positionSeconds);
  }
  function resumePlaybackSession(sessionId, positionSeconds) {
    return updatePlaybackSession('resume', sessionId, positionSeconds);
  }
  function finishPlaybackSession(sessionId, positionSeconds, reason = 'skip') {
    return updatePlaybackSession('finish', sessionId, positionSeconds, reason);
  }

  /* ============ ЛОГИН-СИНК ============ */
  async function handleLoginSync() {
    console.log('[sync] start');

    /* 1. Сначала проигрываем офлайн-очередь (если есть) */
    try {
      await window.PocuSyncQueue?.flush?.();
    } catch (e) { console.warn('[sync] queue flush failed:', e); }

    /* 2. Если после flush в очереди что-то осталось (сеть упала / ошибка),
          НЕ затираем локальный state — пусть данные доживут до следующего flush */
    const remaining = window.PocuSyncQueue?.count?.() || 0;
    if (remaining > 0) {
      console.warn('[sync] queue still has', remaining, 'op(s) — skip cloud overwrite');
      return;
    }

    /* 3. Обычная синхронизация */
    try {
      const cloudData = await fetchCloudData();
      const hasCloudData =
        cloudData.favorites.length > 0 ||
        cloudData.recent.length > 0 ||
        cloudData.playlists.length > 0 ||
        cloudData.favoriteAlbums.length > 0 ||
        cloudData.favoriteArtists.length > 0 ||
        Object.keys(cloudData.skipStats).length > 0 ||
        !!(cloudData.profile && (
          cloudData.profile.displayName || cloudData.profile.avatarUrl || cloudData.profile.isPublic
          || Object.keys(cloudData.profile.mixCovers || {}).length
        ));

      if (hasCloudData) {
        console.log('[sync] cloud has data — applying');
        window.PocuStore.applyCloudState(cloudData);
      } else {
        console.log('[sync] cloud empty — pushing local');
        await pushLocalToCloud();
      }

      try {
        const favPls = await fetchFavoritePlaylists();
        window.PocuStore.favoritePlaylists.replaceAll(favPls);
      } catch {}
    } catch (e) {
      console.error('[sync] failed:', e);
    }
  }

  async function fetchCloudData() {
    const out = {
      favorites: [], playlists: [], recent: [], disliked: [],
      favoriteAlbums: [], favoriteArtists: [], skipStats: {}, profile: null
    };

    try { const { data } = await client.from('favorites').select('track_id'); if (data) out.favorites = data.map(f => f.track_id); }
    catch (e) { console.warn('[fetch] favorites:', e.message); }

    try {
      const { data } = await client.from('playlists')
        .select('id, name, created_at, is_public, description, cover_url, playlist_tracks(track_id, position)');
      if (data) out.playlists = data.map(p => ({
        id: p.id, name: p.name,
        createdAt: new Date(p.created_at).getTime(),
        isPublic: !!p.is_public,
        description: p.description || '',
        coverUrl: p.cover_url || '',
        trackIds: p.playlist_tracks
          ? p.playlist_tracks.sort((a,b)=>a.position-b.position).map(t => t.track_id)
          : []
      }));
    } catch (e) { console.warn('[fetch] playlists:', e.message); }

    try {
      const { data } = await client.from('play_history').select('track_id, played_at')
        .eq('user_id', currentUser.id)
        .order('played_at', { ascending: false })
        .limit(500);
      if (data) out.recent = data.map(r => ({ id: r.track_id, t: new Date(r.played_at).getTime() }));
    } catch (e) { console.warn('[fetch] play_history:', e.message); }

    try { const { data } = await client.from('dislikes').select('track_id'); if (data) out.disliked = data.map(d => d.track_id); }
    catch (e) { console.warn('[fetch] dislikes:', e.message); }

    try {
      const { data } = await client.from('skip_stats').select('track_id, plays, skips, complete, last_play');
      if (data) for (const row of data) out.skipStats[row.track_id] = {
        plays:    row.plays    || 0,
        skips:    row.skips    || 0,
        complete: row.complete || 0,
        lastPlay: row.last_play ? new Date(row.last_play).getTime() : 0
      };
    } catch (e) { console.warn('[fetch] skip_stats:', e.message); }

    try { const { data } = await client.from('favorite_albums').select('artist, album'); if (data) out.favoriteAlbums = data.map(x => `${x.artist}::${x.album}`); }
    catch (e) { console.warn('[fetch] favorite_albums:', e.message); }

    try { const { data } = await client.from('favorite_artists').select('artist_id'); if (data) out.favoriteArtists = data.map(x => x.artist_id); }
    catch (e) { console.warn('[fetch] favorite_artists:', e.message); }

    try {
      const { data, error } = await client.from('profiles')
        .select('display_name, avatar_url, is_public, mix_covers')
        .eq('id', currentUser.id)
        .maybeSingle();
      if (error) console.warn('[fetch] profile error:', error.message);
      if (data) out.profile = {
        displayName: data.display_name || '', avatarUrl: data.avatar_url || '',
        isPublic: !!data.is_public, mixCovers: data.mix_covers && typeof data.mix_covers === 'object' ? data.mix_covers : {}
      };
      else console.log('[fetch] profile row not found');
    } catch (e) { console.warn('[fetch] profile:', e.message); }

    return out;
  }

  async function pushLocalToCloud() {
    const local = window.PocuStore.exportState();
    if (local.favorites.length) {
      const rows = local.favorites.map(id => ({ user_id: currentUser.id, track_id: id }));
      await client.from('favorites').upsert(rows, { onConflict: 'user_id,track_id' });
    }
    if (local.disliked.length) {
      await client.from('dislikes').upsert(local.disliked.map(id => ({ user_id: currentUser.id, track_id: id })));
    }
    if (local.favoriteAlbums.length) {
      const rows = local.favoriteAlbums.map(k => {
        const i = k.indexOf('::');
        return { user_id: currentUser.id, artist: k.slice(0, i), album: k.slice(i + 2) };
      });
      await client.from('favorite_albums').upsert(rows, { onConflict: 'user_id,artist,album' });
    }
    if (local.favoriteArtists.length) {
      await client.from('favorite_artists').upsert(
        local.favoriteArtists.map(id => ({ user_id: currentUser.id, artist_id: id })),
        { onConflict: 'user_id,artist_id' }
      );
    }
    /* play_history — одноразовая миграция старого recent при первом логине */
    if (Array.isArray(local.recent) && local.recent.length) {
      try {
        const rows = local.recent.slice(0, 500).map(r => ({
          user_id: currentUser.id,
          track_id: String(r.id),
          played_at: new Date(Number(r.t) || Date.now()).toISOString()
        }));
        await client.from('play_history').insert(rows);
      } catch (e) { console.warn('[push] play_history:', e.message); }
    }
    for (const pl of local.playlists) {
      const { data: newPl } = await client.from('playlists').insert({
        user_id: currentUser.id,
        name: pl.name,
        is_public: !!pl.isPublic,
        description: pl.description || '',
        cover_url: pl.coverUrl || ''
      }).select().single();
      if (newPl && pl.trackIds.length) {
        const tracks = pl.trackIds.map((tid, idx) => ({ playlist_id: newPl.id, track_id: tid, position: idx }));
        await client.from('playlist_tracks').insert(tracks);
      }
    }
    if (local.profile.displayName || local.profile.avatarUrl || local.profile.isPublic
        || Object.keys(local.profile.mixCovers || {}).length) {
      await syncProfile(local.profile);
    }
    // skipStats не пушим — сервер истина; playback events обновляют статистику на сервере
  }

  /* ============ ОПЕРАЦИИ ============ */
  async function syncFavorite(trackId, isFav) {
    return queuedSync(
      isFav ? 'favorite.add' : 'favorite.remove',
      trackId,
      async () => {
        if (isFav) await client.from('favorites').upsert({ user_id: currentUser.id, track_id: trackId }, { onConflict: 'user_id,track_id' });
        else await client.from('favorites').delete().match({ user_id: currentUser.id, track_id: trackId });
      }
    );
  }

  async function syncFavoriteAlbum(artist, album, isFav) {
    return queuedSync(
      isFav ? 'favorite.album.add' : 'favorite.album.remove',
      { artist, album },
      async () => {
        if (isFav) await client.from('favorite_albums').upsert({ user_id: currentUser.id, artist, album }, { onConflict: 'user_id,artist,album' });
        else await client.from('favorite_albums').delete().match({ user_id: currentUser.id, artist, album });
      }
    );
  }

  async function syncFavoriteArtist(artistId, isFav) {
    return queuedSync(
      isFav ? 'favorite.artist.add' : 'favorite.artist.remove',
      artistId,
      async () => {
        if (isFav) await client.from('favorite_artists').upsert({ user_id: currentUser.id, artist_id: artistId }, { onConflict: 'user_id,artist_id' });
        else await client.from('favorite_artists').delete().match({ user_id: currentUser.id, artist_id: artistId });
      }
    );
  }

  /* syncProfile: select → update/insert (надёжнее upsert при RLS) */
  async function syncProfile(fields) {
    if (!currentUser || !client) return;
    const patch = {};
    if ('displayName' in fields) patch.displayName = fields.displayName || '';
    if ('avatarUrl'   in fields) patch.avatarUrl   = fields.avatarUrl   || '';
    if ('isPublic'    in fields) patch.isPublic    = !!fields.isPublic;
    if ('mixCovers'   in fields && fields.mixCovers && typeof fields.mixCovers === 'object') patch.mixCovers = fields.mixCovers;
    if (!Object.keys(patch).length) return;

    return queuedSync('profile.update', patch, async () => {
      const dbPatch = {};
      if ('displayName' in patch) dbPatch.display_name = patch.displayName || null;
      if ('avatarUrl'   in patch) dbPatch.avatar_url   = patch.avatarUrl   || null;
      if ('isPublic' in patch) dbPatch.is_public = patch.isPublic;
      if ('mixCovers' in patch) dbPatch.mix_covers = patch.mixCovers;

      const { data: existing } = await client.from('profiles')
        .select('id').eq('id', currentUser.id).maybeSingle();
      if (existing) {
        const { error } = await client.from('profiles').update(dbPatch).eq('id', currentUser.id);
        if (error) throw error;
      } else {
        const { error } = await client.from('profiles').insert({ id: currentUser.id, ...dbPatch });
        if (error) throw error;
      }
    });
  }

  async function fetchProfile() {
    if (!currentUser || !client) return null;
    try {
      const { data, error } = await client.from('profiles')
        .select('display_name, avatar_url, is_public, mix_covers')
        .eq('id', currentUser.id)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return {
        displayName: data.display_name || '',
        avatarUrl: data.avatar_url || '',
        isPublic: !!data.is_public,
        mixCovers: data.mix_covers && typeof data.mix_covers === 'object' ? data.mix_covers : {}
      };
    } catch (e) { console.warn('[sync] fetchProfile:', e.message); return null; }
  }

  async function fetchTopTracks(days = 7, limit = 50) {
    if (!client) init();
    try {
      const { data, error } = await client.rpc('get_top_tracks', { days, lim: limit });
      if (error) throw error;
      return (data || []).map(r => ({ trackId: r.track_id, plays: Number(r.plays) }));
    } catch (e) { console.warn('[charts] fetchTopTracks:', e.message); return []; }
  }

  async function fetchNewTracks(days = 30, limit = 50) {
    if (!client) init();
    try {
      const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
      const { data } = await client.from('track_plays').select('track_id, played_at')
        .gte('played_at', since).order('played_at', { ascending: true });
      const seen = new Set();
      const ordered = [];
      for (const row of data || []) {
        if (seen.has(row.track_id)) continue;
        seen.add(row.track_id);
        ordered.push({ trackId: row.track_id, firstPlayed: new Date(row.played_at).getTime() });
      }
      ordered.sort((a, b) => b.firstPlayed - a.firstPlayed);
      return ordered.slice(0, limit);
    } catch (e) { console.warn('[charts] fetchNewTracks:', e.message); return []; }
  }

  async function syncRecent(trackId) {
    if (!currentUser || !client) return;
    try {
      await client.from('play_history').insert({
        user_id: currentUser.id,
        track_id: String(trackId)
      });
    } catch (e) { console.warn('[sync] play_history:', e.message); }
  }

  async function syncClearHistory() {
    if (!currentUser || !client) return;
    try {
      await client.from('play_history').delete().eq('user_id', currentUser.id);
    } catch (e) { console.warn('[sync] clear history:', e.message); }
  }

  async function syncDislike(trackId, isDisliked) {
    return queuedSync(
      isDisliked ? 'dislike.add' : 'dislike.remove',
      trackId,
      async () => {
        if (isDisliked) await client.from('dislikes').upsert({ user_id: currentUser.id, track_id: trackId });
        else await client.from('dislikes').delete().match({ user_id: currentUser.id, track_id: trackId });
      }
    );
  }

  async function syncPlaylistCreate(pl) {
    return queuedSync('playlist.create', pl, async () => {
      await client.from('playlists').insert({
        id: pl.id, user_id: currentUser.id, name: pl.name,
        is_public: !!pl.isPublic,
        description: pl.description || '',
        cover_url: pl.coverUrl || ''
      });
    });
  }

  async function syncPlaylistUpdate(plId, fields) {
    return queuedSync('playlist.update', { plId, fields }, async () => {
      const patch = {};
      if ('name' in fields)        patch.name = fields.name;
      if ('description' in fields) patch.description = fields.description || '';
      if ('coverUrl' in fields)    patch.cover_url = fields.coverUrl || '';
      if ('isPublic' in fields)    patch.is_public = !!fields.isPublic;
      if (!Object.keys(patch).length) return;
      const { error } = await client.from('playlists').update(patch)
        .eq('id', plId).eq('user_id', currentUser.id);
      if (error) throw error;
    });
  }

  async function compressToBlob(file, size = 400) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        const c = document.createElement('canvas');
        c.width = size; c.height = size;
        const ctx = c.getContext('2d');
        const min = Math.min(img.width, img.height);
        ctx.drawImage(img, (img.width-min)/2, (img.height-min)/2, min, min, 0, 0, size, size);
        c.toBlob(b => b ? resolve(b) : reject(new Error('blob fail')), 'image/jpeg', 0.85);
      };
      img.onerror = reject;
      img.src = url;
    });
  }

  async function uploadPlaylistCover(playlistId, file) {
    if (!currentUser || !client) return null;
    try {
      const blob = await compressToBlob(file, 400);
      const path = `${currentUser.id}/${playlistId}-${Date.now()}.jpg`;
      const { error } = await client.storage.from('playlist-covers').upload(path, blob, {
        upsert: false, contentType: 'image/jpeg'
      });
      if (error) throw error;
      const { data } = client.storage.from('playlist-covers').getPublicUrl(path);
      return data.publicUrl;
    } catch (e) { console.warn('[upload] cover:', e.message); return null; }
  }

  /* ---------- Аватар ---------- */
  async function uploadAvatar(file) {
    if (!currentUser || !client) return null;
    try {
      /* Удаляем старый файл, если он в нашем bucket */
      const oldUrl = window.PocuStore.profile.get().avatarUrl;
      if (oldUrl && oldUrl.includes('/storage/v1/object/public/avatars/')) {
        const oldPath = oldUrl.split('/avatars/')[1]?.split('?')[0];
        if (oldPath) {
          try {
            await client.storage.from('avatars').remove([oldPath]);
          } catch (e) { console.warn('[avatar] remove old:', e.message); }
        }
      }

      const blob = await compressToBlob(file, 400);
      const path = `${currentUser.id}/avatar-${Date.now()}.jpg`;
      const { error } = await client.storage.from('avatars').upload(path, blob, {
        upsert: false, contentType: 'image/jpeg'
      });
      if (error) throw error;
      const { data } = client.storage.from('avatars').getPublicUrl(path);
      return data.publicUrl;
    } catch (e) {
      console.warn('[upload] avatar:', e.message);
      return null;
    }
  }

  async function deleteAvatar(url) {
    if (!currentUser || !client || !url) return;
    if (!url.includes('/storage/v1/object/public/avatars/')) return;
    const path = url.split('/avatars/')[1]?.split('?')[0];
    if (!path) return;
    try {
      await client.storage.from('avatars').remove([path]);
    } catch (e) { console.warn('[avatar] delete:', e.message); }
  }

  async function fetchPublicProfiles(query, limit = 20) {
    if (!client) init();
    const q = String(query || '').trim();
    if (!q) return [];
    try {
      const { data, error } = await client.from('profiles')
        .select('id, display_name, avatar_url')
        .eq('is_public', true)
        .ilike('display_name', `%${q}%`)
        .order('display_name', { ascending: true })
        .limit(Math.max(1, Math.min(50, Number(limit) || 20)));
      if (error) throw error;
      return (data || []).map(p => ({
        id: p.id, displayName: p.display_name || 'Без имени',
        avatarUrl: p.avatar_url || ''
      }));
    } catch (e) { console.warn('[search] public profiles:', e.message); return []; }
  }

  async function fetchPublicProfileById(id) {
    if (!client) init();
    if (!id) return null;
    try {
      const { data: profile, error } = await client.from('profiles')
        .select('id, display_name, avatar_url, is_public')
        .eq('id', id).maybeSingle();
      if (error) throw error;
      if (!profile || !profile.is_public) return null;
      const { data: playlists, error: playlistError } = await client.from('playlists')
        .select('id, name, description, cover_url, user_id, created_at, playlist_tracks(track_id, position)')
        .eq('user_id', id).eq('is_public', true)
        .order('created_at', { ascending: false }).limit(100);
      if (playlistError) throw playlistError;
      return {
        id: profile.id,
        displayName: profile.display_name || 'Без имени',
        avatarUrl: profile.avatar_url || '',
        playlists: (playlists || []).map(p => ({
          id: p.id, name: p.name, description: p.description || '',
          coverUrl: p.cover_url || '', authorId: p.user_id,
          authorName: profile.display_name || 'Без имени',
          trackIds: (p.playlist_tracks || []).sort((a,b) => a.position - b.position).map(t => t.track_id)
        }))
      };
    } catch (e) { console.warn('[profile] public profile:', e.message); return null; }
  }

  async function fetchCollaborativePlaylists() {
    if (!currentUser || !client) return [];
    try {
      const { data: memberships, error } = await client.from('playlist_collaborators')
        .select('playlist_id').eq('user_id', currentUser.id);
      if (error) throw error;
      const ids = (memberships || []).map(row => row.playlist_id);
      if (!ids.length) return [];
      const { data, error: playlistError } = await client.from('playlists')
        .select('id, name, description, cover_url, user_id, is_public, playlist_tracks(track_id, position)')
        .in('id', ids);
      if (playlistError) throw playlistError;
      return (data || []).map(p => ({
        id: p.id, name: p.name, isCollaborator: true,
        trackIds: (p.playlist_tracks || []).sort((a,b) => a.position - b.position).map(t => t.track_id)
      }));
    } catch (e) { console.warn('[playlist] collaborative playlists:', e.message); return []; }
  }

  async function fetchPlaylistCollaborators(playlistId) {
    if (!currentUser || !client) return [];
    try {
      const { data, error } = await client.from('playlist_collaborators')
        .select('user_id, role, created_at')
        .eq('playlist_id', playlistId);
      if (error) throw error;
      const ids = (data || []).map(row => row.user_id);
      let profiles = [];
      if (ids.length) {
        const { data: rows, error: profileError } = await client.from('profiles')
          .select('id, display_name, avatar_url, is_public').in('id', ids);
        if (profileError) throw profileError;
        profiles = rows || [];
      }
      const map = new Map(profiles.map(p => [p.id, p]));
      return (data || []).map(row => {
        const p = map.get(row.user_id);
        return { userId: row.user_id, role: row.role, displayName: p?.display_name || 'Пользователь', avatarUrl: p?.avatar_url || '' };
      });
    } catch (e) { console.warn('[playlist] collaborators:', e.message); return []; }
  }

  async function addPlaylistCollaborator(playlistId, userId) {
    if (!currentUser || !client || !playlistId || !userId) return { error: 'not_authenticated' };
    const { error } = await client.from('playlist_collaborators').insert({
      playlist_id: playlistId, user_id: userId, added_by: currentUser.id, role: 'editor'
    });
    if (error) return { error: error.message };
    return { success: true };
  }

  async function removePlaylistCollaborator(playlistId, userId) {
    if (!currentUser || !client || !playlistId || !userId) return { error: 'not_authenticated' };
    const { error } = await client.from('playlist_collaborators')
      .delete().eq('playlist_id', playlistId).eq('user_id', userId);
    if (error) return { error: error.message };
    return { success: true };
  }

  async function fetchPublicPlaylists(query, limit = 20) {
    if (!client) init();
    try {
      let authorIds = [];
      if (query) {
        try {
          const { data: profs } = await client.from('profiles')
            .select('id').ilike('display_name', `%${query}%`).limit(20);
          authorIds = (profs || []).map(p => p.id);
        } catch {}
      }
      let q = client.from('playlists')
        .select('id, name, description, cover_url, user_id, created_at, playlist_tracks(track_id, position)')
        .eq('is_public', true)
        .order('created_at', { ascending: false })
        .limit(limit);
      if (query) {
        const clauses = [`name.ilike.%${query}%`, `description.ilike.%${query}%`];
        if (authorIds.length) clauses.push(`user_id.in.(${authorIds.join(',')})`);
        q = q.or(clauses.join(','));
      }
      const { data, error } = await q;
      if (error) throw error;
      const rows = data || [];
      const userIds = [...new Set(rows.map(p => p.user_id))];
      let profMap = new Map();
      if (userIds.length) {
        try {
          const { data: profs } = await client.from('profiles').select('id, display_name').in('id', userIds);
          profMap = new Map((profs || []).map(p => [p.id, p.display_name || 'Аноним']));
        } catch {}
      }
      return rows.map(p => ({
        id: p.id, name: p.name,
        description: p.description || '',
        coverUrl: p.cover_url || '',
        authorId: p.user_id,
        authorName: profMap.get(p.user_id) || 'Аноним',
        trackIds: (p.playlist_tracks || []).sort((a,b)=>a.position-b.position).map(t => t.track_id)
      }));
    } catch (e) { console.warn('[fetch] public playlists:', e.message); return []; }
  }

  async function fetchPublicPlaylistById(id) {
    if (!client) init();
    try {
      const { data, error } = await client.from('playlists')
        .select('id, name, description, cover_url, user_id, created_at, is_public, playlist_tracks(track_id, position)')
        .eq('id', id).maybeSingle();
      if (error) throw error;
      if (!data) return null;
      let authorName = 'Аноним';
      try {
        const { data: prof } = await client.from('profiles')
          .select('display_name, is_public').eq('id', data.user_id).maybeSingle();
        if (prof?.is_public && prof.display_name) authorName = prof.display_name;
      } catch {}
      let isCollaborator = false;
      if (currentUser && currentUser.id !== data.user_id) {
        try {
          const { data: membership } = await client.from('playlist_collaborators')
            .select('user_id').eq('playlist_id', id).eq('user_id', currentUser.id).maybeSingle();
          isCollaborator = !!membership;
        } catch {}
      }
      return {
        id: data.id, name: data.name,
        description: data.description || '',
        coverUrl: data.cover_url || '',
        authorId: data.user_id,
        authorName,
        isPublic: !!data.is_public,
        isCollaborator,
        trackIds: (data.playlist_tracks || []).sort((a,b)=>a.position-b.position).map(t => t.track_id)
      };
    } catch (e) { console.warn('[fetch] public playlist:', e.message); return null; }
  }

  async function syncFavoritePlaylist(playlistId, isFav) {
    return queuedSync(
      isFav ? 'favorite.playlist.add' : 'favorite.playlist.remove',
      playlistId,
      async () => {
        if (isFav) {
          await client.from('favorite_playlists').upsert(
            { user_id: currentUser.id, playlist_id: playlistId },
            { onConflict: 'user_id,playlist_id' }
          );
        } else {
          await client.from('favorite_playlists').delete()
            .match({ user_id: currentUser.id, playlist_id: playlistId });
        }
      }
    );
  }

  async function fetchFavoritePlaylists() {
    if (!currentUser || !client) return [];
    try {
      const { data, error } = await client.from('favorite_playlists')
        .select('playlist_id').eq('user_id', currentUser.id);
      if (error) throw error;
      const ids = (data || []).map(r => r.playlist_id);
      if (!ids.length) return [];
      const { data: pls } = await client.from('playlists')
        .select('id, name, description, cover_url, user_id, playlist_tracks(track_id, position)')
        .in('id', ids);
      const userIds = [...new Set((pls || []).map(p => p.user_id))];
      let profMap = new Map();
      if (userIds.length) {
        try {
          const { data: profs } = await client.from('profiles').select('id, display_name').in('id', userIds);
          profMap = new Map((profs || []).map(p => [p.id, p.display_name || 'Аноним']));
        } catch {}
      }
      return (pls || []).map(p => ({
        id: p.id, name: p.name,
        description: p.description || '',
        coverUrl: p.cover_url || '',
        authorId: p.user_id,
        authorName: profMap.get(p.user_id) || 'Аноним',
        trackIds: (p.playlist_tracks || []).sort((a,b)=>a.position-b.position).map(t => t.track_id),
        cachedAt: Date.now()
      }));
    } catch (e) { console.warn('[fetch] favorite playlists:', e.message); return []; }
  }

  async function syncPlaylistRename(plId, name) {
    if (!currentUser || !client) return;
    try { await client.from('playlists').update({ name }).match({ id: plId, user_id: currentUser.id }); }
    catch (e) { console.warn('[sync] pl rename:', e.message); }
  }
  async function syncPlaylistDelete(plId) {
    return queuedSync('playlist.delete', plId, async () => {
      await client.from('playlists').delete().match({ id: plId, user_id: currentUser.id });
    });
  }
  async function syncPlaylistTrackAdd(plId, trackId) {
    return queuedSync('playlist.track.add', { plId, trackId }, async () => {
      const { data } = await client.from('playlist_tracks').select('position')
        .eq('playlist_id', plId).order('position', { ascending: false }).limit(1);
      const nextPos = data && data.length ? data[0].position + 1 : 0;
      const { error } = await client.from('playlist_tracks').insert({ playlist_id: plId, track_id: trackId, position: nextPos });
      if (error) throw error;
    });
  }
  async function syncPlaylistTrackRemove(plId, trackId) {
    return queuedSync('playlist.track.remove', { plId, trackId }, async () => {
      const { error } = await client.from('playlist_tracks').delete().match({ playlist_id: plId, track_id: trackId });
      if (error) throw error;
    });
  }

  function subscribePlaylistTracks(playlistId, onChange) {
    if (!client || !playlistId || typeof onChange !== 'function') return () => {};
    const channel = client.channel(`playlist-tracks-${playlistId}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'playlist_tracks',
        filter: `playlist_id=eq.${playlistId}`
      }, onChange)
      .subscribe();
    return () => { try { client.removeChannel(channel); } catch {} };
  }

  async function submitReport(trackId, reason, message) {
    if (!client) init();
    const user = getUser();
    if (!user) return { error: 'not_authenticated' };
    if (!client) return { error: 'failed' };

    // Предварительная проверка (триггер на сервере всё равно сработает)
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { data: existing } = await client
      .from('reports')
      .select('id')
      .eq('user_id', user.id)
      .eq('track_id', String(trackId))
      .gte('created_at', since)
      .limit(1);

    if (existing && existing.length) return { error: 'duplicate' };

    const { error } = await client
      .from('reports')
      .insert({
        user_id: user.id,
        track_id: String(trackId),
        reason: String(reason),
        message: String(message || '')
      });

    if (error) {
      if (/duplicate_report/i.test(error.message || '')) return { error: 'duplicate' };
      console.warn('[report] insert failed', error);
      return { error: 'failed', details: error };
    }
    return { ok: true };
  }

  return {
    init, signIn, signUp, signInWithPocuId, signOut, resetPassword, updatePassword, getUser,
    syncFavorite, syncFavoriteAlbum, syncFavoriteArtist, syncProfile, fetchProfile,
    fetchTopTracks, fetchNewTracks,
    syncPlaylistCreate, syncPlaylistRename, syncPlaylistDelete,
    syncPlaylistTrackAdd, syncPlaylistTrackRemove, subscribePlaylistTracks,
    syncPlaylistUpdate, uploadPlaylistCover,
    uploadAvatar, deleteAvatar,
    fetchPublicPlaylists, fetchPublicPlaylistById, fetchPublicProfiles, fetchPublicProfileById,
    fetchCollaborativePlaylists, fetchPlaylistCollaborators, addPlaylistCollaborator, removePlaylistCollaborator,
    syncFavoritePlaylist, fetchFavoritePlaylists,
    syncRecent, syncDislike, submitReport,
    startPlaybackSession, heartbeatPlaybackSession, pausePlaybackSession,
    resumePlaybackSession, finishPlaybackSession,
    syncClearHistory
  };
})();
