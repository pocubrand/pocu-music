create or replace function public.pocu_music_lookup_pocu_id_identity(p_pocu_id_user_id uuid)
returns table (music_user_id uuid)
language sql
security definer
set search_path = ''
as $$
  select i.user_id
  from auth.identities as i
  where i.provider = 'custom:pocu-id'
    and i.identity_data ->> 'sub' = p_pocu_id_user_id::text;
$$;

revoke all on function public.pocu_music_lookup_pocu_id_identity(uuid) from public, anon, authenticated;
grant execute on function public.pocu_music_lookup_pocu_id_identity(uuid) to service_role;

create or replace function public.pocu_music_owned_storage_objects(p_user_id uuid)
returns table (bucket_id text, object_name text)
language sql
security definer
set search_path = ''
as $$
  select o.bucket_id, o.name
  from storage.objects as o
  where o.owner_id = p_user_id::text
     or o.owner = p_user_id;
$$;

revoke all on function public.pocu_music_owned_storage_objects(uuid) from public, anon, authenticated;
grant execute on function public.pocu_music_owned_storage_objects(uuid) to service_role;
