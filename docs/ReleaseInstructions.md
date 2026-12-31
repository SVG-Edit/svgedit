# Creating a new svg-edit release

## Prepare
1. `npm test` - Must pass before version bump (accessibility tests are currently failing; address or accept the known failure before proceeding).
1. `npm run build` - Must pass before version bump; builds all workspaces and the main editor from the root.
1. Run `npm run check:packages` after building. This checks the root package and
   both workspaces with an npm pack dry run. It fails if a declared `main`,
   `module` or `types` file would be missing. It does not tag or publish.

## Update the main project

1. Run `npm run version-bump` (after tests/builds are green) to bump the root and all workspace package versions together and refresh `package-lock.json`.
   At the prompt, press Enter or type `p` for a patch release, type `m` for a minor release or `M` for a major release. You can also enter a higher version in `x.y.z` format.
1. Update the `CHANGES.md` file with a summary of all changes (adding the version of the new release).

## Publish to npm

1. From the repo root, run `npm run release`. The script will:
    - Confirm the version bump is already done.
    - Confirm `CHANGES.md` has been updated.
    - Run the full release checks (`npm run test-build` → tests, docs, build and package checks); it exits on failure.
    - Ask before creating a release commit and tag (defaults to `v<version>`); declining aborts the publish.
    - Publish all workspaces first, then the root package.

You will need to be a member of the npm group to do this step.

Note: this script is intentionally named `release`, not `publish` - `publish` is a
reserved npm lifecycle hook name, and a root-level script called `publish` gets
re-invoked by `npm publish` itself when the script's own final step publishes the
root package, causing recursive self-invocation.
