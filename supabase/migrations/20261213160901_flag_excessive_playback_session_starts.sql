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
as $function$
declare
  v_existing public.playback_sessions%rowtype;
  v_recent_starts integer := 0;
  v_daily_starts integer := 0;
  v_start_flags text[] := '{}';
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

  select pg_catalog.count(*)::integer into v_recent_starts
  from public.playback_sessions
  where user_id = p_user_id
    and started_at >= pg_catalog.clock_timestamp() - interval '10 minutes';

  select pg_catalog.count(*)::integer into v_daily_starts
  from public.playback_sessions
  where user_id = p_user_id
    and started_at >= pg_catalog.clock_timestamp() - interval '24 hours';

  if v_recent_starts >= 30 then
    v_start_flags := pg_catalog.array_append(v_start_flags, 'high_session_start_rate');
  end if;
  if v_daily_starts >= 200 then
    v_start_flags := pg_catalog.array_append(v_start_flags, 'high_daily_session_starts');
  end if;

  update public.playback_sessions
  set status = 'interrupted',
      end_reason = 'replaced',
      ended_at = pg_catalog.clock_timestamp(),
      updated_at = pg_catalog.clock_timestamp()
  where user_id = p_user_id
    and status in ('playing', 'paused');

  insert into public.playback_sessions (
    id, user_id, track_id, duration_seconds, last_position_seconds,
    max_position_seconds, integrity_flags
  ) values (
    p_session_id, p_user_id, p_track_id, p_duration_seconds,
    p_position_seconds, p_position_seconds, v_start_flags
  );

  insert into public.playback_session_events (session_id, user_id, event_type, reason, details)
  values (p_session_id, p_user_id, 'started', null,
    pg_catalog.jsonb_build_object('recent_starts_10m', v_recent_starts + 1, 'daily_starts_24h', v_daily_starts + 1));

  if pg_catalog.cardinality(v_start_flags) > 0 then
    insert into public.playback_session_events (session_id, user_id, event_type, reason, details)
    values (p_session_id, p_user_id, 'risk_flagged', 'high_session_start_rate',
      pg_catalog.jsonb_build_object('risk_flags', v_start_flags,
        'recent_starts_10m', v_recent_starts + 1, 'daily_starts_24h', v_daily_starts + 1));
  end if;

  return p_session_id;
end;
$function$;
