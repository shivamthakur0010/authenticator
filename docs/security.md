# Security

## What the library does

- **Stored secrets:** session cookies, refresh tokens and email links are stored only as keyed hashes. Passwords use argon2id.
- **Cookies:** `HttpOnly` and `SameSite=Lax`, plus `Secure` and a `__Host-` name on https.
- **CSRF:** a POST that could use or set a cookie must come from `baseURL` or `trustedOrigins`.
- **Refresh tokens:** each works once. Replaying an old one ends the session. A replay of the latest one within 10 seconds gets `REFRESH_CONFLICT` instead, because two tabs may have refreshed together.
- **Hidden accounts:** sign-in, password reset and (with email verification on) sign-up answer the same whether or not an email address is registered. Usernames are not hidden: sign-up says when one is taken.
- **Lockout:** five wrong passwords lock password sign-in for 15 minutes. The response does not mention the lock.
- **Responses:** only known public columns are returned, so your own columns on `User` do not leak.

## What you need to do

- **Keep `secret` secret.** Changing it signs everyone out and cancels links already sent.
- **Use https in production**, and set `baseURL` to match.
- **Set the client IP.** Per-IP limits are skipped without one. Express uses `req.ip`, so configure `trust proxy`. Elsewhere, set `getClientIp`, and only read headers that your own proxy sets.
- **Share rate limits.** The default store counts per process. With several instances, pass a `RateLimitStore` backed by something like Redis.
- **On serverless, set `background`** to your platform's `waitUntil`. Emails are sent after the response and could be lost otherwise.
- **Protect your own routes.** The CSRF check covers only the library's routes.
- **Clean up.** Expired sessions are deleted when they are next used. Delete old `Session` and `VerificationToken` rows on a schedule.

## Revoking JWTs

`getSession` and `requireAuth` check the database, so revoking a session works at once. A service that only verifies the token's signature, with `verifyAccessToken` or the JWKS, accepts it until it expires (15 minutes by default).
