"""Request-rate limiting (slowapi/limits), keyed by client IP — separate from
core/limits.py's per-account monthly plan quotas. This guards cost/abuse vectors
that exist before or outside any authenticated quota check: login brute-forcing,
OTP request spam (each one costs real SMS money, see services/sms.py), and
anonymous registration flooding. In-memory storage is fine for a single instance;
move to a Redis backend if this ever runs multi-process."""

import os

from slowapi import Limiter
from slowapi.util import get_remote_address


def client_ip(request) -> str:
    """On Render every connection comes from a shared internal proxy, so the socket address
    would put all visitors in one bucket. Cloudflare, in front of Render, sets
    CF-Connecting-IP itself and overwrites anything the client sends (X-Forwarded-For can be
    forged). Elsewhere nothing sets that header for us, so it isn't trusted."""
    if os.environ.get("RENDER"):
        return request.headers.get("cf-connecting-ip") or get_remote_address(request)
    return get_remote_address(request)


limiter = Limiter(key_func=client_ip)
