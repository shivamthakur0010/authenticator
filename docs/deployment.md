# Deploying an app that uses the library

The library runs inside your own server, so you deploy your app as usual. These steps cover what authentication adds, using Express and Prisma.

## 1. Set the environment

| Variable       | Value                                                                                                                 |
| -------------- | --------------------------------------------------------------------------------------------------------------------- |
| `AUTH_SECRET`  | The output of `openssl rand -base64 32`. Use a different one in each environment, and the same one on every instance. |
| `DATABASE_URL` | Your production database                                                                                              |

Keep them in your host's secret store, not in git. Changing `AUTH_SECRET` later signs everyone out.

## 2. Configure for production

```ts
export const auth = createAuth({
  secret: process.env.AUTH_SECRET!,
  baseURL: "https://example.com", // the public https address
  trustedOrigins: ["https://app.example.com"], // only if your frontend has another origin
  adapter: prismaAdapter(prisma),
  email: { sendEmail }, // your real email provider
  rateLimit: { store: redisStore }, // only if you run several instances
  plugins: [password()],
});
```

- **https:** with an https `baseURL`, cookies are marked `Secure`, so browsers only send them over https.
- **Frontend on another origin:** your server must also send CORS headers, because the library does not.
- **Behind a proxy or load balancer:** tell Express how many there are, so that rate limits see the real client IP:

  ```ts
  app.set("trust proxy", 1);
  ```

- **Serverless:** pass your platform's `waitUntil` as `background`, or emails may never be sent.

### Sharing rate limits with Redis

The default store counts per process. This one uses the `redis` package:

```ts
import type { RateLimitStore } from "@yourscope/auth-core";
import { createClient } from "redis";

const redis = await createClient({ url: process.env.REDIS_URL }).connect();

export const redisStore: RateLimitStore = {
  async hit(key, windowSeconds) {
    const name = `auth:${key}`;
    const [, count, ttl] = await redis
      .multi()
      .set(name, 0, { EX: windowSeconds, NX: true })
      .incr(name)
      .ttl(name)
      .exec();
    return { count: Number(count), resetAt: new Date(Date.now() + Number(ttl) * 1000) };
  },
};
```

## 3. Deploy

1. Install dependencies on the server or in the image, with Node.js 20.19 or later. Do not copy `node_modules` from your computer: argon2 is compiled for each platform.
2. Generate the client and update the database before the new version starts:

   ```sh
   npx prisma generate
   npx prisma migrate deploy
   ```

   Create the migrations beforehand with `npx prisma migrate dev`, and commit them.

3. Start the app.

## 4. Check that it works

```sh
curl -i https://example.com/api/auth/session
```

This should return status 200 and `{"user":null,"session":null}`. Then use a real address to:

1. Sign up, and check that the email arrives and links to the right site.
2. Verify the address and sign in. In the browser's developer tools, the cookie should be called `__Host-auth.session` and be marked `Secure` and `HttpOnly`.
3. Reset the password, and check that other browsers are signed out.

## 5. Clean up on a schedule

Run this daily to remove expired rows:

```ts
const expired = { where: { expiresAt: { lt: new Date() } } };
await prisma.session.deleteMany(expired);
await prisma.verificationToken.deleteMany(expired);
```

## Common problems

| Problem                                         | Likely cause                                                                       |
| ----------------------------------------------- | ---------------------------------------------------------------------------------- |
| `CSRF_REJECTED`                                 | The page's origin is not `baseURL` or in `trustedOrigins`                          |
| Sign-in succeeds, but the user stays signed out | `baseURL` is https but the site is opened over http                                |
| Everyone gets `RATE_LIMITED` together           | `trust proxy` is not set, so all clients share the proxy's IP                      |
| `The Prisma client has no model`                | The auth models are missing from your schema, or `prisma generate` was not run     |
| No emails                                       | Look for errors in the server log: they are reported to `onError`, not to the user |

Also read the [security guide](security.md).
