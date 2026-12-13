-- Pocu Music playback integrity and qualified-stream ledger.
-- Existing history/counters are preserved. Legacy rows are never promoted to qualified streams.

create table if not exists public.playback_sessions (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  track_id text not null check (char_length(track_id) between 1 and 160),
  duration_seconds integer not null check (duration_seconds between 1 and 14400),
  status text not null default 'playing'
    check (status in ('playing', 'paused', 'finished', 'interrupted')),
  started_at timestamptz not null default now(),
  last_heartbeat_at timestamptz not null default now(),
  last_position_seconds numeric(10,3) not null default 0,
  max_position_seconds numeric(10,3) not null default 0,
  credited_seconds numeric(10,3) not null default 0,
  integrity_flags text[] not null default '{}',
  end_reason text,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists playback_sessions_user_started_idx
  on public.playback_sessions (user_id, started_at desc);
create index if not exists playback_sessions_track_started_idx
  on public.playback_sessions (track_id, started_at desc);

create table if not exists public.playback_session_events (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.playback_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null check (event_type in ('started', 'paused', 'resumed', 'finished', 'interrupted')),
  reason text,
  received_at timestamptz not null default now(),
  details jsonb not null default '{}'::jsonb
);
create index if not exists playback_session_events_user_received_idx
  on public.playback_session_events (user_id, received_at desc);
create index if not exists playback_session_events_session_idx
  on public.playback_session_events (session_id, received_at);

create table if not exists public.qualified_streams (
  id bigint generated always as identity primary key,
  session_id uuid not null unique references public.playback_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  track_id text not null,
  listened_seconds integer not null check (listened_seconds >= 30),
  duration_seconds integer not null,
  status text not null check (status in ('accepted', 'review')),
  risk_flags text[] not null default '{}',
  policy_version text not null default 'pocu-stream-v1',
  payout_eligible boolean not null default false,
  qualified_at timestamptz not null default now()
);
create index if not exists qualified_streams_track_date_idx
  on public.qualified_streams (track_id, qualified_at desc);
create index if not exists qualified_streams_user_date_idx
  on public.qualified_streams (user_id, qualified_at desc);
comment on table public.qualified_streams is
  'Server-validated 30-second listening sessions. accepted means clean under the current technical policy; payout_eligible remains false until rights, artist identity and payout compliance are implemented.';

create table if not exists public.track_stream_stats (
  track_id text primary key,
  clean_streams bigint not null default 0 check (clean_streams >= 0),
  review_streams bigint not null default 0 check (review_streams >= 0),
  last_qualified_at timestamptz,
  updated_at timestamptz not null default now()
);
comment on table public.track_stream_stats is
  'Private aggregate of server-validated streams. clean_streams excludes streams held for review.';

alter table public.playback_sessions enable row level security;
alter table public.playback_session_events enable row level security;
alter table public.qualified_streams enable row level security;
alter table public.track_stream_stats enable row level security;

revoke all on public.playback_sessions from anon, authenticated;
revoke all on public.playback_session_events from anon, authenticated;
revoke all on public.qualified_streams from anon, authenticated;
revoke all on public.track_stream_stats from anon, authenticated;
grant all on public.playback_sessions to service_role;
grant all on public.playback_session_events to service_role;
grant all on public.qualified_streams to service_role;
grant all on public.track_stream_stats to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Clients may read their own recommendation counters but can no longer mint or edit them.
drop policy if exists "Users can CRUD their own skip stats." on public.skip_stats;
create policy "Users can read their own skip stats"
  on public.skip_stats for select to authenticated
  using ((select auth.uid()) = user_id);

-- Public charts may read track_plays, but only the trusted server may insert rows.
drop policy if exists "Users insert own plays" on public.track_plays;
revoke insert, update, delete on public.track_plays from anon, authenticated;

create or replace function public.pocu_start_playback_session(
  p_session_id uuid,
  p_user_id uuid,
  p_track_id text,
  p_duration_seconds integer,
  p_position_seconds numeric default 0
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.playback_sessions%rowtype;
begin
  if p_session_id is null or p_user_id is null
     or p_track_id is null or char_length(p_track_id) not between 1 and 160
     or p_duration_seconds is null or p_duration_seconds not between 1 and 14400
     or p_position_seconds is null or p_position_seconds < 0
     or p_position_seconds > p_duration_seconds then
    raise exception 'invalid_playback_session';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text, 0));

  select * into v_existing
  from public.playback_sessions
  where id = p_session_id;

  if found then
    if v_existing.user_id <> p_user_id or v_existing.track_id <> p_track_id then
      raise exception 'playback_session_conflict';
    end if;
    return p_session_id;
  end if;

  update public.playback_sessions
  set status = 'interrupted',
      end_reason = 'replaced',
      ended_at = pg_catalog.clock_timestamp(),
      updated_at = pg_catalog.clock_timestamp()
  where user_id = p_user_id
    and status in ('playing', 'paused');

  insert into public.playback_sessions (
    id, user_id, track_id, duration_seconds, last_position_seconds, max_position_seconds
  ) values (
    p_session_id, p_user_id, p_track_id, p_duration_seconds,
    p_position_seconds, p_position_seconds
  );

  insert into public.playback_session_events (session_id, user_id, event_type)
  values (p_session_id, p_user_id, 'started');

  return p_session_id;
end;
$$;

create or replace function public.pocu_update_playback_session(
  p_session_id uuid,
  p_user_id uuid,
  p_action text,
  p_position_seconds numeric,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.playback_sessions%rowtype;
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_elapsed numeric(10,3) := 0;
  v_position_delta numeric(10,3) := 0;
  v_credit numeric(10,3) := 0;
  v_flags text[] := '{}';
  v_repeat_count integer := 0;
  v_daily_count integer := 0;
  v_stream_status text;
  v_listened integer;
  v_qualified boolean := false;
  v_reason text;
begin
  if p_session_id is null or p_user_id is null
     or p_action not in ('heartbeat', 'pause', 'resume', 'finish')
     or p_position_seconds is null or p_position_seconds < 0 then
    raise exception 'invalid_playback_event';
  end if;

  select * into v_session
  from public.playback_sessions
  where id = p_session_id and user_id = p_user_id
  for update;

  if not found then
    raise exception 'playback_session_not_found';
  end if;

  if p_position_seconds > v_session.duration_seconds + 5 then
    raise exception 'invalid_playback_position';
  end if;

  if v_session.status = 'finished' or v_session.status = 'interrupted' then
    select status into v_stream_status
    from public.qualified_streams
    where session_id = p_session_id;
    return pg_catalog.jsonb_build_object(
      'session_id', p_session_id,
      'status', v_session.status,
      'qualified', v_stream_status is not null,
      'stream_status', v_stream_status,
      'listened_seconds', pg_catalog.floor(v_session.credited_seconds)
    );
  end if;

  if p_action = 'resume' then
    if v_session.status <> 'paused' then
      return pg_catalog.jsonb_build_object('session_id', p_session_id, 'status', v_session.status);
    end if;
    update public.playback_sessions
    set status = 'playing',
        last_heartbeat_at = v_now,
        last_position_seconds = p_position_seconds,
        max_position_seconds = greatest(max_position_seconds, p_position_seconds),
        updated_at = v_now
    where id = p_session_id;
    insert into public.playback_session_events (session_id, user_id, event_type)
    values (p_session_id, p_user_id, 'resumed');
    return pg_catalog.jsonb_build_object('session_id', p_session_id, 'status', 'playing');
  end if;

  if v_session.status = 'paused' then
    if p_action = 'pause' then
      return pg_catalog.jsonb_build_object('session_id', p_session_id, 'status', 'paused');
    end if;
    -- Finishing a paused session does not accrue the paused wall-clock interval.
    v_elapsed := 0;
  else
    v_elapsed := greatest(
      0,
      extract(epoch from (v_now - v_session.last_heartbeat_at))
    );
  end if;

  v_position_delta := p_position_seconds - v_session.last_position_seconds;

  if v_session.status = 'playing' and v_elapsed > 0 then
    if v_elapsed > 90 then
      v_flags := pg_catalog.array_append(v_flags, 'heartbeat_gap');
    end if;

    if v_position_delta < -1 then
      v_flags := pg_catalog.array_append(v_flags, 'position_rewind');
    elsif v_position_delta > (v_elapsed * 2.5 + 3) then
      v_flags := pg_catalog.array_append(v_flags, 'position_jump');
    elsif v_position_delta >= 0.5 then
      v_credit := least(v_elapsed, 30);
    elsif v_elapsed >= 8 then
      v_flags := pg_catalog.array_append(v_flags, 'no_media_progress');
    end if;

    if v_elapsed > 180 then
      v_credit := 0;
      v_flags := pg_catalog.array_append(v_flags, 'long_heartbeat_gap');
    end if;
  end if;

  v_flags := (
    select coalesce(pg_catalog.array_agg(distinct flag), '{}'::text[])
    from pg_catalog.unnest(v_session.integrity_flags || v_flags) as flag
  );

  update public.playback_sessions
  set credited_seconds = credited_seconds + v_credit,
      last_heartbeat_at = v_now,
      last_position_seconds = p_position_seconds,
      max_position_seconds = greatest(max_position_seconds, p_position_seconds),
      integrity_flags = v_flags,
      status = case when p_action = 'pause' then 'paused' else status end,
      updated_at = v_now
  where id = p_session_id
  returning * into v_session;

  if p_action = 'pause' then
    insert into public.playback_session_events (session_id, user_id, event_type)
    values (p_session_id, p_user_id, 'paused');
    return pg_catalog.jsonb_build_object(
      'session_id', p_session_id,
      'status', 'paused',
      'listened_seconds', pg_catalog.floor(v_session.credited_seconds)
    );
  end if;

  if p_action = 'heartbeat' then
    return pg_catalog.jsonb_build_object(
      'session_id', p_session_id,
      'status', v_session.status,
      'listened_seconds', pg_catalog.floor(v_session.credited_seconds)
    );
  end if;

  v_reason := case
    when p_reason in ('ended', 'skip', 'crossfade', 'replaced', 'error', 'page_exit') then p_reason
    else 'unknown'
  end;

  update public.playback_sessions
  set status = 'finished',
      end_reason = v_reason,
      ended_at = v_now,
      updated_at = v_now
  where id = p_session_id
  returning * into v_session;

  v_listened := pg_catalog.floor(v_session.credited_seconds);
  v_qualified := (
    v_listened >= 30
    and v_session.max_position_seconds >= 30
    and v_session.duration_seconds >= 30
  );

  if v_qualified then
    select pg_catalog.count(*)::integer into v_repeat_count
    from public.qualified_streams
    where user_id = p_user_id
      and track_id = v_session.track_id
      and qualified_at >= v_now - interval '24 hours';

    select pg_catalog.count(*)::integer into v_daily_count
    from public.qualified_streams
    where user_id = p_user_id
      and qualified_at >= v_now - interval '24 hours';

    if v_repeat_count >= 20 then
      v_flags := pg_catalog.array_append(v_flags, 'high_track_repeat_volume');
    end if;
    if v_daily_count >= 100 then
      v_flags := pg_catalog.array_append(v_flags, 'high_daily_stream_volume');
    end if;

    v_flags := (
      select coalesce(pg_catalog.array_agg(distinct flag), '{}'::text[])
      from pg_catalog.unnest(v_flags) as flag
    );
    v_stream_status := case when pg_catalog.cardinality(v_flags) = 0 then 'accepted' else 'review' end;

    insert into public.qualified_streams (
      session_id, user_id, track_id, listened_seconds, duration_seconds,
      status, risk_flags, payout_eligible, qualified_at
    ) values (
      p_session_id, p_user_id, v_session.track_id, v_listened, v_session.duration_seconds,
      v_stream_status, v_flags, false, v_now
    )
    on conflict (session_id) do nothing;

    insert into public.track_stream_stats (track_id, clean_streams, review_streams, last_qualified_at, updated_at)
    values (
      v_session.track_id,
      case when v_stream_status = 'accepted' then 1 else 0 end,
      case when v_stream_status = 'review' then 1 else 0 end,
      v_now,
      v_now
    )
    on conflict (track_id) do update set
      clean_streams = public.track_stream_stats.clean_streams +
        case when excluded.clean_streams > 0 then 1 else 0 end,
      review_streams = public.track_stream_stats.review_streams +
        case when excluded.review_streams > 0 then 1 else 0 end,
      last_qualified_at = excluded.last_qualified_at,
      updated_at = excluded.updated_at;

    if v_stream_status = 'accepted' then
      insert into public.track_plays (user_id, track_id, played_at)
      values (p_user_id, v_session.track_id, v_now);
    end if;
  end if;

  -- Recommendation counters remain separate from the payout-oriented clean-stream ledger.
  insert into public.skip_stats (user_id, track_id, plays, skips, complete, last_play)
  values (
    p_user_id,
    v_session.track_id,
    case when v_qualified then 1 else 0 end,
    case when v_reason = 'skip' and v_listened < 30 then 1 else 0 end,
    case
      when v_reason in ('ended', 'crossfade')
       and v_session.max_position_seconds >= v_session.duration_seconds * 0.9
       and v_listened >= least(30, v_session.duration_seconds * 0.8)
      then 1 else 0
    end,
    case when v_qualified then v_now else null end
  )
  on conflict (user_id, track_id) do update set
    plays = coalesce(public.skip_stats.plays, 0) + excluded.plays,
    skips = coalesce(public.skip_stats.skips, 0) + excluded.skips,
    complete = coalesce(public.skip_stats.complete, 0) + excluded.complete,
    last_play = case when excluded.plays > 0 then excluded.last_play else public.skip_stats.last_play end;

  insert into public.playback_session_events (session_id, user_id, event_type, reason, details)
  values (
    p_session_id, p_user_id, 'finished', v_reason,
    pg_catalog.jsonb_build_object(
      'listened_seconds', v_listened,
      'qualified', v_qualified,
      'stream_status', v_stream_status,
      'risk_flags', v_flags
    )
  );

  return pg_catalog.jsonb_build_object(
    'session_id', p_session_id,
    'status', 'finished',
    'listened_seconds', v_listened,
    'qualified', v_qualified,
    'stream_status', v_stream_status,
    'risk_flags', v_flags
  );
end;
$$;

revoke all on function public.pocu_start_playback_session(uuid, uuid, text, integer, numeric) from public, anon, authenticated;
revoke all on function public.pocu_update_playback_session(uuid, uuid, text, numeric, text) from public, anon, authenticated;
grant execute on function public.pocu_start_playback_session(uuid, uuid, text, integer, numeric) to service_role;
grant execute on function public.pocu_update_playback_session(uuid, uuid, text, numeric, text) to service_role;
