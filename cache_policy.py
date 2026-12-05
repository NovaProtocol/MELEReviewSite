"""One Cache-Control implementation, two policies.

The app and its documentation site had a copy each, and the two had drifted: the app
says every page is per-visitor, the docs site gives HTML a short public lifespan. That
difference is data, not a second class. Both images are built from this repo, so each
Dockerfile copies this file.
"""

from __future__ import annotations

import os
from dataclasses import dataclass

from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import Response


@dataclass(frozen=True)
class Policy:
    """Path class to cache lifespan. Anything unmatched gets ``html``."""

    html: str
    static_max_age: int = 86400
    misc_max_age: int = 3600
    api_prefixes: tuple[str, ...] = ("/api/",)
    misc_paths: frozenset[str] = frozenset({"/health"})

    def for_path(self, path: str) -> str:
        if path.startswith("/static/"):
            return f"public, max-age={self.static_max_age}"
        if path.startswith(self.api_prefixes):
            return "private, no-store"
        if path in self.misc_paths:
            return f"public, max-age={self.misc_max_age}"
        return self.html


# Every page in this app is per-visitor, uploads included: /media/ is proxied through
# the app and may be gated, so it can never rest in a shared cache.
APP = Policy(html="private, no-store", api_prefixes=("/api/", "/media/"))

# A docs page is the same for everyone, so it gets the short HTML lifespan.
DOCS = Policy(html="private, max-age=300")

_NO_STORE = "no-store"
_VISITOR_SCOPED = ("private", "no-store")


def is_debug_deployment() -> bool:
    return os.environ.get("DEPLOYMENT_TYPE", "").lower() in ("debug", "true", "1", "yes")


class CacheControlMiddleware(BaseHTTPMiddleware):
    """Set Cache-Control per deployment type, without overriding a route's own.

    With ``is_debug`` set, anything shared-cacheable is replaced with ``no-store``, so
    a deliberately ``public`` value never survives into a development deployment; a
    value that already forbids storage is kept verbatim. In production a response that
    already carries a ``Cache-Control`` header keeps it, and only a response with none
    is given the policy's lifespan for its path.
    """

    def __init__(self, app: object, is_debug: bool, policy: Policy = APP) -> None:
        super().__init__(app)  # type: ignore[arg-type]
        self.is_debug = is_debug
        self.policy = policy

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        response = await call_next(request)
        if self.is_debug:
            value = response.headers.get("Cache-Control")
            if not value or not any(directive in value for directive in _VISITOR_SCOPED):
                response.headers["Cache-Control"] = _NO_STORE
            return response
        if "Cache-Control" in response.headers:
            return response
        response.headers["Cache-Control"] = self.policy.for_path(request.url.path)
        return response
