# API Reference

Every route lives on the one app behind Caddy (`http://127.0.0.1:7060`). Responses carry
`X-Request-ID`. Errors come back as `{"error": {"code", "message", "request_id"}}` when the client
asks for JSON, and as a styled page for a browser.

## Auth and CSRF

The session is a `melereview_session` cookie: HS256 JWT, `HttpOnly`, `SameSite=Lax`, 30 days.

Every mutating request (`POST`, `PUT`, `PATCH`, `DELETE`) must send the double-submit token. The
token is in the `melereview_csrf` cookie, which the page's own JavaScript reads because the cookie is
not `HttpOnly`. Send the same value in the `X-CSRF-Token` header:

```bash
curl -X POST http://127.0.0.1:7060/api/auth/login \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: <value of the melereview_csrf cookie>" \
  -d '{"identifier": "admin", "password": "password"}'
```

A missing or mismatched pair is `403`.

## Auth

| Method | Path | Auth | Body or notes |
|---|---|---|---|
| `POST` | `/api/auth/login` | none, 5/min | `{identifier, password}`; identifier is username, email or uid |
| `POST` | `/api/auth/logout` | CSRF | clears the session cookie |
| `POST` | `/api/auth/register` | none, 5/min | `{invite_code, username, email, password}` |
| `GET` | `/api/auth/status` | session cookie | account status and inviter details for the notice page |
| `GET` | `/api/auth/me` | session | the viewer, permissions and progress |

Login failures return `401` for a wrong password and `403` with the status name (`banned` or
`revoked`) for an inactive account. The client uses that to send the visitor to `/status`.

## Accounts and invitations

| Method | Path | Auth | Body or notes |
|---|---|---|---|
| `PUT` | `/api/users/{uid}/username` | self or admin | `{username}` |
| `PUT` | `/api/users/{uid}/email` | self or admin | `{email}` |
| `PUT` | `/api/users/{uid}/bio` | self or admin | `{bio}` |
| `PUT` | `/api/users/{uid}/privacy` | self or admin | `{progress_private}` |
| `PUT` | `/api/users/{uid}/password` | self or admin | `{current, new}`; `current` is required for self |
| `POST` | `/api/users/{uid}/avatar` | self or admin | multipart `file` |
| `GET` | `/api/users/{uid}` | session | member page payload; `uid` also accepts a username |
| `GET` | `/api/invites` | session | the caller's own codes |
| `POST` | `/api/invites` | session + `INVITE` | returns `409` when the open-code cap is reached |

The `uid` path segment accepts a username, email or uid for account edits; the profile route
accepts a uid or username.

## Library

| Method | Path | Auth | Notes |
|---|---|---|---|
| `GET` | `/api/subjects` | session | subjects, topics and question counts |
| `GET` | `/api/topics/{id}/pages` | session | the topic's rendered Resources and Reference panels |
| `PUT` | `/api/topics/{id}/pages/{kind}` | `EDIT_TOPIC_CONTENT` | `{body}`; `kind` is `resources` or `reference` |
| `GET` | `/api/topics/{id}/questions` | session | `?search=`, `?favourites=`, `?show_hidden=`, `?show_downvoted=`, `?answer_state=`, `?has_solution=`, `?mine=`, `?kind=`, `?sort=` |
| `POST` | `/api/questions` | session + `POST_QUESTION` | `{topic_id, body, kind, choices, correct_choice, explanation, tags}` |
| `GET` | `/api/questions/{id}` | session | full question with choices, attempts and solutions allowed to the viewer |
| `PUT` | `/api/questions/{id}` | author or `MODERATE` | updates the question and clears its attempts |
| `POST` | `/api/questions/{id}/attempt` | session | `{chosen}`; `correct_choice` is null while wrong; `409` once solved |
| `POST` | `/api/questions/{id}/favourite` | session | toggles the star and returns the new state |
| `POST` | `/api/questions/{id}/hide-for-me` | session | toggles the viewer's own hide |
| `POST` | `/api/questions/{id}/vote` | session | `{direction: 1 or -1}`; the same vote twice clears it |
| `POST` | `/api/questions/{id}/strike` | session | `{letter, value}`; updates the per-member choice strike marker |
| `POST` | `/api/questions/{id}/report` | session | `{reason}`; creates an open report for the administrator |
| `GET` | `/api/questions/{id}/draft` | session | the viewer's saved draft for this question |
| `PUT` | `/api/questions/{id}/draft` | session | `{body, publish}` |
| `POST` | `/api/questions/{id}/solution` | session + `ANSWER_QUESTION` | `{body}` as Markdown |
| `PUT` | `/api/solutions/{id}` | author or `MODERATE` | `{body}` |
| `DELETE` | `/api/solutions/{id}` | author or `MODERATE` | removes the row and unclaimed uploads |
| `POST` | `/api/questions/{id}/hide` | session + `MODERATE` | hides the question for everyone |
| `POST` | `/api/solutions/{id}/hide` | session + `MODERATE` | hides the solution for everyone |
| `POST` | `/api/solutions/{id}/replies` | session + `ANSWER_QUESTION` | `{body, parent_id?}`; requires earned access to the solution |
| `PUT` | `/api/replies/{id}` | author | `{body}` |
| `DELETE` | `/api/replies/{id}` | author or administrator | removes the reply |
| `POST` | `/api/solutions/{id}/vote` | session | `{direction: 1 or -1}` |
| `POST` | `/api/replies/{id}/vote` | session | `{direction: 1 or -1}` |
| `GET` | `/api/me/progress` | session | questions, answered, solved, rates, capped average tries and favourites |
| `GET` | `/api/workspace/layout` | session | the viewer's saved workspace layout |
| `PUT` | `/api/workspace/layout` | session | `{layout, saved_at}`; older writes are rejected |

## Search and tags

| Method | Path | Auth | Notes |
|---|---|---|---|
| `GET` | `/api/search` | session | `?q=`, `?tags=a,b`, `?subject=`, `?topic=`, `?limit=`; never returns a correct answer |
| `GET` | `/api/tags` | session | `?counts=true` adds the question count per tag |
| `GET` | `/api/tags/{name}/questions` | session | questions carrying one tag |
| `POST` | `/api/tags` | session + `POST_QUESTION` | `{name}` creates a tag on its own |

## Quiz

| Method | Path | Auth | Notes |
|---|---|---|---|
| `POST` | `/api/quizzes` | session | creates a saved paper from selections and filters |
| `GET` | `/api/quizzes` | session | `?scope=`; lists papers visible to the viewer |
| `GET` | `/api/quizzes/{uid}` | session | landing payload, questions and, when allowed, submissions and leaderboard |
| `POST` | `/api/quizzes/{uid}/start` | session | `{practice}`; opens or returns the sitting |
| `POST` | `/api/quizzes/{uid}/progress` | session | `{answers, practice}`; saves answers as they are picked |
| `POST` | `/api/quizzes/{uid}/submit` | session | `{answers, practice}`; returns the score and review |
| `DELETE` | `/api/quizzes/{uid}` | owner or administrator | deletes the paper and its sittings |
| `POST` | `/api/quizzes/{uid}/clear/{user_id}` | administrator | clears one member's sitting |
| `POST` | `/api/quiz/random` | session | one random question for the requested filters |

## Media and editor

| Method | Path | Auth | Notes |
|---|---|---|---|
| `POST` | `/api/media` | session | multipart `file`; returns `uid`, `url`, Markdown and dimensions |
| `POST` | `/api/media/discard` | session | `{uids}`; drops the caller's unclaimed uploads |
| `GET` | `/api/media/{uid}/info` | session | metadata for one upload |
| `POST` | `/api/editor/preview` | session | `{markdown}`; renders with the page parser |
| `GET` | `/media/{path}` | session | PNG, JPEG or WebP from the upload volume; `private, no-store` |

Solutions are returned only once the viewer has answered the question correctly. See
[Questions and Solutions](../questions.md#solutions-are-earned).

## Tools and formulas

| Method | Path | Auth | Notes |
|---|---|---|---|
| `POST` | `/api/tools/cycle` | session | cycle solver; `format` of `data` or `plot` |
| `GET` | `/api/charts/cycle/{cycle}` | session | chart geometry for one cycle |
| `GET` | `/api/tools/psychrometric` | session | psychrometric relations |
| `GET` | `/api/tools/fluids` | session | pipe-flow calculation helpers |
| `GET` | `/api/tools/steam/table` | session | saturation or superheated table rows for a fluid |
| `GET` | `/api/tools/steam/dome` | session | saturation dome coordinates |
| `POST` | `/api/tools/steam/state` | session | state point from supplied properties |
| `GET` | `/api/formulas` | session | the seeded formula catalogue, paginated and filterable |
| `GET` | `/api/formulas/list` | session | compact formula list |
| `POST` | `/api/formulas/solve` | session | solves or rearranges a selected formula |

Tool pages are also served at `GET /tools/{slug}` for the rail's iframe.

## Administration

Everything under `/api/admin` requires `is_system_admin` unless noted. Taxonomy routes require
`MANAGE_TAXONOMY` instead.

| Method | Path | Notes |
|---|---|---|
| `GET` | `/api/admin/overview` | user counts, open reports, content totals |
| `GET` | `/api/admin/users` | `?search=`, `?status=`, `?page=`, `?per_page=` |
| `GET` | `/api/admin/users/{id}/chain` | the inviter and everyone beneath |
| `PUT` | `/api/admin/users/{id}/permissions` | `{permissions}` clamped to `ALL` |
| `GET` | `/api/admin/users/{id}/ban-preview` | what a ban would revoke |
| `POST` | `/api/admin/users/{id}/ban` | bans the target and revokes descendants |
| `POST` | `/api/admin/users/{id}/revoke-subtree` | revokes descendants and keeps the target |
| `POST` | `/api/admin/users/{id}/reactivate` | restores one account |
| `GET` | `/api/admin/invites` | every code |
| `DELETE` | `/api/admin/invites/{id}` | cancels an unused code |
| `GET` | `/api/admin/content` | hidden questions and solutions |
| `POST` | `/api/admin/content/{kind}/{id}/restore` | `kind` is `question` or `solution` |
| `GET` | `/api/admin/questions` | `?q=`, `?subject=`, `?topic=`, `?tags=`, `?filter=`, `?sort=`, `?limit=` |
| `POST` | `/api/admin/questions/{id}/delete` | removes the question from metrics and keeps the row |
| `POST` | `/api/admin/questions/{id}/restore` | returns it to the site and metrics |
| `GET` | `/api/admin/reports` | open question reports |
| `POST` | `/api/admin/reports/{id}/{action}` | resolves or dismisses a report |
| `POST` | `/api/admin/subjects` | `{name}`; requires `MANAGE_TAXONOMY` |
| `PUT` | `/api/admin/subjects/{id}` | `{name}`; requires `MANAGE_TAXONOMY` |
| `POST` | `/api/admin/topics` | `{subject_id, name}`; requires `MANAGE_TAXONOMY` |
| `PUT` | `/api/admin/topics/{id}` | `{is_active}`; requires `MANAGE_TAXONOMY` |

## Health

| Method | Path | Auth |
|---|---|---|
| `GET` | `/health` | none, returns `{"status": "ok"}` |

`/health` is the only unauthenticated route on the app. It exists for the container healthcheck and
the Caddy probe.

## Examples

Sign in and list the subjects:

```bash
CSRF=$(curl -s -c jar http://127.0.0.1:7060/ -o /dev/null -D - | grep melereview_csrf | sed 's/.*=\([^;]*\).*/\1/')
curl -s -b jar -c jar -X POST http://127.0.0.1:7060/api/auth/login \
  -H "Content-Type: application/json" -H "X-CSRF-Token: $CSRF" \
  -d '{"identifier": "admin", "password": "password"}'
curl -s -b jar http://127.0.0.1:7060/api/subjects | head -c 400
```

Save a solution:

```bash
curl -s -b jar -X POST http://127.0.0.1:7060/api/questions/1/solution \
  -H "Content-Type: application/json" -H "X-CSRF-Token: $CSRF" \
  -d '{"body": "Use the steam tables at 1 MPa."}'
```

Preview a ban:

```bash
curl -s -b jar http://127.0.0.1:7060/api/admin/users/7/ban-preview
```
