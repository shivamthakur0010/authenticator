# Express and Prisma example

A small page for sign-up, sign-in and password reset, backed by SQLite.

From the repository root:

```sh
pnpm install
pnpm build
cd examples/express-prisma
cp .env.example .env    # then set AUTH_SECRET
pnpm run setup          # creates the database
pnpm dev
```

Open http://localhost:3000. Emails are printed in the terminal; open the links from there.
