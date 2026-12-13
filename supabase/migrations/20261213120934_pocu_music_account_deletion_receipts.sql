create table if not exists public.pocu_music_account_deletion_receipts (
  pocu_id_user_id uuid primary key,
  request_id uuid not null unique,
  music_user_id uuid,
  status text not null default 'processing'
    check (status in ('processing', 'completed', 'failed')),
  failure_code text,
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);

alter table public.pocu_music_account_deletion_receipts enable row level security;
revoke all on table public.pocu_music_account_deletion_receipts from public, anon, authenticated;
grant select, insert, update, delete on table public.pocu_music_account_deletion_receipts to service_role;

comment on table public.pocu_music_account_deletion_receipts is
  'Operational receipts for signed Pocu ID account deletion handshakes. Contains identifiers only; never exposed to client roles.';
