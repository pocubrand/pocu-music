alter table public.profiles add column if not exists is_public boolean not null default false;
alter table public.profiles add column if not exists mix_covers jsonb not null default '{}'::jsonb;
alter table public.profiles drop constraint if exists profiles_mix_covers_object_check;
alter table public.profiles add constraint profiles_mix_covers_object_check check (jsonb_typeof(mix_covers) = 'object');
revoke select on table public.profiles from anon, authenticated;
grant select (id, display_name, avatar_url, is_public) on table public.profiles to anon, authenticated;
grant update (display_name, avatar_url, is_public, mix_covers) on table public.profiles to authenticated;
drop policy if exists "Public profile names read" on public.profiles;
drop policy if exists "Public profiles and own profile are readable" on public.profiles;
create policy "Public profiles and own profile are readable" on public.profiles for select to anon, authenticated using (is_public = true or id = (select auth.uid()));
create table if not exists public.playlist_collaborators (
 playlist_id uuid not null references public.playlists(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null default 'editor' check (role in ('editor')),
 added_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 primary key (playlist_id,user_id), check (user_id <> added_by)
);
alter table public.playlist_collaborators enable row level security;
grant select, insert, delete on public.playlist_collaborators to authenticated;
drop policy if exists "Collaborators can view memberships" on public.playlist_collaborators;
create policy "Collaborators can view memberships" on public.playlist_collaborators for select to authenticated using (user_id = (select auth.uid()) or exists (select 1 from public.playlists p where p.id = playlist_id and p.user_id = (select auth.uid())));
drop policy if exists "Playlist owners add collaborators" on public.playlist_collaborators;
create policy "Playlist owners add collaborators" on public.playlist_collaborators for insert to authenticated with check (added_by = (select auth.uid()) and exists (select 1 from public.playlists p where p.id = playlist_id and p.user_id = (select auth.uid())));
drop policy if exists "Owners remove collaborators" on public.playlist_collaborators;
create policy "Owners remove collaborators" on public.playlist_collaborators for delete to authenticated using (user_id = (select auth.uid()) or exists (select 1 from public.playlists p where p.id = playlist_id and p.user_id = (select auth.uid())));
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
create or replace function private.is_playlist_collaborator(p_playlist_id uuid) returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.playlist_collaborators pc where pc.playlist_id = p_playlist_id and pc.user_id = (select auth.uid())) $$;
revoke all on function private.is_playlist_collaborator(uuid) from public, anon;
grant execute on function private.is_playlist_collaborator(uuid) to authenticated;
drop policy if exists "Public playlists read" on public.playlists;
drop policy if exists "Public playlists and collaborators read" on public.playlists;
create policy "Public playlists and collaborators read" on public.playlists for select to anon, authenticated using (is_public = true or user_id = (select auth.uid()) or private.is_playlist_collaborator(id));
drop policy if exists "Collaborators can update playlist" on public.playlists;
create policy "Collaborators can update playlist" on public.playlists for update to authenticated using (private.is_playlist_collaborator(id)) with check (private.is_playlist_collaborator(id));
drop policy if exists "Public playlist_tracks read" on public.playlist_tracks;
drop policy if exists "Public playlist_tracks and collaborators read" on public.playlist_tracks;
create policy "Public playlist_tracks and collaborators read" on public.playlist_tracks for select to anon, authenticated using (exists (select 1 from public.playlists p where p.id = playlist_id and (p.is_public = true or p.user_id = (select auth.uid()) or private.is_playlist_collaborator(p.id))));
drop policy if exists "Collaborators manage playlist tracks" on public.playlist_tracks;
create policy "Collaborators manage playlist tracks" on public.playlist_tracks for all to authenticated using (private.is_playlist_collaborator(playlist_id)) with check (private.is_playlist_collaborator(playlist_id));
create index if not exists playlist_collaborators_user_id_idx on public.playlist_collaborators(user_id);
