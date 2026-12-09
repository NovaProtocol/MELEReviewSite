"""The middleware the app registers.

The implementation is `cache_policy.py` at the repo root, because the documentation
image needs the same class and a second copy of it drifted from this one.
"""

from cache_policy import APP as APP_POLICY
from cache_policy import CacheControlMiddleware, is_debug_deployment

__all__ = ["APP_POLICY", "CacheControlMiddleware", "is_debug_deployment"]
