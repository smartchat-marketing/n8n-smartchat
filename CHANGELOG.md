# Changelog

## 1.0.0

- New build against the SmartChat API v1. Breaking change: all operations and trigger events follow the new API; workflows built with 0.x must be set up again.
- Operations and events are generated from the API register (scripts/generate.mjs).
- Trigger uses SmartChat webhook endpoints with signature check.
- Credentials: OAuth2 (PKCE) and API key.
- Publishing via GitHub Actions with npm provenance (trusted publishing).
