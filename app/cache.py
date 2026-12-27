"""The middleware the app registers.

The implementation lives in `cache_policy.py` at the repo root, outside the app
package, so tests can import it without booting the app.
"""

from cache_policy import APP as APP_POLICY
from cache_policy import CacheControlMiddleware, is_debug_deployment

__all__ = ["APP_POLICY", "CacheControlMiddleware", "is_debug_deployment"]
