import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { prismaAdapter } from "@yourscope/auth-adapter-prisma";
import { createAuth } from "@yourscope/auth-core";
import { password } from "@yourscope/auth-password";
import { PrismaClient } from "../generated/client/client.js";

export const port = Number(process.env.PORT ?? 3000);

const prisma = new PrismaClient({
  adapter: new PrismaBetterSqlite3({ url: process.env.DATABASE_URL ?? "file:./dev.db" }),
});

export const auth = createAuth({
  secret: process.env.AUTH_SECRET ?? "",
  baseURL: `http://localhost:${port}`,
  adapter: prismaAdapter(prisma),
  // Cookies for the web page, and bearer tokens for clients that send `X-Auth-Mode: token`.
  session: { strategy: "hybrid" },
  plugins: [password({ username: true })],
  email: {
    // A real app would call its email provider here.
    async sendEmail({ to, subject, text }) {
      console.log(`\n--- Email to ${to}: ${subject} ---\n${text}\n---\n`);
    },
  },
  hooks: {
    onSignUp: ({ user }) => console.log(`New user: ${user.email}`),
  },
});
