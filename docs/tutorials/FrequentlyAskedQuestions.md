**NOTE: The following may contain or reference outdated content.**

**Why did the color space move from `<defs>` to my gradients?**

When you open a drawing, SVG-Edit puts the inherited `color-interpolation`
value on each gradient that uses it. This keeps the colors the same when
you edit the fill and lets you add new gradients with their own color space.

**How can I make a sheet of labels?**

Select the artwork for one label and choose **Repeat Selection** in the
main menu. For a sheet of twelve labels, enter 3 columns and 4 rows.
The dark cell in the preview represents the original. The other eleven
cells are editable copies. One Undo removes all eleven.

The horizontal and vertical steps measure the distance between matching
points on adjacent labels in SVG units. For a label 80 units wide with
a gap of 5, set the horizontal step to 85. A negative step places copies
to the left or above the original. The grid can contain up to 100 cells.
For complex artwork, try fewer copies. Keep the selection in one unlocked
layer or group, and avoid CSS transforms that override the grid positions.
If a label mixes straight text with text on a curve, group the label and
its path before repeating them so each copy has its own curve.

**How can I replace repeated labels?**

Choose **Find and Replace Text** and enter a literal phrase. To replace
“Bus” while keeping “Business” and “Minibus” intact, check **Whole words
only**. This option uses your browser’s word boundaries when available.
Combine it with **Match case** to leave “BUS” unchanged too.

The preview lists matches by layer, including hidden layers.
Uncheck any lines to leave alone and choose **Replace checked**. Leave
the replacement empty to remove the matching text. Undo restores all
changed labels together. A replacement uses the first matched character’s
formatting. Searches stop at positioned line breaks and skip layer names,
descriptions and text in definitions.

**Q: Why am I not able to export?**

A: It is possible you have a popup-blocker such as AdBlock Plus installed.

**How can I switch layers or hide them with the keyboard?**

In the Layers panel, press **Tab** from **Find layer** to reach the first
visibility button. Press **Space** or **Enter** to show or hide that layer.
Tab to a layer name and press **Enter** to edit that layer. Locked layers
still have visibility buttons, but you must unlock them to select them.

**How do I work on one layer without the others in the way?**

Right-click the layer in the Layers panel and choose **Show Only This Layer**.
You can also open **More Options** to isolate the current layer. Choose
**Show All Layers** to reveal every layer, including ones you had hidden
earlier. Use **Undo** to restore the previous visibility settings instead.
Saving the SVG keeps the visibility you see.

**How can I select objects with the same color or shape?**

Right-click a single shape or text object and choose **Select same fill**,
**Select same stroke** or **Select same type** to select matching objects in
the current layer. Enter a group first to select within that group. Fill and
stroke compare the paint, including inherited colors, independently of opacity
and stroke width. Choose **Select same stroke width** to match line weights
regardless of color. It compares the computed width before transforms and
ignores shapes with no stroke or a zero width.

**How can I export just the selection or one file per layer?**

Open **Export selection or layers**. Choose **Selection** or a named layer for a
single SVG. Choose **Visible layers (ZIP)** for one SVG per visible layer.
Files keep their positions on the original page so they can be overlaid.
Numbered filenames keep duplicate layer names distinct. Exporting a hidden
layer individually makes it visible in its file. The drawing and its Save
destination stay unchanged. Linked images still need their original sources.

**Q: How can I make SVG-edit save files on my server?**

A: As of SVG-edit 2.5.1, an extension is available that overrides the
default open/save behavior and instead uses PHP files to allow proper
open/save dialog boxes. You can include the extension by adding
`ext-server_opensave.js` to the `curConfig.extension` array
or through other methods mentioned on our [ConfigOptions]{@tutorial ConfigOptions} page.

For other server-saving behavior you may wish to modify
`ext-server_opensave.js` or the `filesave.php` file, both available
under `editor/extensions/`.

**How can I describe a drawing for screen reader users?**

Open **Document Properties** and enter a short title and a description.
For a chart, describe the trend or takeaway. SVG-Edit saves this text in the
drawing's own `<title>` and `<desc>` elements. Descriptions on individual
shapes stay separate.

**Q: How can I serve SVG graphic editor from my own server?**

A: You need to download the latest version to your server and unzip.
The exact commands/instructions are here: {@link https://visihow.com/Improve_your_user's_experience_by_adding_svg_graphic_editor_to_your_website_in_less_than_2_minutes}

**How do I read a tall drawing from top to bottom?**

Open the zoom menu at the bottom of the editor and choose **Fit to page width**.
The top of a tall page stays in view so you can scroll down to read it.
Choose **Fit to canvas** to see the whole page again.

**Q: How can I help?**

A: See [Testing](../Testing.md) and [ReleaseInstructions](../ReleaseInstructions.md).

<!-- The remaining should be moved to Editor.md as documentation,
  assuming they are still valid -->

**Q: How can I set the stroke to 'none'?**

A: Shift-clicking palette squares sets the Stroke paint value. Thus,
you can `shift-click` on the None box (red x on white background) to
clear the Stroke paint.

**Q: How can I select an element when it's hidden or behind another one?**

A: Select an object. `Shift+O` will select the previous object `Shift+P`
will select the next object. Using the wireframe mode may also help in
seeing hidden objects.

**Q: How can I select everything except a few objects?**

A: Select the objects you want to leave out, then press `Shift+A` to invert
the selection. This works on visible objects in the current layer or the
group you are editing. Press `Shift+A` again to reverse it.

**Q: How can I edit shapes that have been grouped?**

A: Double-click the group and you will shift the editing context to the
group. The rest of the image will not be editable while you are in the
group context. Once you are done editing inside the group, press Escape.

**Q: Can I trace over a raster (PNG, JPEG...) image?**

A: Yes, there are two methods you can use as of SVG-edit 2.4.

1. Go to the Document Properties, and enter the URL of the image under
  "Editor Background". This image will then fill the background without
  being saved as part of the image.
1. Add a layer from the layer panel. Then draw a raster image (image icon)
  and enter your URL. Add another layer above it for drawing. Click the
  padlock beside the image layer to keep the image in place while tracing.
  You can still hide and show it. Unlock the layer to select its objects,
  move artwork into it or merge it. Keep at least one layer unlocked.
  If Fit to Content would move a locked reference, unlock it first.

Layer locks last until you reopen the drawing. They do not change the saved
file or prevent undoing earlier edits.

**Q: Why do unlocked layers sometimes stay separate when I merge them?**

A: An imported SVG can have artwork between layers, for example a
`<switch>` that chooses text based on the viewer’s language. Merge Down
leaves those layers separate to keep that artwork in the same stacking
order. Merge All checks every pair before merging any layers. Definitions
such as gradients between layers are fine.

**Q: How do I copy the style of an object to other(s)?**

A:

- Select the object you want to copy the style from. You'll see its Fill and
  Stroke style attributes displayed in the bottom toolbar.
- Holding Shift to keep the first object selected, select one or several
  other objects.
- Open the colorpicker by clicking on the color blocks in the bottom
  toolbar. If you want to copy the fill, select the Fill block. If you
  want to copy the stroke, select the Stroke block.
- Hit "Ok" in the colorpicker

The other objects will get the Fill or the Stroke of the first object.
