# AgentGate Dashboard (frontend)

Minimal React + TypeScript + Vite dashboard for the AgentGate authorization
server. Same-origin: the Vite dev server proxies auth-server calls, and in
production the built assets are served by the auth server itself.

## Scope (MVP)

- Form login as `admin` or `approver`
- Agents (admin): list registered OAuth 2.0 clients, register new ones,
  revealing the one-time client secret, and revoke credentials
- Approvals: live pending/approved/rejected list with approve/reject actions
  and a pending counter in the tab
- Token playground: request a client-credentials JWT, decode its claims, and
  call the protected `/api/tools/demo` endpoint

The approvals tab polls the server every few seconds, so requests raised by
the Python agent appear without a refresh.

## Run locally

The auth server must be running on `http://localhost:9000`.

```bash
cd frontend_ai_approval
npm install
npm run dev        # http://localhost:5173
```

The dev proxy forwards `/login`, `/logout`, `/api`, `/oauth2`, and
`/.well-known` to `http://localhost:9000`. Override the backend with:

```bash
AGENTGATE_URL=http://127.0.0.1:9000 npm run dev
```

To test from **another machine** on your network, bind to all interfaces:

```bash
npm run dev -- --host
# open http://<your-lan-ip>:5173
```

The auth server marks its session cookie `Secure`. Over plain HTTP on a
non-localhost address browsers would drop it, losing the session and causing a
CSRF 403. The dev proxy strips `Secure` for this reason — **dev only**;
production is served over HTTPS by nginx and keeps the flag.

Demo accounts: `admin` and `approver` (passwords are configured on the server).

## Production (Azure, same-origin via nginx)

The checked-in `Dockerfile` builds the SPA and serves it with nginx, which
reverse-proxies `/login`, `/logout`, `/api`, `/oauth2` and `/.well-known` to the
auth server (`AUTH_SERVER_URL`). The browser therefore sees a single origin, so
session cookies and CSRF keep working.

```bash
cd deployment/terraform
./scripts/build-frontend-image.sh   # az acr build -> agentgate-frontend:latest
terraform apply -auto-approve       # creates agentgate-frontend-dev
terraform output -raw frontend_url
```

The app reuses the auth server's App Service plan. After pushing UI changes:

```bash
./scripts/build-frontend-image.sh
az webapp restart --name agentgate-frontend-dev --resource-group rg-agentgate-dev
```

Local container test:

```bash
docker build -t agentgate-frontend .
docker run --rm -p 8080:80 \
  -e AUTH_SERVER_URL=https://agentgate-auth-dev.azurewebsites.net \
  agentgate-frontend
# open http://localhost:8080
```

If you open that container from another machine over plain HTTP, add
`-e COOKIE_SECURE_FLAG=nosecure` so the browser accepts the session cookie
(otherwise you get a CSRF 403). Leave it at the default (`secure`) for the
deployed HTTPS app.

Alternative: `npm run build` and copy `dist/*` into
`agentgate-auth-server/src/main/resources/static/` to serve from the auth server
image directly.

## How auth works here

- Login is Spring Security form login. The client submits `/_csrf` scraped from
  the rendered login page, then fetches a fresh token from `GET /logout`.
- State-changing API calls send the token in the `X-CSRF-TOKEN` header
  (Spring's default header name, not `X-XSRF-TOKEN`).
- `/oauth2/token` uses HTTP Basic client authentication; Bearer calls to
  `/api/tools/demo` need the `tools.read` scope.
- There is no `/api/me`, so the role is inferred by probing
  `GET /api/admin/agents`: `200` = admin, `403` = approver, `401` = signed out.

## Layout

```
src/
├── api/          client, auth, agents, token, tools
├── components/   AgentTable, RegisterAgentForm, SecretReveal, JwtInspector
├── pages/        Login, Agents, Approvals, TokenPlayground
├── App.tsx       role-aware shell + tabs
└── types.ts
```
