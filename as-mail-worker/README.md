# AS Mail — Cloudflare Worker (separate service)

This folder is a preparation scaffold, not a deployed mail service. It must not alter the existing planning Worker.

## Architecture
- GitHub Pages: existing AS Calendrier/AS Mail frontend.
- New Cloudflare Worker: `as-mail-api` with its own workers.dev URL.
- Google Gmail API and Microsoft Graph via OAuth 2.0 Authorization Code + PKCE.
- Each driver has a distinct authenticated identity; server-side access checks are required for every mailbox and message.
- Store encrypted OAuth tokens in a separate database, never in GitHub Pages, browser localStorage or source code.
- Keep Gmail and Microsoft credentials in Cloudflare secrets; never collect user passwords.
- Require state/nonce validation, exact redirect URI, token rotation, account revocation and strict CORS for the production app.
- Do not log tokens or message bodies. Never share one driver's mailbox with another.

## Deployment prerequisites
1. Confirm Cloudflare account and permissions to create a Worker and storage.
2. Register Google OAuth application and evaluate Gmail restricted scopes, consent verification and potential security-assessment costs.
3. Register Microsoft Entra app with delegated Mail.ReadWrite / Mail.Send permissions, subject to provider consent rules.
4. Choose authenticated per-driver identity mechanism and encrypted token storage.
5. Test with one account before enabling for the five drivers.

## Status
No OAuth credentials configured; no mailbox access; no Cloudflare Worker deployed. The existing calendar remains unchanged.
