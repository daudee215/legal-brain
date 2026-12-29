-- Wakeel Pro: lets the off-site backup read the tables it copies (supabase/functions/backup-read).
-- This project does not give the service role table access by default, so the nightly backup got
-- "permission denied". Read-only: SELECT and nothing else. Safe to re-run; tables not created yet are skipped.
-- Keep the list in step with TABLES in scripts/backup/offsite-backup.mjs.
do $$
declare t text;
begin
  foreach t in array array['chambers','members','invites','chamber_data','chamber_billing',
                           'chamber_activity','status_links','user_private',
                           'user_private_data','payments','referral_codes','referral_credits','billing_settings','app_admins',
                           'ai_credits','shared_templates','library_submissions','feedback'] loop
    if to_regclass('public.' || t) is not null then
      execute format('grant select on table public.%I to service_role', t);
    end if;
  end loop;
end $$;
