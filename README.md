# Voxen Studio

Lightweight, local-first GLSL shader playground for Voxen / Meta Quest 3 experimentation.

## Features
- Live WebGL2 fragment preview (GLSL ES 3.0), diagnostics, local save, import and export.
- AI-assisted shader generation and GLSL compiler-error repair through the OpenAI Responses API.
- Optional ChatGPT identity SSO (OpenID Connect + PKCE), **requires an approved OpenAI website OAuth client**.
- No database. AI requests are proxied server-side; API keys never enter browser JavaScript.

## Static mode (without AI)

```sh
python3 -m http.server 8080
```

The editor remains fully usable. The AI panel reports that the backend is unavailable.

## AI mode (Docker Compose)

```sh
export OPENAI_API_KEY='YOUR_SERVER_SIDE_OPENAI_API_KEY'
export ALLOW_ANONYMOUS_AI=true  # local/trusted testing only
docker compose up --build -d
# http://localhost:8080
```

Anonymous AI usage is **disabled by default**. Set `ALLOW_ANONYMOUS_AI=true` only for local/trusted testing. **Never expose this mode to the public internet**. For public access configure SSO and add per-user rate limiting and quotas.

## Optional OpenAI / ChatGPT SSO

OpenAI's **website** Sign in with ChatGPT is currently a limited partner program; a generic ChatGPT account does not itself supply an OAuth client ID. Apply for a website OAuth client and register the exact redirect URI.

Set:
- `OPENAI_CLIENT_ID`: provisioned website OAuth client (usually `oaiapp_…`).
- `OPENAI_CLIENT_SECRET`: only if a confidential client was provisioned.
- `SESSION_SECRET`: random high-entropy secret (e.g. `openssl rand -hex 32`).
- `PUBLIC_ORIGIN`: public scheme + host, e.g. `https://studio.example.com` (no trailing slash).
- `OPENAI_API_KEY`: API project key on the server for generating shaders.
- `OPENAI_MODELS`: comma-delimited allowed models; first is default.

Register `https://studio.example.com/auth/openai/callback` for that origin. Deploy behind HTTPS. SSO verifies OpenAI's OIDC ID-token signature, issuer, audience, expiration, and nonce, and creates a short-lived first-party HttpOnly session. SSO authorization is **identity only**: billing for the AI requests in this implementation uses the server's OpenAI API key, **not** the user's ChatGPT subscription. ChatGPT-plan usage follows a separate approved integration path and is not implemented here.

**Security hardening before public launch:** persist expiring one-time OAuth transactions in a shared store if deploying multiple API replicas; implement per-user/IP rate limits, quotas, CSRF defenses and usage accounting. Rotate `SESSION_SECRET` to invalidate sessions. Keep authentication enforcement at the app/backend, not just in the UI.

## Development

```sh
docker compose up --build
# Static-only:
python3 -m http.server 8080
```

Browser WebGL2 shader compilation does not guarantee Vulkan/Quest compatibility. Generated shader source can fail to compile; use **Repair compiler errors** to send diagnostics back for another attempt.

Docs: https://developers.openai.com/siwc/website and https://developers.openai.com/api/docs/guides/text
