# deploy/

Server configuration for the Admin Panel and API track of Release 1 (D30, ADR-010): systemd units,
nginx, environment templates and operations scripts. Start with
[`docs/release-1/DEPLOYMENT_AND_ROLLBACK_GUIDE.md`](../docs/release-1/DEPLOYMENT_AND_ROLLBACK_GUIDE.md).

- **No secrets live here.** Real environment files are created on the server under `/etc/lpe/<env>/`.
- **Production is not approved.** `deploy/nginx/production/` and every script's production mode need
  explicit founder approval (`LPE_PRODUCTION_APPROVED=yes` plus a typed confirmation).
- The customer website (repository root) and the mobile app are not deployed by anything here.
