-- Harden playback accounting against client-side seeks and concurrent session races.
-- Keep the deployed function definition and repository migration history in sync.

do $$
declare
  v_definition text;
  v_lock text := 'perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text, 0));';
  v_anchor text := '  select * into v_session' || pg_catalog.chr(10) || '  from public.playback_sessions';
begin
  v_definition := pg_catalog.pg_get_functiondef(
    'public.pocu_update_playback_session(uuid,uuid,text,numeric,text)'::regprocedure
  );

  if pg_catalog.strpos(v_definition, 'v_credit := least(v_elapsed, 30);') = 0 then
    raise exception 'Expected playback credit expression not found; refusing partial migration';
  end if;

  v_definition := pg_catalog.replace(
    v_definition,
    'v_credit := least(v_elapsed, 30);',
    'v_credit := least(v_elapsed, v_position_delta, 30);'
  );

  if pg_catalog.strpos(v_definition, v_lock) = 0 then
    if pg_catalog.strpos(v_definition, v_anchor) = 0 then
      raise exception 'Expected session lookup not found; refusing to add concurrency lock';
    end if;
    v_definition := pg_catalog.replace(v_definition, v_anchor, '  ' || v_lock || pg_catalog.chr(10) || pg_catalog.chr(10) || v_anchor);
  end if;

  v_definition := pg_catalog.replace(v_definition, 'v_repeat_count >= 20', 'v_repeat_count >= 5');
  v_definition := pg_catalog.replace(v_definition, 'v_daily_count >= 100', 'v_daily_count >= 50');

  execute v_definition;
end;
$$;
