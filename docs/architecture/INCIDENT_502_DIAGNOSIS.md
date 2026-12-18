# Production 502: read-only diagnosis and proposed fix (D14)

**Date:** 2026-12-18
**Authority:** founder decision D14 (2026-12-18): "I authorize read-only diagnosis of the reported 502 outage. Identify the root cause, affected services, logs and recommended fix. Do not restart, modify, redeploy or change production configuration without presenting the proposed fix and rollback plan for approval."
**Status:** **Diagnosis from outside the server is complete. Server-side confirmation is pending** (needs SSH access). **The fix is NOT applied:** it awaits founder approval at gate G0.
**Builds on:** `docs/launch/INCIDENT_2026-12-16_502.md` on branch `launching-soon` (the original incident record, 2026-12-16).

## 1. What was done, and what was not

| Done (read-only) | Not done |
|---|---|
| DNS lookups for the apex and `www` | No SSH login, no access to server files, logs or processes |
| HTTPS `GET` on 9 paths plus `www/`, and `HEAD` on `/` | No `POST` and no form submission |
| Reading the response headers and body of the error page | No restart, reload, deploy or configuration change |
| TLS certificate inspection (`openssl s_client`) | No port scanning |
| Reading the repository's start scripts and incident doc (local scratch copy) | No database access |

## 2. Evidence (2026-12-18, about 10:21 UTC)

| # | Check | Result |
|---|---|---|
| E1 | DNS | `lastpromiseevents.com` and `www.lastpromiseevents.com` both resolve to `168.231.125.243` |
| E2 | `GET` `/`, `/services`, `/contact`, `/robots.txt`, `/sitemap.xml`, `/favicon.ico`, `/api/enquiries`, `/admin/login`, `/api/v1/categories` | **All `502`**, in **0.74–2.12 s** |
| E3 | `GET https://www.lastpromiseevents.com/` | `502` |
| E4 | `GET http://lastpromiseevents.com/` | `301` to `https://lastpromiseevents.com/` |
| E5 | Response headers | `HTTP/1.1 502 Bad Gateway`, `Server: nginx/1.24.0 (Ubuntu)`, `Content-Type: text/html`, `Content-Length: 166` |
| E6 | Response body | The **stock nginx 502 page** (no application markup) |
| E7 | TLS | Let's Encrypt `YE2`, CN `lastpromiseevents.com`, SAN apex and `www`, valid **2026-12-03 → 2027-03-03** |
| E8 | Compared with 2026-12-16 | Identical symptoms. **The outage has lasted at least 2 days.** |

## 3. Root cause

**Confirmed from outside:** nginx is running, TLS and DNS are healthy, the HTTP→HTTPS redirect works, and nginx proxies every path (including static files) to an upstream that **fails immediately**. The response times are below one round-trip-plus-timeout; a hung upstream would give a `504` after about 60 s. This is the signature of **connection refused**: nothing is listening at nginx's `proxy_pass` address.

**Most likely root cause (to be confirmed server-side):** the Node.js (Next.js) application process is not running. Ranked hypotheses, carried over from the 2026-12-16 record and still consistent with today's evidence:

| # | Hypothesis | Supporting evidence | Confirm with (§4) |
|---|---|---|---|
| **H1** | **The process is not running.** It was started by hand with no systemd or PM2 unit, so it ended on logout, crash or reboot. | No unit or deploy tooling exists in the repo; the 502 persists for days with no self-recovery | steps 2, 3, 4 |
| H2 | **Port mismatch.** The app listens on a port other than the `proxy_pass` port. On `launching-soon`, `npm start` runs `scripts/run-next.mjs`, which takes the port from `PORT` or from `NEXT_PUBLIC_SITE_URL` in `.env`, and otherwise defaults to 3000. With `.env` missing, the port could have changed. | The owner reported `.env` missing on the server | steps 1, 2, 5 |
| H3 | **Crash on start.** Possible causes: no `.next` build, Node < 22.6 (required by `engines`; `run-next.mjs` uses `util.parseEnv`), or a start-up exception. | Unknown | steps 5, 6 |
| H4 | **Wrong upstream address**, e.g. `localhost` resolving to `::1` while the app listens on IPv4 only | Unknown | step 1 |

**Not the cause:** DNS, TLS, nginx availability, or the database. A missing `DATABASE_URL` gives `503` on the data routes, not `502` on every path.

**Unknown, and important:** **which commit is deployed.** `main` (`eb422d5`) uses `next start`; `launching-soon` (`38a298f`) uses `node scripts/run-next.mjs start` and includes the marketplace migration. The fix must **restore the currently deployed commit**. It must not deploy `launching-soon` (founder D1/D5: no deploy without approval, and the migration state must be verified first).

## 4. Affected services

| Service | Affected? | Effect |
|---|---|---|
| Public website (apex + `www`): every page and static asset | **Yes, down** | Total loss of the marketing site. SEO crawl errors grow while it stays down. |
| Enquiry form `/api/enquiries` | **Yes, down** | **No enquiries can be received**, which is direct revenue loss |
| Admin `/admin` (enquiry management) | **Yes, down** | Staff cannot review leads |
| `/api/v1/*` (mobile backend, if deployed) | Yes, down | The mobile app has no backend. No public app release is known. |
| nginx, TLS, DNS | Healthy | — |
| PostgreSQL | Unknown | Not observable from outside |

## 5. Read-only server-side diagnosis (needs SSH access; owner runs it or grants access)

These commands change nothing. Commands that could reveal secrets print **key names only**.

```sh
# 1. nginx upstream and error reason
sudo nginx -T 2>/dev/null | grep -nE 'server_name|listen|proxy_pass|upstream'
sudo tail -n 50 /var/log/nginx/error.log
#   "connect() failed (111: Connection refused)"  → H1/H2
#   "upstream prematurely closed connection"     → H3
#   "[::1]:PORT failed"                          → H4
# 2. Listening sockets
sudo ss -ltnp | grep -E 'node|:3000|:3001|:8080'
# 3. Process supervision
ps -eo pid,etime,cmd | grep -E '[n]ode|[n]ext'; pm2 ls 2>/dev/null
systemctl list-units --type=service --all | grep -iE 'node|next|pm2|lastpromise'
# 4. Reboot / OOM
uptime; last reboot | head -3; sudo dmesg -T | grep -iE 'out of memory|killed process' | tail -5
# 5. Deployed checkout (path to be supplied by the owner)
cd <deploy-path>; git log -1 --oneline; git status --short | head
node -v; npm -v; ls -la .env* 2>&1
test -f .next/BUILD_ID && echo "build: $(cat .next/BUILD_ID)" || echo "NO BUILD"
grep -E '^(PORT|NEXT_PUBLIC_SITE_URL)=' .env 2>/dev/null
grep -oE '^[A-Z_]+=' .env 2>/dev/null | tr -d '='        # key names only
# 6. App logs
journalctl -u <service> -n 100 --no-pager 2>/dev/null; pm2 logs --lines 100 --nostream 2>/dev/null
# 7. Upstream answer, locally
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:<proxy_pass-port>/
# 8. DB migration state (read-only, founder D5)
npx prisma migrate status
```

The output of steps 1, 2, 3 and 5 is enough to confirm H1–H4.

## 6. Proposed fix: FOR APPROVAL (G0). Not executed.

The fix is minimal: restore service on the **currently deployed commit**, with no code change, no new deploy and no migration.

| Step | Action | Condition |
|---|---|---|
| 0 | **Backups first:** `cp -a <deploy-path>/.next{,.bak}` (if present); `sudo cp /etc/nginx/sites-available/<site>{,.bak}`; record `git log -1`. | Always |
| 1 | **Restore `.env`** from the owner's secret store, not invented. Keep the existing key names; escape `$` in `ADMIN_PASSWORD_HASH` as `\$`; set `PORT` to the `proxy_pass` port; set `NEXT_PUBLIC_SITE_URL=https://lastpromiseevents.com`. Then `chmod 600 .env`. | If missing (H2/H3) |
| 2 | **Build the same commit:** `npm ci && npm run build`. `build` runs `prisma generate`, which makes no DB change. | If `.next` is missing or stale (H3) |
| 3 | **Supervise the process:** a systemd unit `lastpromise-web.service` (`User=<deploy-user>`, `WorkingDirectory=<deploy-path>`, `ExecStart=/usr/bin/npm start`, `Restart=always`, `RestartSec=5`, `Environment=NODE_ENV=production`), then `systemctl daemon-reload && systemctl enable --now lastpromise-web`. | Always (H1) |
| 4 | **Fix the upstream address:** `proxy_pass http://127.0.0.1:<PORT>;`, then `nginx -t && systemctl reload nginx`. | Only if H4 |
| — | **No migration.** If step 8 of §5 shows a pending migration, stop and report; it needs a separate approval plus a verified backup (D5). | — |

**Verification after the fix:**
- `curl 127.0.0.1:<PORT>/` returns 200.
- The public paths in E2 return 200.
- The CSP and HSTS headers are present.
- An empty `POST /api/enquiries` returns a 4xx (not 502 or 503).
- The site survives `systemctl restart`.
- One test enquiry appears in `/admin`.
- `error.log` stays clean for 15 minutes.

## 7. Rollback plan

| Change | Rollback |
|---|---|
| systemd unit | `systemctl disable --now lastpromise-web`, then remove the unit file. This returns to today's state, so nothing gets worse. |
| Build | `rm -rf .next && mv .next.bak .next`, then restart the service |
| `.env` | Restore the previous file (if one existed) from the step-0 copy |
| nginx | `cp <site>.bak <site> && nginx -t && systemctl reload nginx` |
| Code | None: no code change is part of this fix |
| Database | None: no DB change is part of this fix |

**Risk of the fix:** low. The site is already fully down, every step is reversible, and nothing touches data.

## 8. Approvals needed from the founder

1. **SSH access** (or the owner runs §5 and shares the output) for server-side confirmation.
2. **Approval of §6** (steps 0–3 always, step 4 only if H4 is confirmed), with the deploy path and service user named.
3. **Named server owner and on-call contact** (D14 follow-up, RISK-D07).

## 9. Follow-ups (Phase 1, under ADR-010)

- Health endpoint plus external uptime monitoring.
- Infrastructure templates in the repo (systemd, nginx).
- A documented deploy procedure with release directories and rollback.
- Secrets held in a secret store, not only on the server.
