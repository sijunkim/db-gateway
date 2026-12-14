# Security Policy

## Reporting a vulnerability

Please report security problems privately through GitHub:

**https://github.com/sijunkim/db-gateway/security/advisories/new**

Do not open a public issue for a vulnerability. Include what you ran (tool name, arguments, environment variables with secrets removed), what happened, and what you expected. You will get a reply on the advisory.

## Supported versions

Fixes land in the latest `1.x` release on npm (`db-gateway`). Older versions do not receive backports — upgrade to the latest release.

## Scope

In scope:

- Bypasses of `READ_ONLY=true` — any way to change data, schema, or server files through a tool that read-only mode exposes
- SQL or query injection through tool arguments
- Credential leaks through tool output or logs

Read-only mode is a guard inside the gateway, not a database permission. Run production with a database account that can only read, so a bypass in the gateway does not become a write.

The SSE transport has no built-in authentication. Exposing it without a proxy that authenticates is a deployment choice, not a vulnerability — see [docs/DEPLOYMENT.md](https://github.com/sijunkim/db-gateway/blob/main/docs/DEPLOYMENT.md).
