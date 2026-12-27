# Architecture

One FastAPI app behind one Caddy and one MySQL container. Docs are static files published on
GitHub Pages; the deployment hosts only the app.

## Process layout

```text
melereview_caddy :7060   loopback publish, on the shared gatekeeper network
  /health                -> melereview_main:7061
  /api/*                 -> melereview_main:7061
  /media/*               -> melereview_main:7061
  /tools/*               -> melereview_main:7061
  /static/*              -> melereview_main:7061, cached for a year
  everything else        -> melereview_main:7061

melereview_main :7061    FastAPI + Granian, one worker, uid 10001
melereview_db   :3306    MySQL 8.4, volume mysql_data
uploads_data             volume, mounted at /app/uploads
```

`melereview_main` serves the API, Jinja2 pages, tool pages and the built React workspace from
`app/static/app`. Browser requests for `/static/vendor/` assets stay on the same origin, so pages
have no external stylesheet, font or script dependency.

## Request flow

```mermaid
sequenceDiagram
    participant B as Browser
    participant G as GateKeeper
    participant C as Caddy :7060
    participant A as App :7061
    participant D as MySQL

    B->>G: GET https://<site-host>/
    G->>C: proxied after the gate's own check
    C->>A: GET /
    A->>D: subjects, topics, counts
    A-->>B: sign-in page or workspace shell
    B->>C: POST /api/auth/login
    C->>A: session cookie (HS256, HttpOnly)
    A->>D: re-read the user row
    A-->>B: 200, then /app
    B->>C: GET /media/solutions/abc.png
    C->>A: authenticated media route
    A-->>B: the image bytes
```

The app re-reads the `users` row on every request. A ban takes effect on the next request while the
cookie is still valid.

## Layout

```
app/
  __init__.py      create_app(), lifespan, middleware
  config.py        pydantic-settings, env from compose
  db.py            async engine, session factory
  models.py        SQLAlchemy 2.0 tables
  security.py      scrypt, session tokens, CSRF, invite codes
  permissions.py   the nine bit flags
  auth.py          current_user, require_user, require_admin, CSRF check
  bootstrap.py     legacy reset, schema, seed, administrator
  cache.py         Cache-Control middleware import
  errors.py        request id, error pages, JSON envelopes
  media.py         upload validation, storage, path resolution
  images.py        image resize, metadata stripping
  markdown.py      Markdown and formula renderer
  templating.py    Jinja environment and the render helper
  services/        users, invites, library, taxonomy, metrics, threads, quizzes, reports
  routes/          auth, accounts, invites, library, media, media_api, admin, tools,
                   quiz, search, pages, app_shell
  thermo/          CoolProp properties, cycle solvers, steam tables and plot geometry
  templates/       Jinja2 pages extending _shell/base.html
  static/          app CSS, compiled Tailwind, JS, calculators and vendored assets
frontend/          React/Vite workspace client, built into app/static/app
mysql/seed/        taxonomy.sql
caddy/             Caddyfile and its Dockerfile
documentation/     MkDocs sources published through GitHub Pages
scripts/           ingestion helpers for book content
tests/             pytest suite
```

## Schema work at startup

There is no migration tool. `app/bootstrap.py` runs these steps on every boot and each is
idempotent:

| Step | Behaviour |
|---|---|
| `reset_legacy_schema` | Drops the retired tables only when `users` is absent |
| `create_schema` | `create_all` for missing tables, adds missing columns, widens or relaxes columns to match the models |
| `seed_taxonomy` | Executes the guarded SQL file; safe to re-run |
| `ensure_system_admin` | Creates or reconciles the administrator from `ADMIN_USER` / `ADMIN_PASS` |
| `refresh_all_metrics` | Recomputes cached member counters from attempt rows |
| `sweep_orphan_media` | Removes unclaimed uploads older than the grace period |

Schema creation retries ten times at three-second intervals, so a MySQL container that is still
starting does not fail the boot.

## Auth boundary

| Concern | Where it lives |
|---|---|
| Who is signed in | `app/auth.py` `current_user`, from the session cookie |
| Can they do this bit | `app/permissions.py` `require`, plus `require_admin` for `/admin` |
| Is their content public | `app/services/library.py`, one filter: not hidden and author active |
| Cross-site request forgery | `app/auth.py` `check_csrf`, called by every mutating route |
| Rate limits | `app/limiter.py`, five per minute on sign-in and registration |

GateKeeper is independent of all of this. It decides whether a visitor reaches the site at all; the
app decides what that visitor may do once they are here.

## Networks

```yaml
networks:
  default:
  gatekeeper:
    external: true
    name: gatekeeper
```

Only `melereview_caddy` joins `gatekeeper`, and it proxies by `container_name`
(`melereview_main:7061`), never by the service name. The shared network carries every project's
containers, and a generic name resolves to all of them.

## Client shell and assets

The React workspace is built by Vite from `frontend/` during the image build and copied into
`app/static/app`. `app/routes/app_shell.py` reads Vite's manifest to find the hashed entry script
and stylesheet, then renders `app_shell.html` with the bootstrap payload.

Shared CSS and JavaScript are vendored under `app/static/vendor/`: the flat/dark design kit,
shell.js, Inter and JetBrains Mono webfonts, KaTeX, Mermaid and Plotly. Templates and the React
client reference only local `/static/` paths.

## Caching

One middleware in `cache_policy.py`. In production a response that already carries `Cache-Control`
keeps it; otherwise static assets get a day, `/health` an hour, and everything else
`private, no-store`. In debug, anything shared-cacheable becomes `no-store`. See
[Caching](caching.md).
