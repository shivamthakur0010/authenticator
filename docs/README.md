# Documentation

## Packages

- [core](../packages/core/README.md)
- [password](../packages/password/README.md)
- [express](../packages/express/README.md)

## Choose your database

| Your database or ORM                       | Package                                                                    |
| ------------------------------------------ | -------------------------------------------------------------------------- |
| Prisma                                     | [`@authkit-js/adapter-prisma`](../packages/adapter-prisma/README.md)       |
| Drizzle, on Postgres, MySQL or SQLite      | [`@authkit-js/adapter-drizzle`](../packages/adapter-drizzle/README.md)     |
| TypeORM, on Postgres, MySQL or SQLite      | [`@authkit-js/adapter-typeorm`](../packages/adapter-typeorm/README.md)     |
| Sequelize, on Postgres, MySQL or SQLite    | [`@authkit-js/adapter-sequelize`](../packages/adapter-sequelize/README.md) |
| Kysely, on Postgres, MySQL or SQLite       | [`@authkit-js/adapter-kysely`](../packages/adapter-kysely/README.md)       |
| No ORM: `pg`, `mysql2` or `better-sqlite3` | [`@authkit-js/adapter-sql`](../packages/adapter-sql/README.md)             |
| MongoDB, with the official driver          | [`@authkit-js/adapter-mongodb`](../packages/adapter-mongodb/README.md)     |
| MongoDB, with Mongoose                     | [`@authkit-js/adapter-mongoose`](../packages/adapter-mongoose/README.md)   |
| None, for tests and trying things out      | [`@authkit-js/adapter-memory`](../packages/adapter-memory/README.md)       |

[adapter-test](../packages/adapter-test/README.md) checks an adapter that you write yourself.

## Coming soon

The [roadmap](roadmap.md) lists every planned login method. Each module has a README, and a placeholder on npm with no code yet:

- [otp](../packages/otp/README.md)
- [magic-link](../packages/magic-link/README.md)
- [oauth](../packages/oauth/README.md)
- [passkey](../packages/passkey/README.md)
- [mfa](../packages/mfa/README.md)
- [sso](../packages/sso/README.md)
- [api-keys](../packages/api-keys/README.md)
- [device-approval](../packages/device-approval/README.md)
- [admin](../packages/admin/README.md)
- [guest](../packages/guest/README.md)
- [web3](../packages/web3/README.md)
- [national-id](../packages/national-id/README.md)

## Guides

- [Testing](testing.md)
- [Publishing to npm](publishing.md)
- [Deploying an app](deployment.md)
- [Security](security.md)
- [Writing a plugin](writing-a-plugin.md)
- [Writing a database adapter](writing-an-adapter.md)
