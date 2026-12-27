# MELE Review

Board-exam reviewer for the Philippine mechanical engineering licensure exam. The site holds a
shared question bank organized by subject and topic, worked solutions written by members, saved
quiz papers and a set of study tools.

**Stack:** Python 3.14, FastAPI, Granian, MySQL 8.4, Caddy, Jinja2, Tailwind and a React/Vite
workspace client. Auth uses scrypt passwords and PyJWT HS256 sessions. Schema work happens at
startup rather than through a migration tool.

Docs are published at https://novaprotocol.github.io/MELEReviewSite/.

## Services

| Service | Container | Port | Route |
|---|---|---|---|
| Caddy | `melereview_caddy` | 7060, loopback | everything |
| App | `melereview_main` | 7061, internal | `/`, `/api/*`, `/media/*`, `/tools/*`, `/static/*` |
| MySQL 8.4 | `melereview_db` | 3306, internal | n/a |

Two named volumes: `mysql_data` and `uploads_data` (mounted at `/app/uploads`). The app container
serves the API, server-rendered pages, the built workspace client and static assets. Docs are built
from `documentation/` by GitHub Actions and published on GitHub Pages.

## What it does

- **Accounts** invited by code, with an immutable `uid` and a changeable username.
- **An invite chain** that a ban walks recursively, revoking everyone beneath the banned account.
- **Hidden, not deleted**: a moderator hides content, the administrator restores it, and a ban
  hides a member's history by changing only the author's status.
- **Subjects and topics** seeded from SQL into the database, editable by an administrator.
- **Questions** with four or five choices, an optional explanation, tags, kind and attempts. Lists
  show the statement and choices without revealing answers.
- **One filter menu** on a topic, holding independent controls for answer state, favourites,
  hidden questions, downvoted questions, solutions and questions written by the viewer.
- **A Markdown editor** with a rich-text view of the same source, a formula palette that typesets
  LaTeX with vendored KaTeX, and image uploads tracked in a `media` table.
- **Worked solutions and reply threads** written in the same editor, with votes and sorting.
- **Quiz mode**: saved timed papers built from the bank, with bubble sheets, autosave and a first
  take that stays on record.
- **Member pages**: progress rates and a per-topic breakdown that a member can keep private.
- **No dead uploads**: removed or abandoned images are deleted by save handling and a startup sweep.
- **Study tools** as workspace panels and in the server-rendered rail: a CoolProp cycle solver,
  steam and refrigerant tables, psychrometrics, pipe flow, heat transfer, strength and machine
  elements.
- **A React workspace** at `/app` with dockable panels for questions, resources, calculators and
  formula tools. Older `/library` and `/problem-sets` links redirect into it.

## Reading order

1. [Getting Started](getting-started.md): run it, sign in, invite someone.
2. [Architecture](architecture.md): one app, one proxy, one database.
3. [Accounts and Invitations](accounts-and-invitations.md): the chain, the cascades, the notice copy.
4. [Permissions](permissions.md): the bits and what each one grants.
5. [Moderation](moderation.md): hide, restore, ban, revoke, reports.
6. [Questions and Solutions](questions.md): the content model, attempts and the upload path.
7. [Member Metrics](metrics.md): the counters and the rates.
8. [Search and Tags](search-and-tags.md): finding a question, and tags that cross the tree.
9. [Quiz Mode](quiz.md): building a paper, the code that carries it and how it is scored.
10. [Study Tools](tools.md): the rail and the solver.
11. [Caching](caching.md): what may be stored and for how long.
12. [API Reference](api/index.md): the JSON surface.
13. [Docker Infrastructure](docker/index.md): the stack in detail.
