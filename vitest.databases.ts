import mysql from "mysql2/promise";
import pg from "pg";

/** Database servers for tests. The names are specific to this project, so no other is used. */
const SERVERS = {
  postgres: process.env.AUTHKIT_TEST_POSTGRES_URL,
  mysql: process.env.AUTHKIT_TEST_MYSQL_URL,
};

/**
 * Creates an empty `authkit_test_<name>` database on a real server and returns its URL, or null
 * when the server's URL is not set. Every package uses its own, so they can be tested together.
 */
export async function testDatabase(
  kind: keyof typeof SERVERS,
  name: string,
): Promise<string | null> {
  const server = SERVERS[kind];
  if (!server) return null;
  const database = `authkit_test_${name}`;
  const statements = [`DROP DATABASE IF EXISTS ${database}`, `CREATE DATABASE ${database}`];
  if (kind === "postgres") {
    const client = new pg.Client({ connectionString: server });
    await client.connect();
    for (const statement of statements) await client.query(statement);
    await client.end();
  } else {
    const connection = await mysql.createConnection(server);
    for (const statement of statements) await connection.query(statement);
    await connection.end();
  }
  const url = new URL(server);
  url.pathname = `/${database}`;
  return url.href;
}
