-- "Accepted" was too easy to confuse with fraud-cleared streams.
-- Reclassify as provisional: qualified technically, not approved for royalties.
alter table public.qualified_streams
  drop constraint if exists qualified_streams_status_check;

update public.qualified_streams
set status = 'provisional'
where status = 'accepted';

alter table public.qualified_streams
  add constraint qualified_streams_status_check
  check (status in ('provisional', 'review'));

alter table public.track_stream_stats
  drop constraint if exists track_stream_stats_clean_streams_check;

alter table public.track_stream_stats
  rename column clean_streams to provisional_streams;

alter table public.track_stream_stats
  add constraint track_stream_stats_provisional_streams_check
  check (provisional_streams >= 0);

do $$
declare
  v_definition text;
begin
  v_definition := pg_catalog.pg_get_functiondef(
    'public.pocu_update_playback_session(uuid,uuid,text,numeric,text)'::regprocedure
  );
  v_definition := pg_catalog.replace(v_definition, 'clean_streams', 'provisional_streams');
  v_definition := pg_catalog.replace(v_definition, '''accepted''', '''provisional''');
  execute v_definition;
end;
$$;

comment on table public.qualified_streams is
'Server-validated sessions with at least 30 credited seconds. provisional means threshold and current automated checks passed; it is not a fraud clearance or payout approval. review means held for manual or further automated review. payout_eligible remains false until rights, artist identity, territory, tax and payout compliance are implemented.';

comment on column public.qualified_streams.payout_eligible is
'Always false in the current product. Do not enable until a separate royalty policy and rights/compliance review are implemented.';

comment on column public.track_stream_stats.provisional_streams is
'Aggregate count of technically qualified streams not currently held for review. Not a royalty-approved count.';
