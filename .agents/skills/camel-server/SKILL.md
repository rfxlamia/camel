---
name: camel-server
description: |
  Operational guide for the camel-kanban production server at camel.web.id.
  Load this skill when: deploying to production, debugging a live issue on
  camel.web.id or api.camel.web.id, investigating server errors, or any
  question about "camel production", "camel server", "camel.web.id down",
  "redeploy camel", or "server debug".
---

# Camel Server — Deploy, Debug & General Knowledge

## Architecture

```
[Browser] ──HTTPS──> nginx (host, not Docker)
                         ├── camel.web.id         → /var/www/camel  (static client files)
                         │       └── /api/*       → localhost:3001  (proxy, same nginx block)
                         └── api.camel.web.id     → localhost:3001  (full proxy)

Docker Compose (camel-kanban-prod):
  camel-server   — Express/Node API, port 3001
  camel-db       — postgres:16-alpine, volume camel_pgdata
  camel-redis    — redis:7-alpine
```

- SSH alias: `bmad` (resolves to `43.134.170.139`, user `ubuntu`)
- Remote deploy dir: `/home/ubuntu/camel/`
- Static files: `/var/www/camel/`
- Nginx config: `/etc/nginx/sites-available/camel`
- Env file (server only, never committed): `/home/ubuntu/camel/.env.production`
- Compose file: `/home/ubuntu/camel/docker-compose.prod.yml`
- App-level code patterns: see `AGENTS.md` in project root

## Deploy Runbook

### Full deploy (client + server)

```bash
bash deploy/deploy.sh
```

What it does (see `deploy/deploy.sh` for full script):
1. `npm run build --workspace=client` → `client/dist/`
2. `docker build --platform linux/amd64 -t camel-server:latest` using `Dockerfile`
3. `docker save | gzip` → `/tmp/camel-server.tar.gz`
4. SCP `client/dist/` → `bmad:/var/www/camel/`
5. SCP image tar + `docker-compose.prod.yml` → `bmad:/home/ubuntu/camel/`
6. `docker load` image on server
7. `docker compose ... up -d --remove-orphans`

**What `deploy.sh` does NOT do:**
- Does NOT update nginx config. `deploy/nginx/camel.conf` is a reference only — the live config on the server can drift. Nginx changes are a separate manual step (see below).
- Does NOT create or update `.env.production` on the server. That file must exist at `/home/ubuntu/camel/.env.production` before first deploy.

### Deploy client only (no server changes)

```bash
cd /path/to/camel
npm run build --workspace=client
scp -r client/dist/. bmad:/var/www/camel/
```

### Update nginx config (manual step)

```bash
# Edit locally: deploy/nginx/camel.conf
# Then apply:
scp deploy/nginx/camel.conf bmad:/tmp/camel.conf
ssh bmad "sudo mv /tmp/camel.conf /etc/nginx/sites-available/camel && sudo nginx -t && sudo systemctl reload nginx"
```

### First-time server setup

```bash
# On server: create env file from template
cp deploy/.env.production.template /home/ubuntu/camel/.env.production
# Fill in all values — especially DB_PASSWORD, ANTHROPIC_API_KEY, BETTER_AUTH_SECRET, CSRF_SECRET
# Then run full deploy
```

## Debug Runbook

### Check container status

```bash
ssh bmad "cd /home/ubuntu/camel && docker compose -f docker-compose.prod.yml ps"
```

### Tail server logs

```bash
ssh bmad "docker logs camel-server --tail=50 2>&1"
ssh bmad "docker logs camel-server --follow 2>&1"   # live stream
```

### Health check

```bash
curl https://api.camel.web.id/health          # expect: {"ok":true}
curl https://camel.web.id/                    # expect: 200 HTML
```

### Test API endpoint

```bash
curl -s -o /dev/null -w '%{http_code}' -X POST https://camel.web.id/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"username":"testuser","password":"testpass123"}'
# expect: 201 (or 409 if username taken)
```

### Restart services

```bash
ssh bmad "cd /home/ubuntu/camel && docker compose -f docker-compose.prod.yml --env-file .env.production restart server"
# or full restart:
ssh bmad "cd /home/ubuntu/camel && docker compose -f docker-compose.prod.yml --env-file .env.production up -d"
```

### Nginx reload

```bash
ssh bmad "sudo nginx -t && sudo systemctl reload nginx"
ssh bmad "cat /etc/nginx/sites-available/camel"   # inspect live config
```

## War Stories (Traps Already Hit)

### 1. `exec /entrypoint.sh: exec format error`

**Symptom:** Container exits immediately, `docker logs` shows `exec format error`.  
**Cause:** Docker image built on Mac M-chip defaults to `linux/arm64`. Server is `linux/amd64`.  
**Fix:** `deploy.sh` already passes `--platform linux/amd64`. If building manually, always include this flag.

---

### 2. Server crashes on start — `CSRF_SECRET environment variable is required in production`

**Symptom:** Container exits, log shows the CSRF_SECRET error.  
**Cause:** `server/src/middleware/csrf.ts` throws if `CSRF_SECRET` is missing in production.  
**Fix:** Generate with `openssl rand -base64 32`, add to `/home/ubuntu/camel/.env.production`. Verify `docker-compose.prod.yml` passes `CSRF_SECRET: ${CSRF_SECRET}` (it does, as of current commit).

---

### 3. POST requests to `/api/*` return 405

**Symptom:** Browser shows "Request failed (405)" on register/login/any mutation.  
**Cause:** Client uses relative URLs (`fetch('/api/auth/register', ...)`). In production, `camel.web.id` is served by nginx as static files. Nginx returns **405 Method Not Allowed** for POST requests against static-file locations.  
**Root cause subtlety:** The API subdomain `api.camel.web.id` is proxied correctly, but the client never calls it directly — it uses relative paths that resolve to `camel.web.id`.  
**Fix:** The `camel.web.id` nginx server block must include a `location /api/` proxy block *before* the `location /` static block. This is already in the committed `deploy/nginx/camel.conf`. If it's missing from the live config, apply it manually (see "Update nginx config" above).

---

### 4. Migrations fail — SQL file not found at runtime

**Symptom:** Container exits during migration with a "file not found" error for `schema.sql`.  
**Cause:** `server/src/db/migrate.ts` resolves SQL paths using `import.meta.url`, which points to the compiled location `server/dist/db/`. The SQL files must be copied there in the Dockerfile.  
**Fix:** `Dockerfile` already has:
```dockerfile
COPY server/src/db/schema.sql ./server/dist/db/schema.sql
COPY server/src/db/agent-schema.sql ./server/dist/db/agent-schema.sql
```
If you add new SQL files that are read at runtime, copy them the same way.

---

### 5. Migrations not running / DB schema out of date

**Cause:** `server/src/index.ts` does NOT auto-run migrations. They are run by `deploy/entrypoint.sh` before the server starts (`node /app/server/dist/db/migrate.js`).  
**If schema is stale:** Restart the container — entrypoint always re-runs migrations on start. Migrations are idempotent (schema.sql uses `CREATE TABLE IF NOT EXISTS`).

---

### 6. `docker compose ps` shows blank env values

**Symptom:** Running `docker compose -f docker-compose.prod.yml ps` shows `$VAR` unexpanded.  
**Cause:** `ps` subcommand doesn't load `--env-file`. Only `up`/`run`/`exec` load it.  
**Not a real problem.** The `up` command that started the containers used `--env-file .env.production`. Values inside the running containers are correct.

## Key File Map

| Purpose | File |
|---------|------|
| Multi-stage Docker build | `Dockerfile` |
| Full deploy automation | `deploy/deploy.sh` |
| Production compose | `deploy/docker-compose.prod.yml` |
| Container entrypoint (migrate + start) | `deploy/entrypoint.sh` |
| Nginx reference config | `deploy/nginx/camel.conf` |
| Env template (safe to commit) | `deploy/.env.production.template` |
| Env with real secrets (gitignored) | `deploy/.env.production` ← never commit |
| App-level patterns (ESM, migrations, etc.) | `AGENTS.md` |
