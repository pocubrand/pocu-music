-- Publish playlist track changes so owners and collaborators see updates live.
alter table public.playlist_tracks replica identity full;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'playlist_tracks'
  ) then
    alter publication supabase_realtime add table public.playlist_tracks;
  end if;
end
$$;
