alter table public.pocu_music_account_deletion_receipts
  drop column pocu_id_user_id,
  add column pocu_id_subject_hash text;

alter table public.pocu_music_account_deletion_receipts
  add constraint pocu_music_account_deletion_receipts_pkey
  primary key (pocu_id_subject_hash);

comment on column public.pocu_music_account_deletion_receipts.pocu_id_subject_hash is
  'Stable SHA-256 pseudonym of the external Pocu ID subject. Raw Pocu ID user UUID is not retained.';
