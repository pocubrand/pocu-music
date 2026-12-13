create schema if not exists private;

revoke all on schema private from public, anon, authenticated;
grant usage on schema private to service_role;

create table if not exists private.stream_risk_cases (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  user_id uuid,
  track_id text not null,
  reason text not null,
  risk_score smallint not null default 50 check (risk_score between 0 and 100),
  status text not null default 'open' check (status in ('open','confirmed','cleared')),
  evidence jsonb not null default '{}'::jsonb,
  opened_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by text,
  review_reason text,
  unique (session_id, reason)
);

create index if not exists stream_risk_cases_status_opened_idx
  on private.stream_risk_cases (status, opened_at desc);
create index if not exists stream_risk_cases_user_opened_idx
  on private.stream_risk_cases (user_id, opened_at desc);
create index if not exists stream_risk_cases_track_opened_idx
  on private.stream_risk_cases (track_id, opened_at desc);

create table if not exists private.stream_risk_case_audit (
  id bigint generated always as identity primary key,
  case_id uuid not null references private.stream_risk_cases(id),
  action text not null check (action in ('opened','confirmed','cleared','note_added')),
  actor text not null,
  reason text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists stream_risk_case_audit_case_idx
  on private.stream_risk_case_audit (case_id, created_at);

revoke all on all tables in schema private from public, anon, authenticated;
grant select, insert, update on private.stream_risk_cases to service_role;
grant select, insert on private.stream_risk_case_audit to service_role;
revoke update, delete, truncate on private.stream_risk_case_audit from service_role;

create or replace function private.capture_stream_risk_flag()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_reason text;
  v_case_id uuid;
  v_score smallint;
begin
  if new.event_type <> 'risk_flagged' then
    return new;
  end if;

  v_reason := coalesce(nullif(new.reason, ''), 'unspecified_risk');
  v_score := case
    when v_reason in ('high_session_start_rate','high_daily_session_starts') then 65
    when v_reason ilike '%repeat%' then 55
    else 50
  end;

  insert into private.stream_risk_cases (
    session_id, user_id, track_id, reason, risk_score, evidence
  )
  select s.id, s.user_id, s.track_id, v_reason, v_score,
         jsonb_build_object(
           'event_id', new.id,
           'event_received_at', new.received_at,
           'event_details', new.details,
           'integrity_flags', s.integrity_flags
         )
  from public.playback_sessions s
  where s.id = new.session_id
  on conflict (session_id, reason) do update
    set evidence = private.stream_risk_cases.evidence || excluded.evidence,
        risk_score = greatest(private.stream_risk_cases.risk_score, excluded.risk_score)
  returning id into v_case_id;

  if v_case_id is not null then
    insert into private.stream_risk_case_audit(case_id, action, actor, reason, details)
    values (v_case_id, 'opened', 'system', v_reason,
      jsonb_build_object('source_event_id', new.id))
    on conflict do nothing;
  end if;

  return new;
end;
$function$;

revoke all on function private.capture_stream_risk_flag() from public, anon, authenticated, service_role;

drop trigger if exists trg_capture_stream_risk_flag on public.playback_session_events;
create trigger trg_capture_stream_risk_flag
after insert on public.playback_session_events
for each row execute function private.capture_stream_risk_flag();

insert into private.stream_risk_cases(session_id,user_id,track_id,reason,risk_score,evidence)
select s.id,s.user_id,s.track_id,coalesce(nullif(e.reason,''),'unspecified_risk'),
       case when e.reason in ('high_session_start_rate','high_daily_session_starts') then 65 else 50 end,
       jsonb_build_object('event_id',e.id,'event_received_at',e.received_at,'event_details',e.details,'integrity_flags',s.integrity_flags)
from public.playback_session_events e
join public.playback_sessions s on s.id=e.session_id
where e.event_type='risk_flagged'
on conflict(session_id,reason) do nothing;

insert into private.stream_risk_case_audit(case_id,action,actor,reason,details)
select c.id,'opened','system',c.reason,jsonb_build_object('backfilled',true)
from private.stream_risk_cases c
where not exists (select 1 from private.stream_risk_case_audit a where a.case_id=c.id and a.action='opened');
