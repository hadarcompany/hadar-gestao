# Task workflows

Install `worker.py` under `/opt/hadar-gestao/operations/workflows/`, and the service/timer units under `/etc/systemd/system/`. A root-only `config/<instance>.json` contains `url` (the instance's HTTPS `/api/workflows/worker`) and `secret` (its exclusive `WORKFLOW_WORKER_SECRET`, at least 32 characters). Keep credentials outside the repository and use a different secret for each instance. Never reuse social, Asaas or material credentials.

Validate an invocation before enabling `hadar-workflows@hadar.timer` or `hadar-workflows@insidermidia.timer`. Each run uses a local lock, bounded HTTP timeout and database idempotency. Logs contain counters only. The endpoint does not publish social media or create charges. Customer registration is processed only if an administrator enabled the separate Asaas customer setting.

The `workflow_settings` row `worker-health` records the last successful run. Existing task history and seeds are preserved; pausing a rule prevents new occurrences and reminders.

For Hadar materials on shared VPS storage, configure an isolated `hadar-materials` tenant and key, retain the existing `insider-materials` tenant/key, and include its root in the Hadar backup configuration's `extraLocalMediaDirectories`. Keep a validated Caddy fallback to existing social storage. Never overwrite the social media keys or routes.
