# MELE Review Documentation

MkDocs source for the documentation published at
https://novaprotocol.github.io/MELEReviewSite/. The site builds and deploys from
`.github/workflows/docs.yml`.

## Contents

| Section | Description |
|---|---|
| [Home](./docs/index.md) | What the site is and how the pages read |
| [Getting Started](./docs/getting-started.md) | Running the stack, the first boot, inviting someone |
| [Architecture](./docs/architecture.md) | One app, one proxy, one database |
| [Accounts and Invitations](./docs/accounts-and-invitations.md) | The chain, both cascades, the notice copy |
| [Permissions](./docs/permissions.md) | The nine bits and where each is enforced |
| [Moderation](./docs/moderation.md) | Hiding, restoring, banning, revoking, reports |
| [Questions and Solutions](./docs/questions.md) | The content model and the upload path |
| [Member Metrics](./docs/metrics.md) | The counters and the rates |
| [Search and Tags](./docs/search-and-tags.md) | Finding a question, and tags that cross the tree |
| [Quiz Mode](./docs/quiz.md) | Building a paper, the code that carries it, and how it is scored |
| [Study Tools](./docs/tools.md) | The rail, the catalogue, the cycle solver |
| [Caching](./docs/caching.md) | What may be stored and for how long |
| [API Reference](./docs/api/index.md) | The JSON surface |
| [Docker Infrastructure](./docs/docker/index.md) | The stack in detail |

## Building locally

```bash
cd documentation
pip install -r requirements.txt
mkdocs build --strict
mkdocs serve    # preview at http://127.0.0.1:8000
```

The deployment container does not serve docs. GitHub Pages publishes the built site from
the docs workflow.
