alter table public.playback_session_events
  drop constraint playback_session_events_event_type_check;
alter table public.playback_session_events
  add constraint playback_session_events_event_type_check
  check (event_type = any (array['started','paused','resumed','finished','interrupted','risk_flagged']::text[]));