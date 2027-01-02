# Introduction

SVG-Edit has support for extensions. This is a guide for creating
SVG-Edit extensions.

## Means to have extensions loaded

SVG-Edit extensions are standalone JavaScript files that can be either
included in the HTML file, loaded using `setConfig`, or indicated through
the URL (see [ConfigOptions]{@tutorial ConfigOptions} for usage).

To configure which extensions load at startup, call
`svgEditor.setConfig()` before `svgEditor.init()` in the page that
creates the editor. See [Setting options programmatically]{@tutorial ConfigOptions}
for the initialization order.

## AI Design Copilot

Open `index.html?extensions=ext-design-copilot` and choose **SVG-Edit → AI Design Copilot**.
To enable it in an embedded editor, include `ext-design-copilot` in the
`extensions` array before calling `init()`. It is off by default.

Select objects first to limit edits to them. With nothing selected, Copilot
works on shapes and text in the current layer or open group, including nested
SVGs. It skips objects hidden by display, visibility or zero opacity. The scope
uses layout and computed styles. Clipped, masked or unpainted objects can
still be included. Styles apply to individual shapes inside groups. Row and
column commands move whole objects, including groups, in order from left
to right or top to bottom.
The first object stays in place. Spacing uses drawing units before zoom.
Row and column spacing skip the entire selection if an object uses the individual
CSS `scale` property to resize it. Scaling with `transform: scale(...)` is supported.
Check the preview for objects extending beyond the page. Images and linked
copies are not edited directly.

Use **Preview edits** (Ctrl+Enter or Command+Enter), then **Show original**
to compare. **Apply edits** commits the whole preview as one Undo step.
Changing the request discards the preview. Escape or Cancel leaves the
drawing alone. Reopen Copilot if the drawing changes in another view.

These English commands work without a model. Combine style changes with
`and` or a semicolon. Run layout separately.

- `Fill #0d9488 and opacity 70%`
- `Make all circles teal`
- `Replace #123456 with #fff` (matches solid fills)
- `Stroke #123 and stroke width 2px`
- `Increase text by 20%` or `Decrease font size by 10%`
- `Row 16px gap` or `Column 8px gap`

For free-form English requests such as “Give just the circles a warm orange
fill and make the text 15% larger”, use a browser with the on-device
[Prompt API](https://developer.chrome.com/docs/ai/prompt-api) on HTTPS or
localhost. Availability depends on browser, device and permissions.
**Download model** requests a browser-managed download, which can be
several GB. This is optional. No API key or remote inference service is used.

The browser model receives the request, object counts and up to 24 solid
colors. The extension does not send SVG source, labels, IDs or URLs.
Model output is limited to eight validated style edits or one layout command.
Review the proposed edits before applying them. The preview is a standalone
SVG image, so external resources and styles from the embedding page may differ.

## Check a drawing before cutting

Open `index.html?extensions=ext-cut-preview` and choose **SVG-Edit → Check for cutting**.
Select the visible layers you plan to cut. Each warning names the layer and object.
Click an open contour to see the gap between its endpoints. Click a repeated
segment to see where a cutter might travel twice. **Show entire drawing**
returns to the page overview. Close the dialog to edit the drawing and reopen
it to check your changes.

The dimensions describe the page at 96 CSS pixels per inch. For a drawing with
dynamic output, enter the intended page width in millimeters. This sets the
preview scale for the current check. Verify the size in the software that drives
the cutter.

The preview traces paths, lines, polygons, polylines, rectangles, circles and
ellipses. It compares the endpoints of straight segments in either direction
after applying transforms, rounded to six decimal places in drawing units.
Curves are checked for open ends. Partially overlapping lines and duplicate
curves need manual inspection. The preview flags text, images and linked
symbols for separate review and shows the underlying outlines of clipped or
masked shapes. It also flags NaN and Infinity in opacity, stroke opacity and
stroke width attributes.

## Trace an image into editable paths

Choose **SVG-Edit → Trace image** and select a PNG, JPEG or WebP file.
Try a logo, a flat illustration or a scan of a pen drawing. The original and
vector preview appear side by side. Tracing runs in a local web worker.
The extension does not upload or embed the source file. Use images up to
16 megapixels, 8,192 pixels per side and 32 MiB. For large images, the browser
is asked to resize during decoding. Changing or clearing the drawing closes
the preview to prevent inserting artwork into a different document.

- **Color** limits the palette to 2–12 colors. Choose a swatch below the
  controls to recolor every region of that color. **Remove background**
  hides regions of the most common opaque border color connected to the frame.
  Enclosed regions of the same color remain.
- **Black and white** traces dark pixels as ink on a transparent background.
  Adjust the threshold or choose **Trace light areas** for a dark background.
- **Detail** limits the longest side to 160, 320 or 640 pixels. **Smooth and
  simplify** reduces nodes and rounds gentle bends. Set it to zero to keep
  pixel edges. Turn off **Ignore tiny shapes** to keep regions smaller than
  four sampled pixels. When filtering is on, adjacent colors absorb these
  specks. Transparent holes remain transparent.

The preview reports the path count, outline points and approximate SVG size before
import. **Insert paths** centers the result on the page and selects the
editable paths. Undo removes the whole import in one step. Cancel or Escape
leaves the drawing unchanged.

The trace uses solid fills. Pixels below half opacity become transparent.
Detailed photographs can produce too many paths. If the preview exceeds
1,500 paths, 40,000 points or the processing budget for complex edges,
reduce the detail or number of colors.
Embedded editors that customize the extension list can load
`ext-image-trace` alongside `ext-opensave`.

## Serving extension assets

A `userExtensions` entry tells the editor which JavaScript module to import.
It does not copy the extension's files to your web server. Deploy the build
output, including any separately emitted images or data files, with its
directory structure intact.

For example, if you serve a palette extension and its swatches under
`/addons/palette/`, the host page can give the extension both URLs:

```js
svgEditor.setConfig({
  userExtensions: [{
    pathName: '/addons/palette/palette.js',
    config: { swatchesUrl: '/addons/palette/swatches.json' }
  }]
})
```

The extension's `init({ swatchesUrl })` can then call `fetch(swatchesUrl)`
even when the editor page lives in a different directory. If a bundle
provides a relative asset filename instead, resolve it against the extension
module's `import.meta.url`, not the editor page. Assets inlined in the bundle
do not need a separate file on the server.

## Basic format

This is the general format for an extension:

```js
export default {
  name: 'extensionname',
  init (_methods) {
    return extensionData
  }
}
```

Extensions must export an object. (For the API docs of this object, see
[ExtensionObject]{@link module:SVGEditor.ExtensionObject}.)

The first property on the object exported above, `name`, is the unique
ID for this extension. It can actually be omitted, in which case the
ID (not shown visually) will instead be determined from the file name
(omitting the initial "ext-" and ending ".js"). These are not displayed
visually, so the only purpose is to avoid name conflicts with other
extensions.

The other property above (`init`) is a function (see
[`ExtensionInitCallback`]{@link module:svgcanvas.ExtensionInitCallback}
for its API) that is supplied methods and variables from svgCanvas (see
[`ExtensionArgumentObject`]{@link module:svgcanvas.ExtensionArgumentObject})
and can return an object that includes properties and functions that may
be required for further processing by
the extension, depending on the type of methods desired by the extension
being added. See [`ExtensionInitResponse`]{@link module:svgcanvas.ExtensionInitResponse}
for API documentation on the response type(s) available for `init`.

Its `this` value is bound to the editor, so
[those methods]{@link module:SVGEditor} are also available.

In order to await execution of set-up such as calls to `langReady` and
`svgIcons`, the callback `callback` can be added to the object returned with
the call to `init`. The callback is invoked upon addition of the extension,
or, if svgicons are set, then after the icons are ready. See
[`ExtensionInitResponse#callback`]{@link module:svgcanvas.ExtensionInitResponse#callback}
in the API for more on this.

## Example

The basic Hello world extension (in `/editor/extensions/ext-helloworld.js`)
can be seen as an example on how to create a basic extension. This extension
adds a "mode" button to the bottom of the left panel that changes the mode,
then shows a "Hello world" message whenever the canvas is clicked on. See
[extension in action](https://svg-edit.github.io/svgedit/releases/latest/editor/svg-editor.html?extensions=ext-helloworld.js).

The basic structure of this extension looks like this:

```js
export default {
  name: 'helloworld',
  init () {
    return {
      svgicons: 'extensions/helloworld-icon.xml',
      buttons: [ { /* ... */ } ],
      mouseDown () {
        // ...
      },
      mouseUp (_opts) {
        // ...
      }
    }
  }
}
```

Note how the returned properties may include information on the buttons,
as well as the functions that should be run when certain events take place.

The "Hello World" extension also demonstrates internationalization (see
the next section).

## Internationalization of extensions

The locale files for extensions (which need translation as with the main
locales) are hosted in `editor/extensions/ext-locale/<ext name>/`.

Both `addLangData`
([JSDocs]{@link module:svgcanvas.ExtensionInitResponse#addLangData})
(invoked early)
and `langReady`
([JSDocs]{@link module:svgcanvas.ExtensionInitResponse#langReady})
are passed objects with an `importLocale` function
([JSDocs]{@link module:SVGEditor~ImportLocale}) (as well as
`init`--see the Basic Format section) that you can use to
import your own extension locales hosted in the above-mentioned directory.

The `importLocale` function will use the detected locale and detected
extension name by default (no need for arguments), and returns a
`Promise` that will resolve to the locale strings found within a
file you place at:

`${svgEditor.curConfig.extPath}ext-locale/<extNameWithoutExtPrefix>/<lang>.js`
(`<lang>` is the detected `lang` returned on
[`langReady`]{@link module:SVGEditor.ExtensionVars_langReady} and
`<extNameWithoutExtPrefix>` is your extension name without the initial
required "ext-" prefix and without the trailing ".js").

The resolved `Promise` value is expected to adhere to
[`LocaleStrings`]{@link module:locale.LocaleStrings} (as with SVGEdit's
global locale files).

One may return a Promise (including by `async`/`await`) waiting for
`importLocale` to resolve so as to delay further processing until complete.

You could also use your own means to store and retrieve locale data for
your extension (and
[`importSetGlobalDefault`]{@link module:importModule.importSetGlobalDefault}
is available should this be of assistance) in which case the `global`
property should follow the format
`svgEditorExtensionLocale_<extNameWithoutExtPrefix>_<lang>` to avoid global
naming conflicts in the non-modular version of SVGEdit.

```js
import { importSetGlobalDefault } from '../external/dynamic-import-polyfill/importModule.js';

// ...

(async () => {

  const url = `${svgEditor.curConfig.extPath}ext-locale/<extNameWithoutExtPrefix>/<lang>.js`
  const localeStrings = await importSetGlobalDefault(url, {
    global: 'svgEditorExtensionLocale_imagelib_' + lang
  })

  // Use `localeStrings`
  console.info(localeStrings)

})()
```

In addition to your own extension's locale strings,
[`langReady`]{@link module:svgcanvas.ExtensionInitResponse#langReady}
also has access to the global internationalization strings through the
`uiStrings` property on the object passed to it (see
[event:ext_langReady]{@link module:svgcanvas.SvgCanvas#event:ext_langReady}).

See also [LocaleDocs]{@tutorial LocaleDocs}, including for information on
formatting of locale strings (the current lack of any standard beyond a
convention of using brackets for variables).

## Creating buttons

Buttons can appear either in the "mode" panel (left panel) or the "context"
panel (top panel, changes depending on selection). Their icons can
either consist of SVG icons (recommended) or just raster images.

Each button is an object (added to the
array "buttons" on the object returned by the extension's `init` method).
Its properties are outlined at
[`SVGEditor.Button`]{@link module:SVGEditor.Button}.

## Creating SVG icons

The SVG-Edit project uses icons created using basic SVG (generally
using SVG-Edit as design tool), and extensions are encouraged to do so
too. This allows the interface toolbars to be resized and icons to be
reused at various sizes. If your extension uses multiple icons, they can
all be stored in the same file. To specify icon file used, set the path
under the extension's returned `svgicons` property.

An SVG icon file is an XML document that consists of a root SVG element
with child group elements (`<g></g>`). Each of these has an ID that
should match the ID specified in the associated button object.
Its content should be the SVG source of the icon. See the "Hello World"
icon as an example.

For further information, see the SVG Icon Loader project.

## Creating context tools

Context tools appear in the top toolbar whenever a certain type of
element is selected.

These are added by the extension returning an object with the
property "context_tools". See [this object's API]{@link module:SVGEditor.ContextTool}
for details.

## SVG-Edit extension events

See [Events]{@tutorial Events} for the events that lead to the triggering
of extension callbacks. (Mostly of relevance for developers of SVGEdit itself.)

## Helpers

A variety of properties and methods can be accessed within extensions.

### `svgCanvas` properties and methods

These are supplied in an object through the first parameter of the
extension function (see "methods" variable in above example).

See
[`ExtensionArgumentObject`]{@link module:svgcanvas.ExtensionArgumentObject}.
Note that this object also has these
[surfaced private methods and properties from Canvas]{@link module:svgcanvas.PrivateMethods}.

### `svgEditor` public properties and methods

The `this` value of the `init`
([JSDocs]{@link module:svgcanvas.ExtensionInitCallback}) method
is the [Editor object]{@link module:SVGEditor}. Its methods may be invoked
from on `this` within that method.
