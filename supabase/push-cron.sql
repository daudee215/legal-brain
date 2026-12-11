-- Wakeel Pro: run the push-reminders Edge Function every half hour (pg_cron + pg_net, both already enabled).
-- TEMPLATE: __FUNCTION_URL__ and __PUSH_CRON_TOKEN__ are filled in when it is run (scripts/push/schedule.mjs) and the
-- filled-in copy is never saved: the token must not be committed to this public repository.
-- The job's command, token included, is stored in cron.job, which only the database owner can read.

select cron.unschedule(jobid) from cron.job where jobname = 'push-reminders';

select cron.schedule(
  'push-reminders',
  '7,37 * * * *',
  $job$
  select net.http_post(
    url := '__FUNCTION_URL__',
    headers := jsonb_build_object('content-type', 'application/json', 'x-push-token', '__PUSH_CRON_TOKEN__'),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $job$
);
