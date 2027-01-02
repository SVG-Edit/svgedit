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

1. Merge the version bump and changelog into `master` and update your local checkout.
1. Install the GitHub CLI (`gh`) and sign in with a GitHub account that can run workflows in `SVG-Edit/svgedit`.
1. From the clean checkout of `master`, run `npm run release` to request the protected on-demand workflow. You can also run it from the Actions tab on `master`, or create a GitHub release from the intended release commit to use the release-triggered workflow.
1. After the build and tests pass, approve the `release` deployment in GitHub Actions. The job checks the npm `latest` tag for each package, publishes `@svgedit/svgcanvas` first, then publishes `svgedit`. The React example is built as part of the project. If a newer version is already tagged `latest`, the job stops before publishing.

### Configure npm Trusted Publishing

An npm maintainer must configure both `svgedit` and `@svgedit/svgcanvas` on npmjs.com.
In each package's **Settings → Trusted publishing**, add two GitHub Actions publishers:

| GitHub organization | Repository | Workflow filename | Environment | Allowed action |
| --- | --- | --- | --- | --- |
| `SVG-Edit` | `svgedit` | `npmpublish.yml` | `release` | `npm publish` |
| `SVG-Edit` | `svgedit` | `npmpublish on demand.yml` | `release` | `npm publish` |

Set up new connections close to the planned release. npm requires a successful first publish within two days of creating each connection. See [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/) for setup and expiry details.
