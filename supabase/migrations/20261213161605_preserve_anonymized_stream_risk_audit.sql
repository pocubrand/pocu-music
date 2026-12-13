create unique index if not exists stream_risk_case_audit_one_opened_idx
  on private.stream_risk_case_audit(case_id)
  where action='opened';

alter table private.stream_risk_cases
  add constraint stream_risk_cases_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete set null;