# Development

Note that this document goes roughly in order of increasing importance. This
is done so you can see what is available and also see what scripts may be
automatically run as part of the later-mentioned items.

## Installing/Updating releases

In order to allow old versions to be available along with the `master` version
on our Github Pages-hosted repository, we have added old versions as submodules.

Most users will therefore not want to clone recursively, but for developing,
at least publishing, this may be necessary.

- `npm run submodules`
    - `npm run submodules-init`- This is a *non-recursive* init as we don't
        want the submodules themselves to have their own releases!
        (They will have `releases` with subfolders for versions, but
        no contents.)
    - `npm run submodules-update` - Fetches and merges *non-recursively* and
        merges any changes into `master` (e.g., if an unreleased version branch
        was first added but needed more added to it).

## Building docs

Though the building of docs is automatically run before publishing,
this may also be useful for reference during testing. Build through
`npm run build-docs`.

To start a server and open already built docs, use `npm run open-docs` (or
`npm run open-docs-no-start` if you already have a `start` process
running in another terminal tab).

Or to build *and* open the docs, use `npm run build-and-open-docs` (or
`npm run build-and-open-docs-no-start` if you already have a `start` process
running in another terminal tab).

## Scripts for running after dependency changes

1. Copying files. Some `devDependencies` are incorporated into the svgedit
    repository (and npm package) so that Github or npm hosting services
    can run (without needing to take the much heavier step of bundling all of
    `node_modules`).
    1. `npm run copy`
1. Checking licenses - If updating a dependency or devDependency,
    the project's aggregate license information might change. To get
    this information updated, run:
    1. `npm run license-badges` (Which runs the following commands)
        1. `npm run license-badge` (Only build the license badge containing
            info on this project's license(s) and those of any `dependencies`,
            and the `devDependencies` which are being bundled into the
            repository/npm package.)
        1. `npm run license-badge-dev` (Only build the license badge for this
            project's `devDependencies`. This is probably not of great concern
            unless a project is restrictive in terms of usage--i.e., if a
            dependency is not what is typically considered "open" source.)

The above are run before publishing, but they should be checked whenever
updating dependencies ([`npm-check-updates`](https://github.com/tjunnone/npm-check-updates)
is recommended, especially as our repo is configured to ignore updating
those packages which shouldn't be updated (see `.ncurc.js`)).

## Miscellaneous scripts

1. `npm run compress-images` - Compressing images is not part of other
    preparation routines, as it is time-consuming and should not need
    to be done frequently.
1. `npm run remark` - For linting Markdown. Not of high enough priority
    currently to put into an automated routine.
1. `npm run lint` checks JavaScript with Standard. It also runs before
    `npm test`, followed by `npm run test:types`.

## Opening SVG editor from command line

On a fresh checkout, install dependencies and build the canvas package before
starting the editor. From the repository root, run

```sh
npm ci
npm run build --workspace=packages/svgcanvas
npm start
```

Open
<http://localhost:8000/src/editor/index.html> to test edits interactively.
Use `npm run start:iife` to build and preview the bundled editor instead.
Stop the server before running Playwright so it can use port 8000.

## Adding a canvas menu command

After `await editor.init()`, an embedding application can add a command to
the canvas context menu. For example, this command reports the selection size
in an existing status element.

```js
editor.addContextMenuItem({
  id: 'selection-size',
  label: 'Count selected objects',
  action () {
    const count = editor.svgCanvas.getSelectedElements().length
    statusElement.textContent = String(count)
  }
})
```

Choose an ID distinct from the built-in commands and any other extension
commands. Labels are plain text. The optional `shortcut` string displays a
hint for a shortcut your application already handles.

## Testing and coverage

Use Node.js 26 and run these commands from the repository root on a fresh
checkout, as in [pull request CI](../.github/workflows/onpullrequest.yml):

```sh
npm ci
npm run build --workspace=packages/svgcanvas
npm test
```

Build the canvas workspace before testing so the editor can import
`@svgedit/svgcanvas`. If a suite such as `mainmenu.test.js` fails to resolve
that package, rerun the workspace build. Rebuild it after changing canvas code.

The `pretest` hook runs lint and TypeScript checks. Then Vitest runs the unit
tests with coverage. If they pass, [the browser test runner](../scripts/run-e2e.mjs)
prepares Chromium and the editor build, runs Playwright and reports coverage
with NYC. If Playwright is unavailable, the runner warns and skips browser tests.
Allow network access for the first Chromium download and keep port
8000 available for the preview server.

For a quicker local check after setup:

- Run `npx vitest run tests/unit/mainmenu.test.js` to check one unit test file.
  Substitute the path to the file you changed.
- Run `node scripts/run-e2e.mjs` to check browser interactions in `tests/e2e`.
  Run the full `npm test` sequence for up-to-date unit and browser coverage.
- Run `npx playwright install firefox`, `npm run build` and
  `npx playwright test --browser=firefox` to run the browser tests in Firefox,
  as pull request CI also does. `npm test` only uses Chromium.
