import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import pg from "pg";
import { afterAll } from "vitest";

/** A real Postgres server (PGlite behind the wire protocol), and a `pg` pool for it. */
export async function postgresPool(): Promise<pg.Pool> {
  const server = new PGLiteSocketServer({ db: await PGlite.create(), port: 0, host: "127.0.0.1" });
  await server.start();
  const { port } = (
    server as unknown as { server: { address(): { port: number } } }
  ).server.address();
  // PGlite runs one session at a time.
  const pool = new pg.Pool({
    host: "127.0.0.1",
    port,
    user: "postgres",
    database: "postgres",
    max: 1,
  });
  afterAll(async () => {
    await pool.end();
    await server.stop();
  });
  return pool;
}
