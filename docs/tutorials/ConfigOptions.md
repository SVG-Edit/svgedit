# Introduction

SVG-edit has several options that can be overridden either by adding URL
parameters or by setting the options in JavaScript (since v2.5).

Options may be divided into "config" (which is not meant to be customized
via UI by the user) and "preferences" (which are meant to be customized
by UI).

See the API definition of
[Config]{@link module:SVGEditor.Config}
for the allowable values, defaults, and uses of config.

See the API definition of [Preferences]{@link module:SVGEditor.Prefs}
for their information.

A few among these options related to paths are disallowed via URL though
they can still be set by `svgEditor.setConfig()` (since v2.7).

These are covered in the sections below.

One may preload a file. See "Preloading a file" below.

One may also configure stylesheets expected by the default HTML
(`svgedit-custom.css` (v3.0+) or `custom.css` (v2.8))).

One may also add stylesheets programmatically (since v3.0).
See "Customizing stylesheets" below.

## How to set the options

### Setting options programmatically

SVGEdit no longer loads `svgedit-config-iife.js` or `svgedit-config-es.js`
automatically. To set defaults for everyone using your installation, edit
the module script in `index.html` (`src/editor/index.html` in the source tree).
Call `svgEditor.setConfig()` after creating the editor and before
`svgEditor.init()`. The container element must already exist.

For example, this starts a new document at 320 × 240 with a blue fill
and extra space around the canvas:

```js
import Editor from './Editor.js'

const svgEditor = new Editor(document.getElementById('container'))
svgEditor.setConfig({
  dimensions: [320, 240],
  canvas_expansion: 5,
  initFill: { color: '0000FF' }
})
svgEditor.init()
```

If you use `iife-index.html`, keep its existing constructor and put the
same options in its `setConfig()` call.

#### Rounding coordinates on save

After the canvas is initialized, use its save option to change coordinate
precision: `svgEditor.svgCanvas.setSvgOption('round_digits', 4)`. With
this setting, Save and Save As write a rectangle's x coordinate of
`90.123456` as `90.1235`. Use an integer from 0 to 100; other values use
the default of two decimal places. Fractions of a bounding box, such as the
`x1` of most gradients, always keep at least six. This is a canvas option, not
a URL parameter or an Editor Preferences control.

#### Overwrite configuration

For programmatic config setting, one may optionally pass (another)
object to `.setConfig()` as the second argument to further adjust
configuration behavior.

If an `overwrite` boolean is set to `false` on this additional object,
it will, as occurs with all URL type configurations, prevent the current
configuration from overwriting any explicitly set previous configurations.
The default is `true` except for URLs which always are `false`.

To let users override these defaults via the URL, pass
`{ allowInitialUserOverride: true }` as the second argument to
`setConfig()`. For example, to provide a default size that can be
overridden, use this call in place of the one above:

```js
svgEditor.setConfig({ dimensions: [320, 240] }, { allowInitialUserOverride: true })
```

### Setting options via URL

The same options from the "Setting options programmatically" section can be
set in the URL as follows:

```
.../index.html?dimensions=300,240&canvas_expansion=5&initFill[color]=0000FF
```

### Optional clipboard buttons

Set `showClipboardButtons: true` before `svgEditor.init()`, or include
`?showClipboardButtons=true` if the installation permits URL config. This
adds Cut, Copy and Paste in Place beside Undo and Redo. The default is off.
The controls use SVG-Edit's existing clipboard, not the system clipboard.

## Priority of programmatically-set config vs. URL config

If options are set both using `.setConfig()` as well as in the URL, the
`.setConfig()` value will be used (as of v2.7). (The reverse was true in
  previous versions but was changed for security reasons.)

See section "Overwrite configuration" above on changing this behavior.

## Note to developers of SVGEdit on preferences vs. configuration

Those items marked as preferences are intended to be configuration items
which can also be set via the UI (and specifically via Editor Options
except where mentioned). Config and preferences should therefore not
share the same name.

There are, however, some items set in the UI which are currently
stored as config, whereas a few "preferences" are not meant to be set
by the user. A future version may adjust these types.

## Preloading a file

It is possible to start the editor with preloaded SVG file, using either
of the following approahces.

### Preload a file (Programmatically)

To skip restoring saved content at startup, set `noStorageOnLoad` to
`true` before calling `svgEditor.init()` and leave `forceStorage` off.
With these settings, a previous opt-in alone won't save the new drawing
to browser storage when the page closes. Users can still opt in to saving
the drawing through the storage prompt during the current session.

```js
// Serialized string:
svgEditor.loadFromString('<svg xmlns="...">...</svg>')

// Data URI:
svgEditor.loadFromDataURI('data:image/svg+xml;base64,...')

// Local URL:
svgEditor.loadFromURL('images/logo.svg')
```

### Preload a file (by URL)

As a URL parameter, one can pre-load an SVG file in the following manner:

```js
// Data URI
location.href += '?source=' + encodeURIComponent('data:image/svg+xml;utf8,' + svgText)

// Data URI (base 64):
location.href += '?source=' + encodeURIComponent('data:image/svg+xml;base64,' + svgTextAsBase64) // data%3Aimage%2Fsvg%2Bxml%3Bbase64%2C ...

// Local URL:
location.href += '?url=' + encodeURIComponent('images/logo.svg') // images%2Flogo.svg
```

**Note:** There is currently a bug that prevents data URIs ending with
equals (=) characters from being parsed. Removing these characters seem
to allow the import to work as expected.
<!-- Todo: Is this still occurring? -->

## Customizing stylesheets

As of version 3.0, stylesheets can be indicated dynamically (and
asynchronously loaded though applied serially) via
`svgEditor.setConfig({stylesheets: [...]})`.

To add your own stylesheets along with the default stylesheets, ensure
`"@default"` is present in the array along with your own. For example:

```js
svgEditor.setConfig({ stylesheets: [ '@default', 'myStylesheet.css' ] })
```

(In version 2.8, the CSS file `editor/custom.css` was included by default,
whether the file existed or not. With version 3.0, the move was made to
be fully modular and let plugins add their default stylesheets to
`$.loadingStylesheets` which SVGEdit would load dynamically, so that HTML
would not need to indicate such style-information in a non-modular fashion.)
