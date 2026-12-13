create or replace function public.pocu_admin_list_stream_risk_cases(
  p_status text default 'open',
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  id uuid,
  session_id uuid,
  user_id uuid,
  track_id text,
  reason text,
  risk_score smallint,
  status text,
  evidence jsonb,
  opened_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by text,
  review_reason text,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if p_status not in ('open','confirmed','cleared','all') then
    raise exception 'invalid_case_status';
  end if;

  return query
  select c.id,c.session_id,c.user_id,c.track_id,c.reason,c.risk_score,c.status,
         c.evidence,c.opened_at,c.reviewed_at,c.reviewed_by,c.review_reason,
         count(*) over()
  from private.stream_risk_cases c
  where p_status='all' or c.status=p_status
  order by c.risk_score desc,c.opened_at desc
  limit greatest(1,least(coalesce(p_limit,50),100))
  offset greatest(coalesce(p_offset,0),0);
end;
$function$;

create or replace function public.pocu_admin_review_stream_risk_case(
  p_case_id uuid,
  p_decision text,
  p_actor text,
  p_reason text
)
returns table (id uuid,status text,reviewed_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_reviewed_at timestamptz := pg_catalog.clock_timestamp();
begin
  if p_case_id is null
     or p_decision not in ('confirmed','cleared')
     or p_actor is null or pg_catalog.length(p_actor) > 160
     or p_reason is null or pg_catalog.length(pg_catalog.btrim(p_reason)) < 5
     or pg_catalog.length(p_reason) > 1000 then
    raise exception 'invalid_stream_risk_review';
  end if;

  update private.stream_risk_cases c
  set status=p_decision,
      reviewed_at=v_reviewed_at,
      reviewed_by=p_actor,
      review_reason=pg_catalog.btrim(p_reason)
  where c.id=p_case_id and c.status='open';

  if not found then
    raise exception 'stream_risk_case_not_open';
  end if;

  insert into private.stream_risk_case_audit(case_id,action,actor,reason,details,created_at)
  values(p_case_id,p_decision,p_actor,pg_catalog.btrim(p_reason),
         pg_catalog.jsonb_build_object('source','admin_review'),v_reviewed_at);

  return query select c.id,c.status,c.reviewed_at
  from private.stream_risk_cases c where c.id=p_case_id;
end;
$function$;

revoke all on function public.pocu_admin_list_stream_risk_cases(text,integer,integer) from public,anon,authenticated;
revoke all on function public.pocu_admin_review_stream_risk_case(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.pocu_admin_list_stream_risk_cases(text,integer,integer) to service_role;
grant execute on function public.pocu_admin_review_stream_risk_case(uuid,text,text,text) to service_role;

comment on function public.pocu_admin_list_stream_risk_cases(text,integer,integer) is
'Internal stream-risk case listing. Callable only by service_role; Edge Function enforces app_metadata.pocu_admin.';
comment on function public.pocu_admin_review_stream_risk_case(uuid,text,text,text) is
'Atomic admin review with append-only audit entry. Callable only by service_role; Edge Function verifies admin app_metadata.';
