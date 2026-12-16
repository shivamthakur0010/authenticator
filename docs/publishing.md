# Publishing to npm

## Before the first release

1. Create an npm account and an organization at [npmjs.com](https://www.npmjs.com). The organization's name is your scope.
2. Replace the placeholder scope. Change `my-scope` in this command to yours, then run it from the repository root:

   ```sh
   grep -rl --exclude-dir={node_modules,dist,.turbo,.git,generated} "@yourscope" . \
     | xargs perl -pi -e 's/\@yourscope/\@my-scope/g'
   ```

3. Update the links between packages, then check everything:

   ```sh
   pnpm install
   pnpm format
   pnpm build && pnpm lint && pnpm typecheck && pnpm test
   ```

4. Commit the result.

## Publish from your computer

1. Sign in with `npm login`.
2. Describe the change. Skip this for the first release, because `.changeset/first-release.md` already does it.

   ```sh
   pnpm changeset
   ```

   Choose **patch** for fixes and **minor** for features. While the version is below 1.0, also use **minor** for breaking changes.

3. Update the versions and changelogs:

   ```sh
   pnpm changeset version
   ```

4. Check, then commit. pnpm only publishes from a clean `main` branch.

   ```sh
   pnpm build && pnpm lint && pnpm test
   git add -A
   git commit -m "Version packages"
   ```

5. See what would be published, then publish:

   ```sh
   pnpm -r publish --access public --dry-run
   pnpm -r publish --access public
   ```

   pnpm skips versions that are already on npm, so if it stops halfway you can run it again.

6. Tag the release and push:

   ```sh
   pnpm changeset tag
   git push --follow-tags
   ```

## Publish from GitHub

Set this up once:

1. Create an npm access token that can publish to your scope without a one-time password.
2. In the repository, open **Settings → Secrets and variables → Actions** and save it as `NPM_TOKEN`.
3. Under **Settings → Actions → General**, allow GitHub Actions to create pull requests.

Then, for each release:

1. Run `pnpm changeset` on your branch and commit the file it creates.
2. Merge your pull request. The [release workflow](../.github/workflows/release.yml) opens a version pull request.
3. Merge that one. The workflow runs the tests and publishes.

The workflow does not create git tags. Run `pnpm changeset tag` yourself if you want them.

## Check the release

In an empty folder:

```sh
npm init -y
npm install @yourscope/auth-core
node --input-type=module -e 'import("@yourscope/auth-core").then((m) => console.log(typeof m.createAuth))'
```

It should print `function`.

## If a release is broken

Publish a fixed patch version, and warn people about the broken one:

```sh
npm deprecate @yourscope/auth-core@0.1.1 "Broken release. Use 0.1.2."
```

A published version number can never be used again, even if you unpublish it.
