"""Request-rate limiting (slowapi/limits), keyed by client IP — separate from
core/limits.py's per-account monthly plan quotas. This guards cost/abuse vectors
that exist before or outside any authenticated quota check: login brute-forcing,
OTP request spam (each one costs real SMS money, see services/sms.py), and
anonymous registration flooding. In-memory storage is fine for a single instance;
move to a Redis backend if this ever runs multi-process."""

from slowapi import Limiter
from slowapi.util import get_remote_address

limiter = Limiter(key_func=get_remote_address)
