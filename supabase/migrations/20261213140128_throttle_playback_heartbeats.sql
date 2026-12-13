-- Throttle heartbeat abuse without letting fast requests reset the accounting clock.
do $$
declare
  v_definition text;
  v_anchor text := '  if p_position_seconds > v_session.duration_seconds + 5 then';
  v_guard text := '  if p_action = ''heartbeat'' and v_now - v_session.last_heartbeat_at < interval ''3 seconds'' then
    return pg_catalog.jsonb_build_object(
      ''session_id'', p_session_id,
      ''status'', v_session.status,
      ''listened_seconds'', pg_catalog.floor(v_session.credited_seconds),
      ''throttled'', true
    );
  end if;

';
begin
  v_definition := pg_catalog.pg_get_functiondef(
    'public.pocu_update_playback_session(uuid,uuid,text,numeric,text)'::regprocedure
  );
  if pg_catalog.strpos(v_definition, v_guard) > 0 then
    raise notice 'Heartbeat throttle already installed';
    return;
  end if;
  if pg_catalog.strpos(v_definition, v_anchor) = 0 then
    raise exception 'Expected playback validation anchor not found; no changes applied';
  end if;
  v_definition := pg_catalog.replace(v_definition, v_anchor, v_guard || v_anchor);
  execute v_definition;
end;
$$;