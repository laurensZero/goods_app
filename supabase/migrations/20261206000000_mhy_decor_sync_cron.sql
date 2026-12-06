-- ============================================================
-- 头像挂件 / 评论装扮目录：每日定时同步（pg_cron → pg_net → Edge Function）
--
-- 背景：supabase/config.toml 里的 `[functions.x] schedule` 不是 CLI 认识的键，
-- `supabase functions deploy` 不会把它注册成线上定时任务（CLI 会直接 WARN 忽略）。
-- 所以 sync-mhy-decor 从上线起只有手工调用过，mhy_decor_sync_state.last_run_at
-- 一直停在 2026-11-21（首次部署验证那次）。
--
-- 本迁移把「每天 UTC 01:30 = 北京 09:30」注册进 pg_cron，和 scan-mihoyo 那几个
-- 任务同一套做法（cron.schedule + net.http_get，函数 verify_jwt=false 无需鉴权头）。
--
-- 幂等：同名任务先 unschedule 再 schedule，可重复执行。
-- 时区：pg_cron 用 cron.timezone（默认 UTC）。
--
-- 校验：
--   SELECT jobid, jobname, schedule, active FROM cron.job WHERE jobname = 'mhy-decor-sync-daily';
--   SELECT status, return_message, start_time FROM cron.job_run_details ORDER BY start_time DESC LIMIT 5;
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'mhy-decor-sync-daily') THEN
    PERFORM cron.unschedule('mhy-decor-sync-daily');
  END IF;
END $$;

-- 同步要拉米游社 + HoYoLAB 两个源、upsert 全量清单、再补镜像最多 40 张图，
-- 远超过 pg_net 默认的 5s 超时，这里给到 150s（函数自身还有平台时长上限兜底）。
SELECT cron.schedule(
  'mhy-decor-sync-daily',
  '30 1 * * *',
  $job$
    SELECT net.http_get(
      url := 'https://zvqzicimowfqshgjsrri.supabase.co/functions/v1/sync-mhy-decor',
      timeout_milliseconds := 150000
    )
  $job$
);
