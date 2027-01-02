# SVG-Edit CHANGES

## Unreleased
- Fix: flipping a shape or accepting the color picker keeps gradient geometry inherited through a percent-encoded link.
- Fix: ungrouping preserves clip paths and masks referenced by quoted URLs containing parentheses.

## 7.6.0
- Feature: trace a local image into editable SVG paths with a live preview (#1682).
- Fix: Find and Replace cancels an outdated preview when a new text span splits a match.
- Fix: confirming text with an input method in Find Layer no longer selects the highlighted layer prematurely.
- Fix: highlighting a layer dims other layers even when an important CSS rule sets their opacity.
- Fix: clearing the gradient opacity field or entering an invalid percentage keeps the last valid opacity.
- Fix: accepting a solid color without changing its opacity preserves fractional percentages.
- Fix: Bold and Italic can turn off formatting supplied by a CSS font rule.
- Fix: zoom arrows step from the percentage just typed, even before leaving the field.
- Fix: setting ellipticity back to zero restores a circular radial gradient.
- Fix: dragging the gradient opacity slider previews and applies the same percentage shown in the field.
- Fix: holding the S key triggers Save once per press.
- Fix: exported selections and layers keep markers applied by CSS selectors that depend on omitted siblings.
- Fix: selecting a group updates the common stroke dash, cap and join controls.
- Fix: the rectangle corner radius field accepts a typed length such as `0.5in`.
- Fix: switching shape library categories keeps the latest selection when requests finish out of order.
- Fix: adding a middle marker keeps the line color and avoids a fill even with important CSS rules for polylines.
- Fix: flipping a shape keeps the fallback color following its gradient URL.
- Fix: moving toolbar buttons keeps a single keyboard shortcut and removing them releases the shortcut.
- Fix: linked SVG imports keep styles scoped to the original root ID, including selectors such as `svg#logo`.
- Fix: typing a rotation smaller than one degree keeps Reorient Path available.
- Fix: a zero stroke width keeps single line segments visible when CSS supplies the path geometry.
- Fix: entering a length in the unitless Blur field no longer removes the existing filter.
- Fix: the color picker shows the fallback color when a referenced gradient is missing.
- Fix: changing stroke dashes, caps or joins overrides CSS and restores the original styling on Undo.
- Fix: flipping a shape no longer duplicates the IDs of its gradient stops.
- Fix: editing shape opacity overrides style rules and Undo restores the original styling.
- Fix: the radial gradient picker shows a saved focus point and keeps it editable when switching tabs.
- Fix: undo after saving brings back artwork and descriptions referenced inside a removed definition.
- Fix: the gradient picker displays percentage radii as numbers and preserves user-space percentages on edits.
- Fix: Cut Preview uses the displayed position, size and corner radii of rectangles styled with CSS.
- Fix: the rulers show `0` instead of `0K` at the origin when their numbers have decimals, as in inches.
- Fix: Cut Preview follows path data set by CSS, including paths hidden with `d: none`.
- Fix: the gradient picker shows the saved spread method and keeps your selection when switching gradient types.
- Fix: the eyedropper copies the miter limit so sharp stroke joins keep their shape.
- Fix: a stroke width of 0 no longer hides lines, two point polylines, single straight segment paths, or polylines and open paths without a fill, including those in a group or a multiple selection; filled shapes with an area and closed paths still take 0.
- Fix: moving a connected shape leaves space for arrowheads when CSS sets the markers or stroke width.
- Fix: moving, aligning or pasting a shape together with a `use` of it, or a path together with its text, no longer moves the `use` or the text twice.
- Fix: opening and saving an SVG keeps paths drawn with the inline CSS `d` property.
- Fix: opening and saving an SVG keeps paths hidden by inline `d: none` without losing their geometry.
- Fix: saving a drawing keeps styles applied through class names beginning with `se_`.
- Fix: stepping a fractional value up and back with the arrow keys preserves the original value, including rotation angles.
- Fix: opening or importing an older drawing removes invalid `NaN` opacity from shapes and style sheets while keeping valid opacity values.
- Fix: adding an underline, overline or strikethrough works on labels with an explicit text-decoration of none.
- Fix: toggling a text decoration recognizes mixed-case keywords and leaves CSS variable names intact.
- Fix: when applying a gradient through the canvas API, an empty `href` takes precedence over `xlink:href`. Legacy links still work with any XLink prefix.
- Fix: percentage gradient stops appear in the right place and can be dragged even without IDs.
- Fix: gradient handles show their starting positions and follow edits to the coordinate fields.
- Fix: the zoom arrows keep fractional percentages and stop zooming out at 0.1%.
- Fix: clearing the zoom field or typing an invalid percentage no longer jumps to 10%.
- Fix: the grid stays visible as separate lines when zooming out to 0.1% on large drawings.
- Fix: the disabled rectangle and ellipse tools stay inactive when clicked or chosen with R or E.
- Fix: scrolling sideways with Alt held no longer zooms in on the drawing.
- Fix: after opening a drawing, the zoom field and arrows start at the new drawing's zoom level.
- Fix: importing an SVG keeps gradients referenced by percent-encoded URLs in attributes and style sheets.
- Fix: opening SVG text respects the font shorthand when it resets kerning, font features and variable font settings.
- Fix: opening and saving a drawing keeps the clip path and mask on a reused symbol.
- Fix: holding a shortcut key toggles grouping, wireframe, Layer View, bold or italic only once per press.
- Fix: the eyedropper copies the position of the dashes along a dashed stroke.
- Fix: the eyedropper can replace a dashed outline set by CSS with a solid or differently dashed one.
- Fix: Find and Replace recognizes whole words across styled spans with a zero vertical offset.
- Fix: Find and Replace cancels the edit if a checked result is on a layer locked after preview.
- Fix: accepting a gradient stop without changing its color keeps the transparency in an RGBA color.
- Fix: accepting a gradient with zero fill opacity keeps it transparent.
- Fix: rounding coordinates on save keeps the lengths and positions of dashes measured relative to pathLength.
- Fix: path nodes follow the pointer on scaled layers, and their handles line up inside nested SVGs in Firefox.
- Fix: Cut Preview uses the displayed center and radii of circles and ellipses styled with CSS.
- Fix: moving a shape keeps its position relative to the pointer when its coordinates use CSS variables defined on the shape.
- Fix: position arrows can move shapes through zero and step from negative coordinates without jumping to 1.
- Fix: closing a loading prompt after the user cancels it no longer opens it again.
- Fix: closing the editor warns about a text edit while the cursor is still in the label, even after cancelling an earlier close.
- Fix: the paint picker recognizes gradients whose IDs need quotes in CSS URLs, such as `ink(1)`.
- Fix: editing gradient stops keeps transparent and partially transparent colors at their original opacity.
- Fix: the rotation angle shown in the top bar adds up every rotation of a shape, such as `rotate(30) rotate(20)`, as the drawing does.
- Fix: saving preserves tabs and line breaks in SVG attributes, including custom data used by style sheets.
- Fix: saving keeps empty data attributes on the root SVG so styles that depend on their presence still apply.
- Fix: Undo works after ungrouping or importing shapes that include XML comments.
- Fix: aligning a rotated rectangle accounts for rounded corners specified with units or a CSS pixel radius.
- Fix: fitting the page keeps text on a path in place when the same label also has separately positioned words.
- Fix: changing a star's points keeps it in place, even on a rotated star or a copy reduced to one tip.
- Fix: opening a drawing preserves small capitals, ligatures and number styles set with CSS font variant properties.
- Fix: double-clicking a word while editing text selects the whole word, including accented letters and non-Latin scripts.
- Fix: typing and replacing styled text keep emoji and accented letters intact when saving and reopening the drawing.
- Fix: rounding coordinates on save keeps sharp stroke corners from turning into bevels.
- Fix: changing one arrowhead takes one Undo step and leaves shared arrowheads at the other end intact.
- Fix: editing a group dims surrounding artwork whose opacity comes from a style sheet without saving the temporary change.
- Compatibility fix: images with automatic width or height are visible and editable again in Chromium 158.
- Fix: clicking a right-to-left letter places the cursor on the side you clicked.
- Fix: temporary panning releases the drawing tool on window blur and ignores middle clicks outside the canvas.
- Fix: releasing Space keeps the drawing tool after a tap or multiple pan drags, even if focus moved to a field.
- Fix: a setting turned off in the URL, such as `?showRulers=false`, stays off instead of being turned on.
- Fix: a file that finishes opening late no longer replaces a newer drawing or its save destination.
- Fix: opening a drawing keeps the inner circle (`fr`) and the color space (`color-interpolation`) of gradients.
- Fix: saving an SVG sprite keeps named symbols that other files use.
- Fix: gradients keep the color space inherited from `<defs>` when you open a drawing and edit the fill.
- Fix: duplicating a layer or group keeps links to shapes inside the copy working after the original is deleted.
- Fix: renaming a shape keeps its fill, stroke and other styles set by ID selectors in the drawing.
- Fix: exporting a selection keeps paint from CSS `:has()` rules that depend on omitted artwork.
- Fix: exporting a page with fractional dimensions keeps the final row and column, even for pages narrower or shorter than a pixel.
- Fix: PNG and PDF exports no longer report missing dashed lines, blur or embedded HTML that the browser renders.
- Fix: opening and saving an SVG keeps the order of mixed right-to-left and left-to-right text that uses `unicode-bidi`.
- Fix: opening a drawing keeps the color, style, thickness and offset of text underlines.
- Fix: opening a drawing keeps the capitals, shadow, kerning and orientation that a style gives to text.
- Fix: pressing Z switches to the Zoom tool as shown in its tooltip.
- Fix: the URL of an image can be typed again, and the field shows the URL of the selected image.
- Fix: a pasted group keeps its own gradients and filters when a local URL uses an ASCII escape such as `%5F`.
- Fix: copying a very small rotation from a group to its children keeps the offset from the rotation center.
- Fix: fitting a large page or selection uses tenths of a percent so the drawing fits even below 1% zoom.
- Fix: zooming to the selection or layer fits the visible artwork at its position and scale on the page.
- Fix: zoom fitting and page alignment account for the page viewBox, its alignment and SVG or CSS transforms on the page and layers.
- Fix: drawing a star or polygon follows the pointer when the zoom is not 100%.
- Fix: opening a drawing in Firefox keeps the size of patterns with percentages in a nested SVG or a symbol.
- Fix: undo brings back an arrowhead or other marker that was removed or replaced, and removing one keeps it on other shapes that use it.
- Fix: undo after saving brings back gradients and filters referenced by escaped IDs or lists of URLs.
- Fix: distributing shapes with room between them keeps the selection in place even when a smaller shape starts inside a larger one.
- Fix: the position fields show 0 instead of `null` for a shape without a position, work for a `<switch>`, and convert percentages when the unit is not px.
- Fix: select and hide layers with identical titles independently, keeping their original titles when saving.
- Fix: a drawing with a shape whose ID starts with `conn_` opens again.
- Fix: use a layer's own title instead of a shape's tooltip and allow untitled layers to be renamed and restored with Undo.
- Fix: editing a group dims layers with percentage opacity correctly, and ungrouping keeps faint shapes from rounding to zero opacity.
- Fix: opening a drawing keeps CSS transforms with units, such as `style="transform: rotate(45deg)"`.
- Fix: moving a main menu item no longer duplicates its keyboard shortcut, and removing it releases the shortcut.
- Fix: disabled main menu items no longer respond to clicks, and shortcuts skip disabled or hidden commands.
- Fix: the shortcuts Ctrl+Shift+arrow, Ctrl+Shift+[, Ctrl+Shift+] and Ctrl+Shift+L work, and undo and redo use the Command key on a Mac.
- Fix: opening a drawing keeps raised and lowered text in place, including labels aligned to a path.
- Fix: opening a drawing keeps text on the right side of a path, and text with a path of its own.
- Fix: switching Layer View off keeps the layers hidden that were hidden before.
- Fix: opening a drawing keeps artwork visible outside a nested SVG when it specifies `overflow="visible"`.
- Fix: copies of a nested SVG keep their position and size when its group is removed.
- Fix: resizing a group, image or other shape that has a scale follows the pointer.
- Fix: when editing a scaled group, resizing a translated, scaled or mirrored shape keeps the opposite corner in place.
- Fix: dragged shapes follow the pointer when layers have different scales or rotations.
- Fix: touch screens use larger handles for resizing and rotating a selection.
- Fix: a drawing inside a `switch`, such as one from Illustrator, can be moved and resized.
- Fix: keep the fill, outline and clipping of artwork inside a switch.
- Fix: the layer opacity API reads and changes opacity set by style sheets without affecting other layers.
- Fix: merging layers keeps their transforms, opacity, inherited paint and ID references on the original artwork.
- Fix: Merge Down and Merge All leave layers in place if merging would move artwork behind an intervening `<switch>`.
- Fix: merging layers keeps each layer’s description with its own artwork.
- Fix: one Undo removes all copies made by dragging with Alt.
- Fix: dragging with Alt copies the shape under the pointer or all selected shapes, and drawing with Alt no longer leaves copies of the selected shape behind.
- Fix: a new star or polygon uses the dashes, line joins and opacity that are set, like other shapes do.
- Fix: clicking a shape with its own pointer events on a locked or inactive layer no longer throws an error.
- Fix: new shapes go on the selected layer when you switch layers while editing a group.
- Fix: opening a drawing keeps long HTML labels visible beyond their `foreignObject` box when it specifies `overflow="visible"`.
- Fix: pasting a `foreignObject` keeps the HTML in it visible.
- Fix: opening a drawing without a viewBox keeps the specified page width or height when the other dimension is missing or a percentage.
- Fix: moving or resizing an image that has no width or height no longer makes it disappear.
- Fix: the toolbar shows the stroke width, dashes, joins and opacity a shape takes from its group or a style sheet.
- Fix: aligning a shape and its selection frame use the outline it takes from its group, and no outline when it has none.
- Fix: text without a font family or size has the same font and size in the editor as in a browser, and HTML in a `foreignObject` is no longer centered.
- Fix: connectors stay attached to their own shapes when importing, unlinking, cloning or pasting a grouped diagram.
- Fix: selecting or moving a shape keeps a transformed connector attached to it.
- Fix: deleting a shape also deletes its connectors, and one undo brings them all back.
- Fix: renaming a connected shape keeps its line attached through undo, redo and reopening.
- Fix: unlinking the last copy of a nested SVG keeps the original drawing and the position of the copy.
- Fix: opening a drawing keeps copies linked to a nested SVG and the shapes inside it.
- Fix: saving keeps definitions whose children supply shapes or gradients to the rest of the drawing.
- Fix: the size fields no longer accept a negative radius, width or height, which made the shape disappear.
- Fix: moving or resizing a shape keeps sizes in `rem`, `vw`, `Q`, `calc()` and other units that the editor doesn't know, instead of writing `NaN`.
- Fix: opening a drawing keeps arrowheads and other markers from the `marker` shorthand in a style.
- Fix: a new arrowhead has the color its line takes from a group or style sheet, instead of black.
- Fix: typing an ID, class or group label is one undo step, and an ID can start with the ID of another shape.
- Fix: opening a drawing keeps the text size set by the CSS `font-size-adjust` property.
- Fix: the text panel shows the font, size, alignment and spacing text takes from its group or a style sheet, and knows bold text written as `700`.
- Fix: the text panel shows Spacing when a label uses the default SVG length adjustment, including after Undo.
- Fix: moving a shape keeps dimensions in `em` and `ex` relative to its own font, even in hidden groups.
- Fix: the context menu of the canvas closes after choosing a command and with Escape.
- Fix: arrow keys navigate the canvas menu without moving the artwork. Shift+F10 opens it for the selection.
- Fix: editing preformatted SVG text with a title or description keeps its line breaks and accessible label through undo and redo.
- Fix: opening a drawing keeps the spaces and line breaks of text with a `white-space` style, such as text from Inkscape.
- Enhancement: while editing a path, Delete removes the selected nodes and the arrow keys move them.
- Fix: titles and descriptions on multiline text no longer cause the text editor to join the lines.
- Fix: opening and saving a drawing keeps the `xml:space` settings that text inherits from SVG groups.
- Fix: ungrouping, moving or resizing an image without a size while its picture is loading no longer gives it a wrong size.
- Fix: record text and link changes made through the canvas undo manager.
- Fix: changing text or attributes on one SVG canvas no longer edits another canvas or adds to its undo history.
- Fix: the eyedropper also colors arrowheads, and its change can be undone right away with the Undo button.
- Fix: Select All leaves hidden shapes and hidden layers alone, so that deleting the selection does not remove artwork you cannot see.
- Fix: Select All and the Layers panel include groups with visible children and leave fully hidden groups alone.
- Fix: drawing and dragging shapes with the mouse uses the correct canvas, grid and undo history when several canvases share a page.
- Fix: moving a shape with percentage lengths uses the size of its own drawing when several SVG canvases share a page.
- Fix: ungrouping a selection changes only its own drawing and undo history when a page has multiple SVG canvases.
- Fix: changing the number of sides keeps the size and proportions of a polygon that was resized.
- Fix: moving a linked shape to another layer keeps its hyperlink and the paint and transform set on the link.
- Fix: moving a selection between scaled or rotated layers keeps the artwork in place.
- Fix: local SVG hyperlinks follow a renamed destination through undo and redo.
- Fix: grouping a selection keeps a titled hyperlink around its artwork, including when the link contains several selected shapes.
- Fix: saving and unlinking copies with escaped IDs keep the artwork shown in the drawing.
- Fix: renaming a shape keeps local `use` instances linked to it, including after undo and redo.
- Fix: renaming a path keeps the text laid out along it, including after undo and redo.
- Fix: keyboard paste centres shapes in the visible area even inside a transformed layer or group.
- Fix: pasting a linked copy after deleting its source restores the missing artwork and keeps links to surviving shapes.
- Fix: pasted SVG groups and shapes keep their own accessible names and descriptions when the originals are removed.
- Fix: copied and imported artwork keeps label references containing non-breaking spaces.
- Fix: a new connector uses the stroke, dashes and opacity that are set, like other lines do.
- Fix: Duplicate Layer keeps the layer’s position, opacity and inherited paint when copying its artwork.
- Fix: deleting the original selection, group or layer no longer breaks linked shapes, text on a path, gradients, patterns, clips, masks, filters or markers in the copy.
- Fix: shape tools and Paste from the canvas menu place artwork at the pointer when the current layer, a background layer or the group being edited is scaled or translated.
- Fix: opening a drawing keeps the color space that blurs and other filters inherit from their container.
- Fix: keep filter frequencies and transfer curves when rounding SVG coordinates.
- Fix: changing a shape’s blur leaves other shapes using the same filter and unrelated definitions with matching IDs intact.
- Fix: preserve spaces and line breaks in embedded HTML when opening and saving drawings.
- Fix: opening and saving drawings keeps spaces in titles and descriptions, even when unsupported inline markup is removed.
- Fix: importing an SVG keeps form labels connected to their own controls when the drawing already uses the same IDs.
- Fix: duplicating a shape or layer keeps embedded HTML and connects copied labels to their own form controls.
- Fix: embedded controls keep slider ranges, read-only fields and the names and disabled state of choices when opening and saving.
- Fix: opening a drawing keeps form and inline formatting HTML elements inside a `foreignObject`, instead of keeping only their text (#187).
- Fix: keep list numbering and empty boolean attributes on embedded HTML controls.
- Fix: importing a drawing uses its displayed size and the current page height, including after a page resize.
- Fix: embedded form controls keep their accessible names and descriptions when a drawing is reopened.
- Fix: box selection no longer removes artwork that shares an ID with a selection outline. Selecting large drawings is faster and linked shapes stay selected as the box moves.
- Fix: switching back from Fit to Content in Document Properties restores the previous width and height.
- Feature: add or edit the SVG description in Document Properties.
- Fix: keep the role, accessible name and description of SVG drawings and preserve `aria-hidden` on decorative icons.
- Fix: deleting or cutting text, artwork or a layer removes broken references to its labels and descriptions.
- Fix: replacing a formatted title or description removes references to its deleted parts while keeping references to the label itself.
- Fix: keep the language of multilingual text when opening and saving SVGs.
- Fix: bring a linked shape forward or send it backward along with its hyperlink.
- Fix: Bring to Front, Send to Back, Move Up and Move Down act on the full selection and undo in one step.
- Fix: cloning linked and unlinked shapes together keeps them in the same stacking order.
- Fix: cloning a linked shape keeps its destination and the paint it inherits from the link.
- Fix: keep undo and redo attached to the replacement when cloning a parent element.
- Enhancement: open the fill and stroke pickers with Enter or Space, switch paint types with the arrow keys and cancel with Escape.
- Fix: undo the color and opacity together after using the fill or stroke picker.
- Fix: one Undo restores both color and opacity after choosing a fill or stroke from the palette.
- Fix: leaving the expanded palette with Shift+Tab closes it when focus moves beyond its toggle.
- Fix: the fill and stroke boxes show the paint of a shape however it is written, such as `red`, `rgb()`, `#f00` or the black of a shape without a fill, so accepting their picker no longer turns it white.
- Fix: right-clicking a swatch in the palette strip or expanded palette applies the stroke color.
- Fix: resizing a plain rectangle that was already scaled keeps its outline thickness while dragging and after release (#404).
- Fix: an ellipse with only one radius no longer disappears when it is moved, flipped, resized or ungrouped.
- Fix: shapes inside a nested SVG keep their size when their percentages are read, for example when moving them.
- Fix: SVG data URLs with a UTF-8 charset load from the source parameter and the editor API.
- Fix: keep print and dark mode styles conditional when opening and saving SVGs (#1294).
- Fix: opening a drawing keeps alpha masks (`mask-type`), which Figma uses in its SVG exports.
- Fix: patterns and markers keep the colors and outlines they inherit from `<defs>`.
- Fix: opening a drawing keeps the fill, outline and text style of masks, clip paths, markers and patterns, which their shapes inherit, and markers that show what is outside of them (`overflow`).
- Fix: opening or importing a drawing keeps shapes with a `transform-origin` in place.
- Fix: opening a drawing keeps the blend modes of shapes, groups and layers (`mix-blend-mode`, `isolation`).
- Fix: keep unchanged page dimensions exact, reject invalid sizes and round outward when fitting the page to small shapes.
- Fix: editing titles or fitting the page to a drawing only affects its own canvas. Undoing a fit also works when the page size stays the same.
- Fix: keep icons on the page when their viewBox starts away from 0,0.
- Fix: exporting layers to ZIP keeps Unicode characters intact at the filename length limit.
- Enhancement: export selected artwork or one layer as SVG, or save the visible layers as separate SVGs in a ZIP archive.
- Fix: exported selections and layers keep dashed outlines even when their style depends on a neighboring layer.
- Fix: show the translated heading and missing warning descriptions in the image export notice.
- Fix: PNG and PDF exports show current form values and omit the unfinished path without ending the edit.
- Fix: the document properties keep the choice between embedded pictures and file references, forget cancelled changes, and mark the height when it is not valid.
- Fix: horizontal and vertical flips follow the page axes in rotated or skewed layers and groups.
- Fix: undoing a flip also brings back the gradient of the shape.
- Fix: flipping a shape mirrors gradients referenced with uppercase URL() or leading whitespace.
- Fix: drawing still works after undoing a new layer with the Layers panel open.
- Fix: Merge Down and Merge All no longer hide shapes when gradients or a title come right before a layer, and the merged shapes can be clicked right away.
- Fix: an invalid grid step no longer stops or reverses arrow-key movement or produces invalid drawing coordinates.
- Fix: with grid snapping on, the arrow keys move by one grid step also when the unit is not px.
- Fix: the corner radius of a rectangle is set in the unit that its field shows, such as cm, instead of always in px. The fields of a selected shape change to a new unit at once.
- Fix: Clone Node splits quadratic curves, smooth curves and elliptical arcs without changing their outlines.
- Fix: deleting or adding several nodes of a path at once changes the selected nodes and not others.
- Fix: editing or deleting nodes in a path with a single-point sub-path keeps the point in place.
- Fix: deleting a node keeps separate loops and dots elsewhere in the same path.
- Fix: a slow SVG URL no longer replaces a newer drawing or shows errors for a document that has been closed.
- Fix: preserve the current drawing when loading an SVG URL returns an HTTP error.
- Fix: the optional overview shows the whole canvas, and its viewport follows scrolling and panning to the edges.
- Fix: changing the grid color or hiding the rulers in the editor preferences works, and cancelled changes are forgotten.
- Fix: saving a drawing keeps embedded HTML visible when it is in a `<body>` or another unsupported element.
- Fix: the eyedropper copies the paint a shape takes from its group or layer, and removes a stroke the source does not have.
- Fix: applying sampled paint with the eyedropper overrides CSS on the target and restores the original style on undo.
- Fix: applying a gradient distinguishes stop colors set by styles and CSS classes when checking for an existing fill.
- Fix: applying a radial gradient keeps a zero center distinct from the default, and reuses a gradient whose coordinates are equal but written differently.
- Fix: saving a drawing keeps the positions of gradient stops even when coordinates are rounded.
- Fix: saving a drawing keeps gradients, patterns, clip paths and masks that are measured in fractions of a shape.
- Fix: applying a linear or radial gradient keeps colors inherited from the other gradient type.
- Fix: saving a drawing keeps IDs, classes, links and filter names that look like numbers, so shapes keep their references and colors.
- Fix: saving a drawing preserves numeric-looking custom data attribute values.
- Fix: opening and accepting the fill or stroke picker keeps the look of a gradient (#1227).
- Fix: opening or importing a drawing keeps the size of shapes, images and embedded HTML that use their own font for lengths like `2em` and `3ex`.
- Fix: opening a drawing keeps the font of text that sets it with the `font` shorthand, like `style="font: bold 40px serif"`.
- Fix: a clip path or mask moves together with its shape.
- Fix: the greyed-out Line, Pencil, connector and Text tools can no longer be chosen by clicking them or with their shortcut.
- Fix: ungrouping artwork keeps copies that refer to the whole group visible.
- Fix: ungrouping works when a clip path, mask, marker or pattern is directly in the group.
- Fix: stars, polygons and shapes from the shape library are drawn under the pointer, at the right size, on a scaled or translated layer or group.
- Fix: a pattern with `patternUnits="userSpaceOnUse"` moves and flips together with its shape.
- Fix: moving or flipping a shape keeps its gradient in place on it when the gradient has `gradientUnits="userSpaceOnUse"` or comes from a group or style sheet.
- Fix: flipping a shape also flips a pattern or picture fill that is measured in fractions of the shape.
- Fix: ungrouping artwork or unlinking a symbol keeps the hyperlink around it.
- Fix: removing the link from an instance of a symbol keeps the instance.
- Fix: unlinking a symbol with a `viewBox` keeps the size and place of the artwork.
- Fix: unlinking a symbol keeps the size of artwork in percentages and of symbols without a size inside it.
- Fix: opening a drawing or unlinking a symbol keeps the look of gradients with `gradientUnits="userSpaceOnUse"` (#283).
- Fix: unlinking a `use` of a shape, text or group keeps the original and leaves a copy in its place.
- Fix: unlinking a copy keeps its clip path and mask on the artwork, including when the symbol has a viewBox.
- Fix: unlinking a `use` keeps its opacity, filter, outline width and other styles.
- Fix: ungrouping or unlinking keeps every `use` of a shape in the group in place, instead of moving or scaling it twice.
- Fix: ungrouping or unlinking a scaled shape keeps its outline width, dashes and rounded corners.
- Fix: rotating a scaled shape keeps its outline width, dashes and rounded corners, and no longer turns an ellipse into a circle.
- Fix: rotating shapes or applying a pending transform to a selection leaves other canvases and their undo histories alone.
- Fix: a drawing opened inside an editor ready callback now loads before the ready event fires.
- Fix: undo and redo restore the document size and the layer list in the built editor.
- Fix: duplicating a layer while editing a group no longer makes the copies faint, and deleting the layer there no longer loses the next shape you draw.
- Fix: a second click on the add sub-path button switches the tool off again.
- Fix: choosing another tool also leaves the add sub-path tool, so the next path is a new one and not added to the last.
- Fix: clicking the Path tool or pressing P while adding a sub-path starts a separate path.
- Fix: cut preview detects shared edges when CSS rotates a shape around its fill or stroke box.
- Fix: flipping a circle, ellipse or rectangle with a dashed outline also flips its dashes.
- Fix: typing a new position for a mirrored image moves it the right way.
- Fix: a failed image URL no longer deletes the selected shape, and a slow response no longer overwrites a newer image size.
- Fix: flipping an image works again, and a mirrored image stays mirrored when it is moved.
- Fix: converting a shape to a path keeps its visibility, language and accessibility information.
- Fix: double-clicking into a rotated group is an undo step, so undoing the rotation afterwards works and redoing it no longer rotates the shapes twice.
- Fix: converting a shape to a path keeps its opacity, class, title and other styles, and the rounded corners of a rectangle.
- Fix: Convert to Path keeps the fill and outline set by rules that match the original shape type.
- Fix: converting a dashed circle, ellipse or rounded rectangle to a path keeps its dashes in place.
- Fix: opening a drawing keeps the `pathLength` of a shape, which sets the size of its dashes, for example in a ring chart.
- Fix: opening a drawing keeps the inline style of a shape that a style sheet also styles, for example the colors of a Mermaid diagram.
- Fix: converting a dashed rectangle with an `ry` of 0 to a path keeps its dashes in place in Firefox too.
- Fix: converting a shape to a path works with units and percentages, and when a line leaves out coordinates that are 0.
- Fix: clearing a line in Find and Replace keeps later text in position when the spacing uses em or percentages.
- Enhancement: find text across layers, preview replacements and apply checked changes with one undo step.
- Enhancement: choose Whole words only in Find and Replace to change “Bus” while keeping “Minibus” intact.
- Feature: press Enter while editing text to start a new line (#1062).
- Fix: keep styled parts, and lines made in another program, when their text is edited.
- Fix: Find and Replace keeps text on a path and inside links separate from the surrounding label.
- Fix: keep the first letters when typing right after adding a text.
- Fix: opening and saving a diagram keeps lines and colors set by style rules that use the ID of the outer SVG.
- Fix: undo and redo adding a sub-path without changing the rest of the drawing.
- Fix: undo and redo text edits, one step for each time a text is edited.
- Fix: warn about unsaved changes after a text was edited.
- Fix: opening a drawing keeps the opacity of a `use` (for example an imported SVG), pictures with sharp pixels (`image-rendering`), the `dominant-baseline` of a group and the clip path of embedded HTML.
- Fix: undo and redo changes to rotated text in Firefox.
- Fix: ask before opening another file while a changed text is still being edited.
- Fix: redo brings back an underline, overline or line-through that was added or removed.
- Fix: keep the path editor's selection outline on smooth cubic curves.
- Fix: ungrouping keeps the fill and outline of shapes styled by a group selector.
- Fix: keep the fill, stroke and font that shapes inherit from a group when ungrouping it.
- Fix: keep the opacity and blur of a group when ungrouping it, and undo it in one step.
- Fix: keep the clip path and mask of a group when ungrouping it.
- Fix (polystar): keep a polygon in place when its number of sides changes, and undo the change in one step.
- Fix (polystar): wait for the whole number when typing the sides of a polygon, and show its real number of sides after an invalid one.
- Fix: save the right drawing when several SVG canvases share a page.
- Fix: load a drawing into the requested SVG canvas without replacing another canvas’s drawing.
- Fix: keep viewport updates and backgrounds separate when two SVG canvases share a page.
- Fix: allow standalone SvgCanvas instances to start without explicit paint settings.
- Fix: preserve percentage stroke widths on shapes in the drawing viewport during resize previews.
- Fix: keep shared user-space linear gradients aligned when breaking a symbol link.
- Fix: keep the focal point of a radial gradient when breaking a symbol link.
- Fix: opening a drawing keeps hidden shapes hidden, and keeps letter spacing, underlines, small caps, text on a path and other text and outline styles.
- Fix (connector): preview new connectors and keep them attached to their shapes during grid-snapped drags.
- Enhancement: use the arrow keys in the expanded palette and press Enter or Space for fill, or hold Shift for stroke.
- Enhancement: extensions and embedding applications can add commands to the canvas context menu with `editor.addContextMenuItem()`.
- Enhancement: show just one layer or reveal all layers from the Layers menu. Undo restores the previous visibility in one step.
- Enhancement: edit the SVG title of a single shape or image in the toolbar’s Label field.
- Enhancement: right-click an outlined shape to select others with the same stroke width, regardless of color.
- Enhancement: right-click a shape to select others with the same fill, stroke or type in that layer or group.
- Fix: finish pending toolbar edits before a canvas click changes the selection.
- Fix: move and edit shapes with a gradient whose ID contains a colon or starts with a digit.
- Enhancement: lock reference layers while drawing and unlock them from the Layers panel.
- Fix: undoing a move or flip restores positions and sizes in units such as `%` and `cm`, instead of plain numbers.
- Fix: hide the buttons to make a link, convert to a path and reorient a path when they do not apply. Making a link of a link put one inside the other.
- Fix: Open/close sub-path opens closed paths again, and both can be undone.
- Fix: edit the nodes of shapes drawn from the library and every corner of a polygon converted to a path.
- Fix: show and change the address of a link around several shapes.
- Fix: prefer href over xlink:href when opening or importing an SVG.
- Fix: PNG and PDF exports use the requested drawing when a page has several SVG canvases. They also work without an HTML canvas on the page.
- Fix: use the displayed image when both href and xlink:href are set during raster export.
- Fix: exporting a PDF from the menu downloads the file in Firefox and Safari too. As in Chrome, `exportedPDF` handlers then get no `output`; set `customExportPDF` to keep receiving it there.
- Fix: keep nested SVG artwork in symbols when saving or viewing SVG source.
- Fix: importing or saving an SVG keeps every filter in a list and gradients with parentheses in quoted style sheet URLs.
- Fix: undo and redo bring back gradients, blurs and imported drawings that saving had removed while they were not in use.
- Fix: align shapes to the page inside translated, scaled or rotated layers and groups.
- Fix: compare heights when aligning top, middle or bottom to the largest or smallest object.
- Fix: include translations in bounding boxes when a rotation is also present.
- Fix: aligning a skewed shape places its outline on the page edge instead of leaving a gap.
- Fix: align rotated curves, circles and rounded rectangles by their outline, and no longer add an empty path when aligning a rectangle rotated by 90°.
- Fix: flipping or aligning a rotated rectangle that has units or percentages no longer fails.
- Fix: measuring a rotated shape adds no copies of its gradient to the drawing, and reorienting a path keeps the shape of its arcs.
- Fix: keep linear gradients in place when reorienting a path, and undo and redo the whole change.
- Fix: keep radial fills and strokes in place when reorienting a path.
- Feature: fit the page width in the zoom menu and start at the top of tall drawings.
- Feature: move selected objects in SVG document units independently of zoom and grid snapping.
- Enhancement: find layers by name in the Layers panel. Use the arrow keys to browse matches, Enter to select and Escape to clear.
- Feature: move objects forward or backward one row in the Layers panel.
- Fix: cycling the selection with the keyboard skips hidden shapes and continues past a hyperlink.
- Feature: press `Shift+A` to invert the selection in the current layer or group.
- Feature: set the width and height of groups, paths, polygons and polylines in the top panel, with a button to keep proportions (#836).
- Fix: drag-select the shapes inside the selection box when editing a transformed group.
- Fix: make resize grips follow the pointer for untransformed shapes inside axis-aligned, positively scaled groups.
- Fix: keep the shape of paths with arcs, horizontal, vertical or relative segments when they are resized or take over a group's transform.
- Fix: keep group contents intact when pressing Shift+Tab from the group label.
- Fix: keep the correct page and import sizes when a viewBox contains leading spaces or tabs.
- Fix: export real BMP files in browsers that fall back to PNG.
- Fix: labels from draw.io keep the color, size and font that a `<font>` element sets.
- Fix: export JPEG and BMP images on a white background instead of a black one.
- Fix: undo a bitmap import in one step without undoing the previous edit.
- Fix: include the scaled outline when selecting or aligning a scaled shape.
- Fix: keep the page color of a drawing when opening and saving it, and show it on the canvas.
- Fix: moving a scaled shape keeps its stroke width, dashes, rounded corners and ellipse shape (#1211).
- Fix: apply the chosen gradient instead of reusing one with a different transform or spread.
- Fix: changing the size or position of a shape that is rotated around another point, such as a clock hand, no longer makes it jump, and undo restores it.
- Fix: importing malformed XML or a standalone shape no longer inserts an empty linked image or adds an undo step.
- Fix: importing distinct SVG files keeps each drawing's own shapes and styles.
- Fix (opensave): preserve the canvas's configured coordinate precision when saving an SVG.
- Fix: pasted groups keep their colors when a style sheet inside the group selects shapes by ID.
- Fix: importing an SVG keeps the gradients and filters that its style sheet refers to.
- Fix: clearing a group label also clears references to that label and restores them with Undo.
- Fix: keep accessible names and descriptions connected when the ID of a label changes.
- Fix: restore the original dash pattern when undoing a solid stroke applied with the Eyedropper.
- Fix: reopening SVG Source discards cancelled edits. Dynamic sizing waits until edits are applied or undone.
- Fix: cancelling the discard prompt in SVG Source copy mode keeps the draft open.
- Fix: save the visible drawing and page size after undoing or redoing an SVG source edit.
- Fix: Fit to all content includes artwork across visible layers and skips unused definitions.
- Fix: fitting the page keeps artwork visible when a style sheet scales a group or layer.
- Fix: fitting the page keeps text on its path when the path moves.
- Fix: draw on the new layer after choosing New Image while editing a group.
- Fix: export shapes outside the group being edited at their own opacity.
- Fix: completing an earlier Save after Save As keeps the new filename and destination for subsequent saves.
- Fix: keep the current drawing, undo history and save destination when opening an SVG fails.
- Fix: the published SVG Canvas TypeScript declarations include `importSvgString`.
- Fix: prevent browser panning during pen drags on the drawing canvas.
- Fix: keep the opacity saved on a layer when moving the pointer over the Layers panel.
- Fix: save and undo new shapes immediately without including the editor's fade in the drawing.
- Fix: copying or cutting a linked shape keeps its hyperlink and inherited paint when pasted.
- Fix: saving, viewing the source and pasting keep a shape without an outline in a group with one, and the square corners of a rectangle with an `rx` or `ry` of 0.
- Enhancement: import an SVG as editable shapes in one undo step, from the main menu or via `importSvgAsShapes` (#1108).
- Enhancement: provide TypeScript declarations for embedding the editor from the svgedit package.
- Localization: translate size controls and image loading, saving and export prompts into Hindi.
- Localization: clarify Hindi file prompts and translate clipboard conflict choices.
- Fix: opening an SVG applies inline styles as browsers do, so repeated or `!important` declarations keep the right color.
- Fix: opening or importing an SVG keeps the fill, stroke, opacity and font set on its root element, as icon sets do.
- Docs: restore the JSDoc build for the radial gradient picker and select options.
- Docs: show how to configure the editor before initialization (#833)
- Fix (markers): bring a line back when undoing a middle marker, and keep its dashes, caps and rotation when adding one.
- Fix (markers): preserve line endpoints given in percentages or physical units and keep the line’s title and description when adding a middle marker.
- Fix: keep drop shadows, lighting, blend modes and other filter settings when opening and saving SVG files.
- Fix: keep gradients, filters and markers that only a style sheet refers to when saving, as in files from Illustrator.
- Fix: opening a drawing from Illustrator that needs Illustrator for a part of it no longer shows a blank page. A `<switch>` keeps the conditions of its children.
- Testing (UI): collect Playwright coverage from embedded editors.
- Testing (UI): rebuild the Playwright preview after canvas changes, source deletions or incomplete builds.
- Testing (CI): run the browser tests of pull requests in Firefox too.
- Fix: point the React sample package to its built module and check entry files before publishing.
- Docs: show how to load the sample React extension and serve extension assets (#1088).
- Fix: unlinking a `use` of a nested SVG keeps gradients and patterns with percentages in user space.
- Fix: keep package manifests and the lockfile unchanged if npm fails during a release version bump.
- Build: building the repository and running its tests now require Node.js 26 or later, and the `svgedit` package declares `node >=26.0.0` in `engines` (#1603).
- Build: `@svgedit/svgcanvas` declares `"type": "module"`, matching its ES module entry file.

## 7.5.0
- Feature: copy/paste across documents now carries the referenced definitions (symbols, gradients, filters, masks, clip paths, patterns) so pasted elements render correctly (#1104)
- Feature: Japanese translation (#1105); Korean translation corrected, completed and made selectable (#1113)
- Fix: transforms are normalized after drag, resize, rotation, programmatic moves and ungrouping, so elements no longer jump when rotation starts; numeric toolbar inputs only apply on commit (#1099)
- Fix: SVG import keeps attribute order, empty `data-*` attributes and whitespace in `<text>`, parses numeric values correctly and extends the element whitelist (#1098)
- Fix: importing an SVG is now a single undo step (#825, #1109)
- Fix: moving a closed path no longer snaps it back to its original position (#1093, #1100)
- Fix: paste stays available when copying between editors in separate browser tabs (#1101)
- Fix: layer names containing `&`, `<` etc. are kept literal when renaming and selecting (#1112)
- Fix: color picker tooltip no longer shows a raw i18n key (#1114)
- Performance: less overhead when selecting and moving hundreds of shapes (#1111)
- Build: minimum Node.js is now `^22.18.0 || >=24.11.0`; Node 20 (end-of-life) is no longer supported. CI runs on Node 26 LTS (#1102, #1103, #1115)
- Chore: update dependencies, resolve all critical/high npm audit advisories (#1115)

## 7.4.2
- Fix: undoing a resize that followed a move no longer reverts to the shape's creation-time position (#1090)
- Fix: resizing a shape now flattens into its real geometry attributes instead of leaving a transform matrix, so coordinate/size panel inputs update and stroke width isn't distorted (#1086)
- Fix: unit-suffixed attribute values (e.g. `font-size="10pt"`, `stroke-width="2px"`) are no longer truncated to a bare number (#949)
- Fix: ungrouping imported SVG content now fully unwraps it in a single action, and the right-click Ungroup menu item is no longer disabled for it (#953)
- Fix: reopening a gradient stop's color picker no longer stacks duplicate picker dialogs (#957)
- Chore: update dependencies, resolve npm audit vulnerabilities in transitive dev dependencies

## 7.4.1
- Fix: parent transform iteration and undo/redo for grouped elements
- Fix: gradient inheritance, clipPath translation, blur filters, layer operations
- Tests: add Playwright regression tests for 11 GitHub issues
- Build: ensure coverage instrumentation for e2e tests

## 7.4.0
- Scripts: adapt `build` and `publish` for root-managed builds/publishes across workspaces.
- Docs: Update release/publish instructions to reflect workspace versioning and the new `scripts/version-bump.mjs` helper.
- Improve the toolbar behavior
- Add Flip buttons

## 7.3.8
- Update svgcanvas to 7.2.7

## 7.3.7
- Fixed issue where foreignObject styles were removed during object moves (#1053)
- Fixed svgToString converting HTML elements to uppercase (#1051)
- Updated README to correct config() and init() order (#1049) for proper initialization sequence.
- Fixed rendering issue with SVG filters (#1042)
- Added custom SVG cursors (commit)
- update dependencies

## 7.3.6
- #1040: Fixed bug in Editor.loadFromURL where the promise was not resolving
- #1038: Fixed bug in ext-opensave.js when dropping text
- #1035: Consider pathedit mode when zooming
- #1033: Fix gradient
- update dependencies

## 7.3.5
- update dependencies
- minor fixes

## 7.3.4
- update dependencies
- package @rollup/rollup-linux-x64-gnu was added for a bug in the CI


## 7.3.3
- npm packages ugrade 
- fix export and xy panel

## 7.3.2
- npm packages ugrade 
- refactor, fix and and put back the connector extension

## 7.3.1
- npm packages ugrade 
- refresh Arabic language

## 7.3.0
- bug fixes 
- add Ukrainien and Swedish languages

## 7.2.0
- introduce the notion of workspace 
- separate svgcanvas into a package

**Warning: This version will break applications using svgcanvas directly. You need to change your import to "@svgedit/svgcanvas"** 
## 7.1.4
- Implement horizontal or vertical distribution alignment (mulder3062)
- fix several bugs and update to latest dependencies
- new tr translation (zktosu)
## 7.1.3
- fix issue #736. could not move layers
## 7.1.2
- add the current document title in the toolbar
- allow user extensions to define optional parameters
- more events for renamedElement, beforeClear, afterClear, sourceChanged
- remove "message" event used for iframe integration not used anymore. can be readded through a new extension if necessary
- default precision down to 2 digits (and applied in rotation)
## 7.1.1
- Fix an issue when moving a text with an existing transformation (issue #689)
## 7.1.0
- Large refactoring of svgcanvas (a lot of remaining work with the goal to separate in its own package).This explains the move to a minor version 
- move to a new linter (standard).
- Several issues fixed
## 7.0.2
- create an IIFE build.
## 7.0.1
- remove ext-overview in default extensions for performance reasons
## 7.0.0
- New UI
- Rearchitecture the code (more modular)
- Simplify and refresh the build process
- Introduce Web Component to replace jQuery UI
- Update dependencies
## 6.0.0 (unreleased)

- Project: Add `FUNDING.yml` to accept contributions
- License: Reflect actual license of library in `package.json` based
  not only on licenses of repository as a whole (i.e., "MIT") but
  individual component files; see `filesByLicense` in `licenseInfo.json`
  for a map of license to these files within the repo with their own
  licenses. See the new license badges on the README for a summary of
  the licenses including either bundled devDependencies or all
  `devDependencies` (we have no direct npm `dependencies` currently).
- License: Add note about unclear provenance of some images
- License: Relicense ext-mathjax from Apache-2.0 to MIT per
  <https://github.com/josegaert/ext-mathjax/issues/6>
- License: Clarify in `@license` that `ext-server_moinsave.js` is
  "(MIT OR GPL-2.0-or-later)" per subsequent text
- License: Reorder license listing in `jquery.contextMenu.js` so
  that more permissive is noticeable first
- License: Replace CC-BY-SA-2.0 polygon image (thanks, @mowijo !)
- BREAKING CHANGE: Remove `$.pref` in favor of new `svgEditor.pref`
  (avoiding polluting jQuery). (Might be moved to own module in
  future.)
- BREAKING CHANGE: `putLocale` (a function called automatically by
  `svg-editor.js`) no longer checks `pref`. Should not impact
  average consumers.
- BREAKING CHANGE: Move clipboard from `localStorage` to `sessionStorage`
    (@NeilFraser)
- Fix: main menu style and text #371
- Fix (Accessibility): Avoid duplicate IDs
- Fix (openclipart browser): Redirect on lacking browser support
- Fix: Misspelling for `dropXMLInternalSubset` method (also fixes
    use in imagelib when defaulting to image's title)
- Fix: Redirect paths for imagelib redirect checks
- Fix: Ensure `setupCurPrefs` is run (including when `source` or
    `url` is set within the URL)
- Fix: Pressing 'Ctrl+A' causes js error when canvas is empty (@cuixiping)
- Fix: Path element cannot be exported to PDF; export path with
    holes to PDF; export path element to PDF, support more path
    commands; #269 (@cuixiping)
- Fix: remove "null" attributes in svg source #76 (@cuixiping)
- Fix: A bug of `convertPath` function when converting H and V to
    relative (@cuixiping)
- Fix: Layer `removeGroup` not returning element (@brettz9)
- Fix: issue with undo because `this.elem` was overwritten with
    `node.remove()`; #359 (@jhenon)
- Fix: Double click not working to edit text within a group. #407 (@jhenon)
- Fix: Showing SVG content when the context is changed. #408 (@jhenon)
- Optimization: Remove unused `jquery-ui-1.8.custom.min.js` file
- Optimization: Remove old build/tools closure/yuicompressor code
- Optimization: Remove unmaintained chrome-app, firefox-extension,
  opera-widget (an updated WebExtensions replacement (or such)
  would be welcome.)
- Localization: Add 'SVG-Edit Home Page' to locale files
- Docs: Remove outdated info on jsdoc linting (now just part of eslint config)
- Docs: Add testing badge
- Docs: Update coverage badge per latest coveradge
- Docs: Add license badges and `licenseInfo.json` (has a
  `filesByLicense` map of files to licenses (not yet used programmatically)
  and `bundledRootPackages` which is used by `license-badger` to know which
  dev. packages are being bundled (added by `npm run copy`) for determining
  summary of all licenses including bundled).
- Docs: Reprioritize `docs` in commit lists (prioritize user-facing)
- Docs: Update Pavol's email address (@prusnak)
- Docs: Update license badges to reflect lack of (known) CC-BY-SA-2.0 usage
- Docs: Update Contributing, Testing (renamed to Development),
    Linting and ReleaseInstructions
- Docs: Add feature and PR templates
- Update: Cypress code coverage plugin
- Refactoring: Switch from `$.param.querystring` to `URL`
- Refactoring: Ensure file-global jsdoc tags are at beginning of file
- Refactoring: Move `build-html` to `build` directory
- Refactoring: Add favicon no-op to suppress favicon 404s until
  loaded dynamically (might make configurable in future)
- Refactoring: create a src folder and subfolders for svgcanvas, editor, common and externals.
- Linting (ESLint): Simplify regexes
- Linting (ESLint): Replace `innerHTML` with `textContent` from old demo
- Linting (ESLint): Update as per latest ash-nazg
- Linting (ESLint): Add rules to check for file-level tags
- Linting (ESLint): Check hidden rc files
- Linting (ESLint): Add linting plugins (mocha, chai-expect, chai-friendly,
    cypress)
- Linting (ESLint): Add `@fintechstudieos/eslint-plugin-chai-as-promised`,
    `eslint-plugin-chai-expect-keywords`, and `eslint-plugin-mocha-cleanup`
    plugins
- Testing: Switch to Cypress with code coverage for UI testing;
  use ESM version for faster debugging
- Testing: Add map file for underscore
- Testing: Separate tests into unit/ui; split UI tests by specific domain;
  setup browser-bug folder and ui issues folder
- Testing: Create test utilities for selecting English and visiting and
  approving storage
- Testing: Produce mochawesome report
- Testing: Cypress with multiple reporters in case we need
- Build: Update underscore and core-js-bundle copies
- Build: Use "json" extension for babelrc (easier out-of-the-box syntax
    recognition by IDEs, etc.)
- npm: Add `underscore` to copy script
- npm: Make `copy`, `compress-images`, `start-embedded`, `build-docs-remove`
  scripts cross-platform; add `start-allow-origin` script
- npm: Rename open script to open-tests, and add `open` script for opening
  instance of svgedit
- npm: Ensure starting server for open scripts
- npm/Linting: Add `--cache` to speed up subsequent linting
- npm: Fix scripts for Windows development (needed for
  building docs and instrumenting)
- npm: Update scripts to reflect removal of `all_tests.html`;
  remove `browser-test` script
- npm: Add `add-release` script
- npm: Add reporting scripts (tests and coverage)
- npm: Add `license-badges`, `build-docs`, and `copy` scripts to `prepublishOnly` script
- npm: Rename `test-prep` to `prep` and other misc. script naming changes
- npm: Update `package-lock.json`
- npm: Update from deprecated `rollup-plugin-babel` to `@rollup/plugin-babel`
    (and make `babelHelpers` explicit)
- npm: Update devDeps, peerDeps

## 5.1.0

- Deprecated: Should now use `avoidClientSideDownload` in place of
    `avoidClientSide` (config for `ext-server_opensave.js`).
- Fix: IE 11 issue; fixes #363
- Fix: Avoid race condition in `jQuery.svgIcons.js` (evident
    when attempting to load from `file:` URL in Chrome)
- Fix: Input width (@seahindeniz)
- Fix: Use change event to be sure that file is loaded before
   the function (@Moliman)
- Enhancement: Added `avoidClientSideOpen` config for
    `ext-server_opensave.js`
- Optimization: Re-rerun image optimization per update
- Linting (ESLint): Adjust per now applied rules
- Linting (ESLint): Add HTML files to linting
- Linting (ESLint): Avoid shadowing
- Linting: Assorted changes; ensure license versions are valid semver
- Refactoring: Use `static` keyword for classes
- Refactoring: Prefer `for...of`, `event.key` (newly enforced linting)
- Refactoring: Better var. names
- Testing: Accessibility test API update
- Docs: Clarify need for Node.js/npm being installed
- Build: Remove `types-docs` script as being handled in ESLint
- Maintenance: Add `.editorconfig`
- npm: Add script to fix eslint errors
- npm: Rename `build-config` to `build-by-config`
- npm: Update devDeps (including switching from deprecated opn-cli
    package to open-cli); update core-js-bundle copy; add new
    axe testing peer dep. axe-core in devDeps

## 5.0.0

- Breaking change: Switch from deprecated `@babel/polyfill` to
    `core-js-bundle` and `regenerator-runtime` replacements
- Build: Require Node 8.5
- Fix: Ensure PHP files are present in `dist/extensions` alongside
    JavaScript extension files using them
- Fix: Bug in obtaining `extPath` in `ext-server_opensave.js`
- Fix: Fully redirect extension entrances for lacking browser support
- Enhancement: Add config `avoidClientSide` to avoid using
    client-side support by default (and always require server)
- Enhancement: Return a Promise for Editor's `setCustomHandlers`,
    `loadFromString`, `loadFromDataURI` so known when ready and set
- Refactoring: Destructuring, templates, label Unicode code point
- Linting (JSDoc): Update per newly enforced `require-returns`; avoid
  Closure syntax; reenable `jsdoc/valid-jsdoc` as fixed; notes
  re: valid-jsdoc replacement; use same namepath
- Linting: Update per ash-nazg/plugin-node update
- Docs: Simplify comments in HTML files re: script purposes
- Docs: Update release instructions
- Docs (Refactoring): Formally specify `Promise` resolve type;
    add `typedef` for dialog result object; add an
    `ArbitraryCallbackResult` type; prefer `void`
- npm: Rename (`build-doc` to `build-docs`, `types-doc` to
    `types-docs`); add `open-docs` script
- npm: Update devDeps
- npm: Remove unused devDeps; update insecure devDeps

## 4.3.0

- Fix: Droplets for gradient pickers can now be double-clicked in
    other browsers in addition to Firefox such as Chrome
    to allow change of color (fixes #181) (@ajinkyas);
    may be different between the browsers as a result of
    <https://github.com/w3c/uievents/issues/141>
- Fix: Delay icon setting until locales available (fixes #323)
- Fix: Extension with no `placement` to be added to end;
    for #326 (@sjernigan)
- Fix: Error on dragging control point of arc; fixes #268 (@cuixiping)
- Fix: With locales loading before extensions, ensure extensions'
    `langReady` runs properly; fixes #334 (@cuixiping)
- Optimization fix: Properly run code conditionally on browser check;
    fixes #312 (@ianli-sc)
- Enhancement: Add CAD Placemark extension (@NeiroNx)
- Enhancement (svgIcons): Fix JSDoc param def; add `alt` options
- Accessibility: Begin work, add aria-label to some buttons and
    form controls; add `role=main`; `<img alt>`; `<iframe title>`
- i18n: Add `lang` attribute
- Refactoring: lbs, simplify i18nized element retrieval call
- Refactoring: Make dialog OK button retrievable locale-independently
    via a `data-ok` attribute (using for testing)
- Linting (ESLint): Update polyfills to new compat rules of
    eslint-config-ash-nazg and adhere to new rules (prefer `for-of`
    (or array methods) to `for`, catch preferred `includes` to `indexOf`);
    avoid `no-zero-fractions` rule for now
- Testing (UI Refactoring): Abstract out to helper file functions
- Testing (UI Refactoring): Avoid testing being locale-dependent;
    approve storage (and set locale to English) before each test
- Testing: Avoid reporting meta-viewport (have own zooming
    controls and difficult to fix)
- Testing: Skip js errors in Testcafe; we're getting some uncaught
    error despite not replicating manually; should file a Testcafe issue
- Docs: Some JSDoc descriptions, JSDoc spacing, fix svgIcons
    param def
- Docs (Accessibility): Refer to known issues
- npm: Update devDeps; update nested deps for security audit; remove
    one unneeded)

## 4.2.0

- Fix: Problem with retaining lines with grid mode (@NeiroNx)
- l10n: Add Chinese (simplified) extension locales (@enlove)
- l10n: Add Russian translation to some strings (@NeiroNx)
- Refactoring: Avoid Firefox console errors with hidden iframe
- npm: Update devDeps

## 4.1.0

- Fix: Avoid cross-frame unsafe `instanceof`
- Enhancement: Add svgcanvas distributions
- Demo: Rename import to match named dist export
- Linting (ESLint): Prefer `addEventListener`, exponentiation operator,
    avoiding catastrophic regexes, prefer spread, prefer
    `startsWith`/`endsWith`, no fn ref in iterator
- npm: Update devDeps

## 4.0.1

- Fix: Adjust side panel width checking based on device zoom (fixes #298)
- Fix (regression): RGBColor

## 4.0.0

- Breaking change (storage preference cookies): Namespace the cookie as
  "svgeditstore" instead of just "store"
- Breaking change: `loadSvgString` now returns a `Promise` rather than
  accepting a callback.
- Breaking change: Treat callbacks to `editor.ready` as Promises, only
  resolving after all resolve. May require no changes unless for timing.
- Breaking change: Make `editor.runCallbacks` return a `Promise` which
  resolves upon all callbacks resolving.
- Breaking change: Require `npx` (used with `babel-node`) to allow Node files
  for HTML building and JSDoc type checking to be expressed as ESM.
- Breaking change: `addExtension` now throws upon a repeated attempt to
  add an already-added extension
- Breaking change (API): Remove `svgCanvas.rasterExport` fourth (callback)
  argument, collapsing fifth (options) to fourth
- Breaking change (API): Remove `svgCanvas.exportPDF` third (callback)
  argument
- Breaking change (API): `editor/contextmenu.js` `add` now throws instead
  of giving a console error only upon detecting a bad menuitem or
  preexisting context menu
- Breaking change (API): Remove `svgCanvas.embedImage` second (callback)
  argument
- Breaking change (API): Make `getHelpXML` a class instead of instance method
  of `RGBColor`
- Breaking change (internal API): Refactor `dbox` (and
  `alert`/`confirm`/`process`/`prompt`/`select`) to avoid a callback argument
  in favor of returning a Promise
- Breaking internal API change: `updateGripCursor` moved to be class method
  of Selector rather than instance method
- Breaking internal API change: `subpathIsClosed` moved to be class method
  of `Path` rather than instance method
- Fix: Avoid running in extension `langReady` multiple times or serially
- Enhancement (API): Add `svgCanvas.runExtension` to run just one extension and
  add `nameFilter` callback to `runExtensions`
- Enhancement (API): Supply `$` (our wrapped jQuery) to extensions so can use
  its plugins, e.g., dbox with its `alert`
- Enhancement: Use alert dialog in place of `alert` in webappfind
- Enhancement: `editor.ready` now returns a Promise resolving when all
  callbacks have resolved
- Enhancement: Allow `noAlert` option as part of second argument to
  `loadSvgString` (and `loadFromURL` and `loadFromDataURI`) to avoid UI
  alert (and trigger promise rejection)
- Enhancement: Make `dbox` as a separate module for alert, prompt, etc. dialogs
- Optimization: Recompress images (imageoptim-cli updated)
- Refactoring: Internal `PaintBox` as class; other misc. tweaks; no bitwise
  in canvg
- Refactoring: Reuse utilities base64 encoder for SVG icons plugin
- Linting (ESLint): Further linting changes (for editor); rename
  `.eslintrc` -> `.eslintrc.js` per recommendation and to more transparently
  allow comments; apply new strict `eslint-config-ash-nazg` rules.
- Linting (ESLint): Stricter rules (or switch to warning)
- Docs (JSDoc): Fix return of the `mouseUp` (can also be an object) and
  `mouseDown` (may also be a boolean) of `pathActions`; other JSDoc
  additions/improvements
- npm: Update devDeps

## 3.2.0

- Refactoring: Avoid unnecessary `addEventListener` `false`; change internal
  jPicker function to class (used with `new`)
- Linting (ESLint): Add `valid-jsdoc` rule and make fixes, but turn off for
  now due to <https://github.com/eslint/doctrine/issues/221> and
  <https://github.com/eslint/doctrine/issues/222>
- Linting (ESLint compat): Add `eslint-plugin-compat` to get browser support
    warnings
- Linting (ESLint Markdown JavaScript): Add `eslint-plugin-markdown` with
  slightly loosened config (`no-undef` and `padded-blocks` off and
  `no-unused-vars` as a warning)
- Linting (ESLint JSDoc code comments): Add `eslint-plugin-jsdoc` and apply to
    JSDoc code comments though disable `jsdoc/valid-types` rule for now due to <https://github.com/Kuniwak/jsdoctypeparser/issues/47> and disable rule
    `jsdoc/require-param` due to
    <https://github.com/gajus/eslint-plugin-jsdoc/issues/100>; also of
    possible interest: <https://github.com/AtomLinter/linter-eslint/issues/1192>,
    <https://github.com/gajus/eslint-plugin-jsdoc/issues/103>,
    <https://github.com/eslint/eslint-plugin-markdown/issues/109>,
    <https://github.com/gajus/eslint-plugin-jsdoc/issues/101>,
    <https://github.com/gajus/eslint-plugin-jsdoc/issues/99>,
    <https://github.com/eslint/eslint/issues/11043>; NOTE:
    if we need to tap into Markdown within JSDoc, see <https://github.com/jsdoc3/jsdoc#b21427343c7294bbf1f14c718a390f3e955e37cb>
    for commit not present in npm.
- Docs (README): Indicate minimal polyfills needed for older browsers
    (IE <= 11, IE Mobile, Opera Mini, Blackberry Browser <= 10,
    Android Browser 4.4.3-4.4.4)
- Docs (JSDoc): Add some Markdown for variables, line breaks; tighten checks
  for overly generic types (though allow for `.Function` as in
  `jQuery.Function`) and avoid one previously missed instance
- Docs (3.0.0): Clarify
- Docs (ReleaseInstructions): Clarify need for npm permissions to publish
- npm: Update devDeps (including some resolving security vulnerabilities)
- npm: Do a fresh install of all packages and update `package-lock.json`
  accordingly; update qunit dist

## 3.1.1

- Fix: Save broken on Firefox (since FF version?)
- Docs (ReleaseInstructions): Clarify build instructions for release
- Docs (ReleaseInstructions): Update per new testing; update
  `grep-doc` -> `types-doc` and indicate current failing status; indicate
  when `build-doc` will be used; clarify `npm pack`
- Docs: For clarity, rename `grep-jsdoc.js` to
  `jsdoc-check-overly-generic-types.js`
- Docs: Move `GenericCallback` to `typedefs.js` for possible (if unlikely)
  reuse
- Docs: Mention potentially more frequent release schedule
- npm: Update "grep-doc" to "types-doc" for greater clarity
- npm: Per convention, switch Node-based (headless browser) testing script to
    `npm test` and change the browser tests to "browser-test"

## 3.1.0

- Fix (Embedded editor): (Though cross-origin DOM access of iframes apparently
  doesn't work now in Chrome or Firefox (which we had been using to disable a
  button) nor does cross-origin storage access work in Chrome), PDF export has
  been fixed (we download the PDF to workaround data URI limitations in Chrome)
  and we avoid opening an extra tab in Chrome PNG export
- Fix (Embedded editor): Avoid using same origin shortcut if there is no
  global available to use (e.g., if using the modular editor)
- Fix (Embedded editor): Add events only after load is complete and
  svgCanvas is available; also log blocked error objects
- Fix: Have export handler, if triggered, always open a window even if no
  window name was given (needed in Chrome to avoid opening an extra window)
- Enhancement: For anyone visiting the ES6 modules entrance file without ESM
    support, redirect to non-modular version
- Enhancement: For PDF export, switch Chrome by default to "save" `outputType`
- Enhancement: Add `opts` object to `rasterExport` with `avoidEvent` property
  to avoid calling the `exported` event
- Refactoring (canvg): Better type-checking on `canvasRGBA_` (but set
  correctly by default anyways)
- Refactoring: Avoid redundant use of \*AttributeNS methods with
  `null` value; just use \*Attribute methods without namespace
- Refactoring: Display inline styles within a template for readability
  (until we may refactor as class swapping)
- Refactoring: Line breaks
- Refactoring: Reorder path config to group (non-modular-dependent) image
  paths together (and correct code comment)
- Docs (CHANGES): clarifications/fixes
- Docs (README): Deemphasize unstable embedded editor fixes
- Docs: Versions section (for migrating)
- Docs: More info on `importLocale` for extensions
- Docs: Add code comment re: use of `extIconsPath` in Mathjax
- Docs (JSDoc): Denote optional arguments
- Docs (JSDoc): Add @this to indicate `ExtensionInitResponse#callback`
- Build: Add comment not to edit xdomain editor directly
- Build: Remove unused `Makefile`

## 3.0.1

- Fix: Revert fix to have extension `mouseup` events run on "zoom" and
  "select" modes (#159); breaks polygon selection
- Fix (jgraduate->jpicker): Actually fix issue with color val check when no
  other proper results (equal to "all"); prior fix had not covered
  original intention

## 3.0.0

- See pre-release version notes below for other changes that are a part
  of 3.0.0
- Breaking change: For checkbox for persisting choice of initial use storage
  approval in storage extension dialog, turn on by default for convenience of
  most users (must still hit "ok" and users can still turn off the checkbox)
- Breaking change: Remove `storagePromptClosed` state boolean in favor of
    `storagePromptState`; used by `ext-storage.js`
- Fix: Map extension click events to "mousedown" so they can be received
    on touch devices (since `touch.js` changes `touchstart` to
    `mousedown`) (@ClemArt); closes #168
- Fix: Ensure extension `mouseup` events run on "zoom" and "select"
  modes (@iuyiuy); closes #159
- Fix: Allow language to be properly set back to a different locale and
  retaining preference (and ensure language changes are available before
  dialog closed)
- Fix: Centering of canvas wasn't being set at proper time; fixes #272
- Fix (extensions): Ensure `langReady` changes are available by time prefs
  dialog is closed and that its changes have occurred by time extensions
  have first loaded (`setLang` now returns a Promise rather than `undefined`
  as it waits for extension's `langReady` to resolve); this is also useful
  with `ext-storage.js` so we know that `extensions_loaded` (which
  conditionally updates the canvas based on `storagePromptState`) has seen
  `langReady` and the storage extension hasn't set a `storagePromptState`
  of "waiting"
- Fix (regression): Extension locale loading for non-English locales
- Enhancement: Allow "Escape" to work with hotkeys within text boxes;
  allows escaping out of source textarea (part of #291)
- Enhancement: Allow 'a' also with meta key (command in Mac, ctrl otherwise)
  to select all (part of #291)
- Enhancement: Add a global escape key listener to clear the selection
- Refactoring: Change 'a' to lower case in key command to avoid impression
  that shift is needed
- Refactoring: Avoid unneeded internal IIFEs; simplify w/h formula
- Refactoring: array extra/spread operator
- npm: Update devDeps

## 3.0.0-rc.3

- Security fix: Ensure all apostrophes are escaped for `toXml` utility
- Security fix/Breaking change (Imagelib): Only allow origins within
  `imgLibs` to be accepted for `message` listener
- Security fix/Breaking change (xdomain): Namespace xdomain file to avoid
  it being used to modify non-xdomain storage
- Security fix (Imagelib): Avoid XSS
- Security fix (Imagelib): Expose `dropXMLInternalSubset` to extensions
  for preventing billion laughs attack (and use in Imagelib)
- Security fix (minor): For embedded API, avoid chance for arbitrary
  property setting (though this was only for trusted origins anyways)
- Security fix (minor): For embedded API example, copy params to iframe
  source without XSS risk (though params should already be XML-safe
  given `encodeURIComponent` and lack of a single quote attribute
  context)
- Situational regression: Remove Openclipart as its site's now setting of
  `X-Frame-Options` to `"sameorigin"` makes it unusable on our end
  for our cross-origin uses (even with an attempt to use their API)
- Breaking change (minor): Change export to check `exportWindowName`
  for filename and change default from `download` to `svg.pdf` to
  distinguish from other downloads
- Fix: Given lack of support now for dataURI export in Chrome, provide
  PDF download as export (#273 @cuixiping); fixes #124 and #254
- Fix: Polygon/polyline in PDF export (#287 @cuixiping); fixes #280
- Fix: Avoid error if `URL` is not defined (export)
- Fix: Ensure repeated selection of same file overwrites with that
  file's contents (fix #289)
- Fix: Avoid errors occurring in Chrome now for `supportsGoodTextCharPos`
- Fix (jPicker): Avoid setting `Math.precision` pseudo-global
- Fix (jPicker): Precision argument had not been passed in previously
- Fix (image import): Put src after onload to avoid missing event;
  check other width/height properties in case offset is 0; fixes #278
- Fix (image export): Export in Chrome; fixes #282
- Fix (Context menus regression): Avoid showing double shortcuts (#285); add
  some missing ones
- Fix (Star extension): Minor: Avoid erring if `inradius` is `NaN`
- Forward compatibility enhancement: Once IE9 support may be dropped,
  we may post messages as objects, so don't break if objects received
  (embedded API, xdomain, Imagelib)
- Forward compatibility enhancement: For IAN image library, add
  `svgedit=3` param to URL so that it can keep using old API for
  SVG-Edit versions before 3, while conditionally using new object-based
  API now (and if we switch exclusively to the object-based API in the
  future, this site will continue to work)
- Imagelib backward compatibility regression fix: Allow string based API
  again so as not to break old SVG-Edit which fail at *presence* of
  `namespace` (fixes #274)
- Refactoring: Avoid passing unused arguments, setting unused variables,
  and making unnecessary checks; avoid useless call to `createSVGMatrix`
- Refactoring: Avoid useless assignment (courtesty lgtm)
- Refactoring: Destructuring, spread
- Refactoring (jPicker): Use ES6 templates; avoid unnecessary check
- Linting (LGTM): Add `lgtm.yml` file (still some remaining items flagged
  but hoping for in-code flagging)
- Linting (LGTM): Flag origin-checked item as safe
- Linting (ESLint): Consistent spacing; new "standard"
- Testing: Add testcafe (ESLint plugin/rules, accessibility test
  (failing), ui test beginnings (passing))
- Docs: Contributing file
- Docs (JSDoc): Missing return value
- Update (Imagelib): Remove extra (and more outdated) jQuery copy
- Build (prerelease change): Switch to `terser` plugin with `uglify`
  plugin not supporting ES6+-capable minifier
- npm: Update devDeps
- npm: Point to official sinon-test package now that ES6 Modules
    support landed

## 3.0.0-rc.2

- Fix: Avoid extension `includeWith` button conflicts/redundancies;
  Incorporates #147
- Fix: Ensure shift-key cycling through flyouts works with extension-added
  `includeWith` as well as toolbarbuttons
- Fix: Apply flyout arrows after extensions loaded (avoid race condition)
- Fix: Ensure SVG icon of flyout right-arrow is cloned so can be applied to
  more than one extension
- Fix: Ensure line tool shows as selected when "L" key command is used
- Fix: Add images (and references) for fallback (#135)
- Fix (svgIcons plugin regression): Race condition
- Fix (canvg): Regression for `text` and `tspan` elements as far as
  `captureTextNodes` with canvg (inheriting class had set
  `captureTextNodes` too late)
- Fix (canvg): Regression on blur
- Fix (canvg): Avoid errors for `tspan` passed to `getGradient`
- Fix (regression): Reapply locale strings
- i18n: picking stroke/fill paint and opacity
- i18n: Remove eyedropper and imagelib references from main locale (in
  extension locale now)
- i18n: Add placeholders for `pick_stroke_paint_opacity`,
  `pick_fill_paint_opacity`, `popupWindowBlocked`
- i18n: Update `saveFromBrowser`
- Enhancement: Create xdomain file build which works without ES6 Modules
- Enhancement: Build xdomain files dynamically
- Optimize: Further image optimizing
- Optimize: Avoid rewriting `points` attribute for free-hand path;
  incorporates #176 (fixes #175)
- Refactoring: Avoid passing on `undefined` var. (#147)
- Refactoring: lbs; avoid indent in connector, destructuring, use map
  over push
- Docs: Clarify nature of fixes
- Docs: JSDoc for `setupFlyouts`, `Actions`, `toggleSidePanel`; missing for
  ToolbarButton

## 3.0.0-rc.1

- Security fix: 'extPath', 'imgPath', 'extIconsPath', 'canvgPath',
  'langPath', 'jGraduatePath', and 'jspdfPath' were not being prevented
  from URL setting
- Breaking change: Rename "svgutils.js" to "utilities.js" (make in
  conformity with JSDoc module naming convention)
- Breaking change: Rename "svgedit.js" to "namespaces.js" (to make clear
  purpose and avoid confusing with editor)
- Breaking change: Rename "jquery-svg.js" to "jQuery.attr.js"
- Breaking change: Rename "jquery.contextMenu.js" to "jQuery.contextMenu.js"
- Breaking change: Rename "jquery.jpicker.js" to "jQuery.jPicker.js"
- Breaking change: Rename "JQuerySpinBtn.css" to "jQuery.SpinButton.css"
- Breaking change: Rename "JQuerySpinBtn.js" to "jQuery.SpinButton.js" (to
  have file name more closely reflect name)
- Breaking change: Rename "jquery.svgicons.js" to "jQuery.svgIcons.js"
- Breaking change: Rename "jquery.jgraduate.js" to "jQuery.jGraduate.js"
- Breaking change: Rename "pathseg.js" to "svgpathseg.js" (as it is a
  poyfill of SVGPathSeg)
- Breaking change: Rename `addSvgElementFromJson()` to `addSVGElementFromJson`
  for consistency
- Breaking change: Rename `changeSvgContent()` to `changeSVGContent()` for
  consistency
- Breaking change: Rename `extensions/mathjax/MathJax.js` to
  `extensions/mathjax/MathJax.min.js`
- Breaking change: Change name of `ext-arrows.js` from `Arrows` to `arrows`
  for sake of file path (not localized anyways).
- Breaking change: In interests of modularity/removing globals,
  remove `window.svgCanvas` and `svgCanvas.ready` as used by older
  extensions; use `svgEditor.canvas` and `svgEditor.ready` instead
- Breaking change: Extension now formatted as export (and `this`
  is set to editor, including for `callback`)
- Breaking change: Locale now formatted as export
- Breaking change: `RGBColor` must accept `new`
- Breaking change: Avoid passing `canvg`/`buildCanvgCallback` to extensions
  (have them import)
- Breaking change: Have `readLang` now return a value (lang and data) (as well
  as `putLocale` which returns a call to it) but do not call `setLang`
- Breaking change: Avoid adding `assignAttributes`, `addSVGElementFromJson`,
  `call`, `copyElem`, `findDefs`, `getElem`, `getId`, `getIntersectionList`,
  `getMouseTarget`, `getNextId`, `getUrlFromAttr`, `hasMatrixTransform`,
  `matrixMultiply`, `recalculateAllSelectedDimensions`,
  `recalculateDimensions`, `remapElement`, `removeUnusedDefElems`, `round`,
  `runExtensions`, `sanitizeSvg`, `setGradient` `transformListToTransform`
  (and mistaken `toString` export) to `getPrivateMethods` (passed to
  extensions) as available as public ones (on canvas or editor that is
  available to extensions)
- Breaking change (prerelease): Avoid recent addition of locale-side
  function in ext-imagelib for l10n
- Breaking change (prerelease): Avoid recent change to have editor ready
  callbacks return Promises (we're not using and advantageous to keep
  sequential)
- Breaking change (prerelease): Have `exportPDF` resolve with `output` and
  `outputType` rather than `dataurlstring` (as type may vary)
- Breaking change (prerelease): Change `addlangData` extension event to
  `addLangData`
  for consistency with method name
- Breaking change (prerelease): Moved out remaining modular i18n (imagelib)
  to own folder
- Breaking change (prerelease): Drop `executeAfterLoads`
  (and getJSPDF/getCanvg)
- Breaking change (prerelease): canvg - `stackBlurCanvasRGBA` must be set now
  by function (`setStackBlurCanvasRGBA`) rather than global (though it imports
  default now); `canvg` now a named export
- npm: Add `prepublishOnly` script to ensure building/testing before publish
- npm: Update devDeps including Rollup, Sinon
- Fix: Remove redundant (and incorrect) length set in
  `removeFromSelection`. (#256; fixes #255)
- Fix: Detection of whether to keep ellipse (rx and ry when just created
  are now returning 0 instead of null); also with rectangle/square;
  fixes #262
- Fix: Avoid erring during resize on encountering MathML (which have no
  `style`)
- Fix: Have general locales load first so extensions may use
- Fix: Provide `importLocale` to extensions `init` so it may delay
  adding of the extension until locale data loaded
- Fix: i18nize imaglib more deeply
- Fix: Positioning of Document Properties dialog (Fixes #246)
- Fix (regression): PDF Export (Fixes #249)
- Fix (regression): Add polyfill for `ChildNode`/`ParentNode` (and use further)
- Fix (regression): Apply Babel universally to dependencies
- Fix (regression): Ordering of `uaPrefix` function in `svgEditor.js`
- Fix (regression): Embedded API
- Fix (embedded editor): Fix backspace key in Firefox so it doesn't navigate
  out of frame
- Fix: Alert if no `exportWindow` for PDF (e.g., if blocked)
- Fix: Ensure call to `rasterExport` without `imgType` properly sets MIME
  type to PNG
- Fix (extension): Wrong name for moinsave
- Fix (extension): ForeignObject editor
- Fix (Embedded API): Avoid treating as cross-origin if even access to
  `origin` on `contentDocument` is restricted
- Fix (Embedded API): Avoid adding URL to iframe src if there are no arguments
- Fix (Embedded API): Handle origin issues (fixes #173)
- Fix (Cross-origin usage): Recover from exceptions with `localStorage`
- Fix regression (Imagelib): Fix path for non-module version
- Update: Update WebAppFind per new API changes
- Enhancement: Link to rawgit/raw.githack for live master demos (fixes #43)
- Enhancement: Make `setStrings` public on editor for late setting (used
  by `ext-shapes.js`)
- Enhancement: Add `extensions_added` event
- Enhancement: Add `message` event (Relay messages including those which
  have been been received prior to extension load)
- Enhancement: Sort SVG attributes alphabetically (#252 @Neil Fraser)
- Enhancement: Allow callback argument and return promise
  for canvas methods: `rasterExport` and `exportPDF`
- Enhancement: Add `pointsAdded` canvas event (Fixes #141)
- Enhancement: Allow SVGEdit to work out of the box--avoid need for copying
  sample config file. Should also help with Github-based file servers
- Enhancement: Allow avoiding "name" in extension export (just extract out
  of file name)
- Enhancement: Add stack blur to canvg by default (and refactoring it)
- Enhancement: Return `Promise` for `embedImage` (as with some other loading
  methods)
- Enhancement: Supply `importLocale` to `langReady` to facilitate extension
  locale loading
- Enhancement: Recover if an extension fails to load (just log and otherwise
  ignore)
- Enhancement: More i18n of extensions
- Enhancement: Allowing importing of locales within `addLangData`
- i18n: Clarify locale messages (where still available as English) to reflect
  fact that Chrome only has "Save as" via context menu/right-click, not via
  file menu (toward #192)
- Refactoring: Sort Embedded functions alphabetically and add lbs for better
  visibility in code
- Refactoring: Simplify `isValidUnit`
- Refactoring( RGBColor) `RGBColor` as class, without rebuilding
  constants, optimize string replacement, move methods to prototype,
  use templates and object literals, use `Object.keys`
- Refactoring (canvg) Use classes more internally, use shorthand objects;
  array extras, return to lazy-loading
- Refactoring: Use Promises in place of `$.getScript`; always return
  Promises in case deciding to await resolving
- Refactoring: Avoid importing `RGBColor` into `svgutils.js` (jsPDF imports
  it itself)
- Refactoring: Arrow functions, destructuring, shorter property references
- Refactoring: Fix `lang` and `dir` for locales (though not in use
  currently anyways)
- Refactoring: Provide path config for canvg, jspdf
- Refactoring: Drop code for `callback` as init function (still may be
  present on *return* from the extension `init` method, however).
- Refactoring: Object destructuring, `Object.entries`, Object shorthand,
  array extras, more camelCase variable names
- Refactoring: Add a `Command` base class
- Refactoring: Simplify svgicons `callback` ready detection
- Refactoring: Put `let` or `const` closer to scope
- Refactoring: Remove unneeded `delimiter` from regex escaping utility
- Refactoring: Clearer variable names
- Refactoring: Use (non-deprecated) Event constructors
- Refactoring (minor): variadic args through spread operator
- Refactoring (minor): `getIssues` to return codes and strings, lbs
- Refactoring (minor): Use single quotes in PHP
- Docs (Code comments): Coding standards within
- Docs: Transfer some changes from ExtensionDocs on wiki (need to fully
  reconcile)
- Docs: Reference JSDocs in README
- Docs (ReleaseInstructions): Update
- Docs: Migrate copies of all old wiki pages to docs/from-old-wiki
  folder; intended for a possible move to Markdown, so raw HTML
  (with formatting) was not preserved, though named links were carried over
  with absolute URLs
- Docs: Begin deleting `SvgCanvas.md` as ensuring jsdoc has replacements
- Docs: Add Editor doc file for help to general users
- Docs: Clarify/simplify install instructions
- Docs: Generally update/improve docs (fixes #92)
- Docs: Update links to `latest` path (Avoid needing to update such
  references upon each release)
- Docs: 80 chars max
- npm/Docs (JSDoc): Add script to check for overly generic types
- Docs (JSDoc): Move jsdoc output to public directory so may be visible
  on releases (while still having in a `.gitignore`)
- Docs (JSDoc): Exclusions
- Docs (JSDoc): Add items; fix table layout
- Docs (JSDoc): For config/prefs and extension creating, link to tutorials
  (moved tutorials to own directory to avoid recursion problems by jsdoc)
- Docs (JSDoc): Add modules (upper case for usual main entrance files or
  regular names)
- Docs (JSDoc): Fill out missing areas; indicate return of `undefined`;
  consistency with `@returns`
- Docs (JSDoc): Use Markdown plugin over HTML
- Docs (JSDoc): Add our own layout template to support overflow
- Docs (JSDoc): Use cleverLinks and disallow unknown tags
- Docs (JSDoc): Insist on "pedantic" flag; put output directory in config
- Docs (JSDoc): Use more precise Integer/Float over number, the specific type
  of array/function/object
- Docs (JSDoc): Use `@throws`, `@enum`, `@event`/`@fires`/`@listens`
- Linting (ESLint): Avoid linting jsdoc folder
- Testing: Use new Sinon

## 3.0.0-alpha.4

- Docs: Convert more docs to JSDoc and add JSDoc script (thanks, tetedacier!)
- Fix `main` on `package.json` to reference UMD distribution and `module`
  to point to ES6 Module dist
- Fix (regression): Bad name on function passed to `path.js`
- Fix (regression): Star tool (radialshift)
- Fix (regression): Favicon setting

## 3.0.0-alpha.3

- Change: Default to stylesheet above `editor` directory
- Docs: Installation steps
- Fix regression (Connector extension): Get config object when available
- Fix regression (Extensions): Use `extIconsPath` for now given
  that `extPath` will not work relative to `dist`
- Fix regression: Enforce stylesheet ordering sequence
- Fix regression: Ensure SVG-edit hidden until stylesheets loaded
- Fix regression: Avoid abandoning stylesheet loading if one load fails
- Fix (ext-connector): Handle case of 2 connecting elements with
  same y-coordinate (fixes #210 ; thanks, @iuyiuy!)
- Enhancement: Delete the image upon cancel if it is a new image (fixes #177)
- Enhancement: Allow `addSvgElementFromJson` to accept non-SVG namespaces
  with explicit `namespace` property as well as the default SVG namespace
  (fixes #155); document
- Optimization: For `setSvgString`, if element content is not SVG,
  return `false` earlier (Fixes #152); thanks iuyiuy!
- Demos: Add svgcanvas demo (Neil Fraser)
- npm: Update devDeps

## 3.0.0-alpha.2

- Licensing: Indicate MIT is license type of rgbcolor and rename
  file to reflect it; rename/add license file name for jgraduate
  and screencast to reflect type (Apache 2.0);
  contains license information (of type MIT) for Raphael icons
- Breaking change: Rename config file to `svgedit-config-iife.js` (or
  for the module version, `svgedit-config-es.js`); also expect
  one directory higher; incorporates #207 (@iuyiuy)
- Breaking change: Separate `extIconsPath` from `extPath` (not copying
  over icons)
- Breaking change: Don't reference `custom.css` in HTML; can instead
  be referenced in JavaScript through the config file (provided in `svgedit-config-sample-iife.js`/`svgedit-config-sample-es.js` as
  `svgedit-custom.css` for better namespacing); incorporates #207 (@iuyiuy)
- Breaking change: Remove minified jgraduate/spinbtn files (minified within
  Rollup routine)
- Breaking change: Require `new` with `EmbeddedSVGEdit` (allows us to use
  `class` internally)
- Breaking change: `svgcanvas.setUiStrings` must now be called if not using
  editor in order to get strings (for sake of i18n) (and if using path.js
  alone, must also have its `setUiStrings` called)
- Breaking change (ext-overview-window): Avoid global `overviewWindowGlobals`
- Breaking change (ext-imagelib): Change to object-based encoding for
  namespacing of messages (though keep stringifying/parsing ourselves until
  we remove IE9 support)
- Breaking change: Rename `jquery.js` to `jquery.min.js`
- Breaking change: Remove `scoped` attribute from `style`; it is now
  deprecated and obsolete; also move to head (after other stylesheets)
- Breaking change: Avoid zoom with scroll unless shift key pressed
- Fix: i18nize path.js strings and canvas notifications
- Fix: Attempt i18n for ext-markers
- Fix: Zoom centered on cursor when scrolled; incorporates
  #169 (@AndrolGenhald), adapting for conventions
- Fix: Update Atom feed reference in HTML
- Fix: Broken "lv" locale (and inconsistent tabs/spaces pt-PR)
- Fix: Inadvertent global assignments (uncovered by ESLint):
    * `addBezierCurve` in `canvg.js` had undeclared `i`
    * Fix: Undeclared variable in opera widget
    * jgraduate->jpicker: Fix missing `var` for some `i` loops
    * Fix: Globals (`x`, `y`) in `mouseMove`
    * Fix: Global (`element`, `d_attr` (now renamed to `dAttr`)) in `mouseDown`
    * Testing (math_test): Fix undeclared variables
    * Screencast `showNotes`
- Fix: Bad scope closure references
    * An apparent bug in `jquery.svgicons.js` whereby a variable
        `holder` was declared in too nested of a scope
    * Fix: Avoid `drawnPath` not defined error (currently adds as a global, but
        should be switching to modules anyways)
- Fix (jquery.jgraduate.js): Ensure `numstops` is present before check
- Fix (history.js) Relocation of rotational transform had undeclared
  variable (`elem`)
- Fix (Editor): Restore save alert
- Fix (Firefox svgutils.js): tspan (and textPath apparently) have no `getBBox`
    in Firefox, so recover (fixes FF issue with recalculate test 3:
    "recalculateDimensions() on text w/tspan with simple translate")
- Fix (Chrome recalculate.js): Chrome has a
    [bug](https://bugs.chromium.org/p/chromium/issues/detail?id=843901)
    in not performing `removeAttribute` after `removeItem`; deal with it
    (though only if there is a single identity matrix) (fixes Chrome issue
    with recalculate test 1:
    "recalculateDimensions() on rect with identity matrix")
- Fix (HTML): Update assorted links, including using `https://`
- Enhancement: ES6 modules (including jQuery plugins, extensions, locales,
  tests), along with Babel; make Node build routine for converting modular
  HTML source to non-modular
- Enhancement: use `loadStylesheets` for modular stylesheet defining
  (but parallel loading)
- Enhancement: Add `stylesheets` config for modular but parallel
  stylesheet loading with `@default` option for simple
  inclusion/exclusion of defaults (if not going with default).
- Enhancement (Project size): Remove now unused Python l10n scripts (#238)
- Enhancement (Optimization): Compress images using imageoptim (and add
npm script) (per #215)
- Enhancement (Editor): Use `https` (instead of `http`) for link placeholder
- Enhancement: Make SpinButton plugin independent of SVGEdit via
  generic state object for `tool_scale`
- Enhancement: Move `config-sample.js` out of `editor` directory
- Enhancement: For `callback`-style extensions, also provide config
  object; add following to that object: `buildCanvgCallback`, `canvg`,
  `decode64`, `encode64`, `executeAfterLoads`, `getTypeMap`, `isChrome`,
  `ieIE`, `NS`, `text2xml`
- npm: Add ESLint, uglify, start scripts
- npm: Update devDeps
- npm: Add html modules and config build to test script
- Docs: Remove "dependencies" comments in code except where summarizing
  role of jQuery or a non-obvious dependency
- Linting: 2 spaces, remove BOM, remove carriage returns, bad characters
  in Persian locale file
- Linting (ESLint): Numerous changes
- Refactoring: Throw Error objects instead of strings (including in
  jgraduate->jpicker)
- Refactoring: Switch to ESLint in source
- Refactoring: Move scripts to own files
- Refactoring: Clean up `svg-editor.html`: consistent indents; avoid extra
  lbs, avoid long lines
- Refactoring: Avoid embedded API adding inline JavaScript listener
- Refactoring: Move layers and context code to `draw.js`
- Refactoring: Move `pathActions` from `svgcanvas.js` (though preserve
  aliases to these methods on `canvas`) and `convertPath` from
  `svgutils.js` to `path.js`
- Refactoring: Move `getStrokedBBox` from `svgcanvas.js` (while keeping
  an alias) to `svgutils.js` (as `getStrokedBBoxDefaultVisible` to avoid
  conflict with existing)
- Refactoring/Linting: Enforce `no-extra-semi` and `quote-props` rules
- Refactoring: Further avoidance of quotes on properties (as possible)
- Refactoring: Use `class` in place of functions where intended as classes
- Refactoring: Consistency and granularity in extensions imports
- Refactoring: Remove `use strict` (implicit in modules)
- Refactoring: Remove trailing whitespace, fix some code within comments
- Refactoring: Expect `jQuery` global rather than `$` for better modularity
  (also to adapt line later once available via `import`)
- Refactoring: Prefer `const` (and then `let`)
- Refactoring: Add block scope keywords closer to first block in which
  they appear
- Refactoring: Use ES6 `class`
- Refactoring `$.isArray` -> `Array.isArray` and avoid some other jQuery
  core methods with simple VanillaJS replacements
- Refactoring: Use abbreviated object property syntax
- Refactoring: Object destructuring
- Refactoring: Remove `uiStrings` contents in svg-editor.js (obtains
  from locale)
- Refactoring: Add favicon to embedded API file
- Refactoring: Use arrow functions for brief functions (incomplete)
- Refactoring: Use `Array.prototype.includes`/`String.prototype.includes`;
  `String.prototype.startsWith`, `String.prototype.trim`
- Refactoring: Remove now unnecessary svgutils do/while resetting
  of variables
- Refactoring: Use shorthand methods for object literals (avoid ": function")
- Refactoring: Avoid quoting object property keys where unnecessary
- Refactoring: Just do truthy/falsey check for lengths in place of
  comparison to 0
- Refactoring: Make jpicker variable declaration indent bearable
- Refactoring (ext-storage): Move locale info to own file imported by the
  extension (toward modularity; still should be split into separate files
  by language and *dynamically* imported, but we'll wait for better
  `import` support to refactor this)
- Refactoring (imagelib): Add local jQuery copy (using old 1.4.4 as had
  been using from server)
- Refactoring (MathJax): Add local copy (using old 2.3 as had been using from
  server); server had not been working
- Refactoring (Testing): Avoid jQuery usage within most test files (defer script,
also in preparation for future switch to ES6 modules for tests)
- Refactoring (Linting): Finish svgcanvas.js
- Docs: Mention in comment no longer an entry file as before
- Docs: Migrate old config, extensions, and FAQ docs
- Docs: Further JSDoc (incomplete)
- Build: Update minified version of spinbtn/jgraduate/jpicker per
  linted/improved files
- Testing: Move JavaScript out of HTML to own files
- Testing: Fix timing of `all_tests.html` for ensuring expanding iframe
  size to fit content
- Testing: Add favicon to test files (also may avoid extra log in console)
- Testing: Update QUnit to 2.6.1 (node_modules) and Sinon to 5.0.8 (and
  add sinon-test at 2.1.3) and enforce eslint-plugin-qunit linting rules;
  update custom extensions
- Testing: Add `node-static` for automating (and accessing out-of-directory
  contents)
- Testing: Avoid HTML attributes for styling
- Testing: Add npm `test` script
- Testing: Comment out unused jQuery SVG test
- Testing: Add test1 and svgutils_performance_test to all tests page
- Testing: Due apparently to Path having not been a formal class, the test
  was calling it without `new`; refactored now with sufficient mock data
  to take into account it is a class

## 3.0.0-alpha.1

(Only released on npm for reserving name rather than being intended as a
testable release; the list below, however, does list the fixes it includes.)

- Fix: Rubberband box is not placed properly (left and top) for imported SVG
  images when moved multiple times (#48; PR #49)
- Fix: Remove double-bind of keypresses Z and Y (#59; PR #60)
- Fix: For import SVG image leading to unattached dragtool (PR #7)
- Fix `browser.js` error triggering for `supportsPathInsertItemBefore` and
  `supportsPathReplaceItem` when testing whether `replaceItem` and
  `insertItemBefore` work, since paths must start with M commands
- Fix: Remove fix that cloned path segments and add tests to show it works;
  PR #69
- Fix: Preserve rx ry attributes on ellipse elements for batik compatibility;
  do not strip `rx=0` and `ry=0` from ellipse elements as these values are not
  default and hold a special meaning for ellipses (a value of 0 disables
  rendering of the element); PR #71
- Fix: Hidden font-size label/inability to set font size; #62; PR #83
- Fix: Check for deleted defs after paste; pasting a line with markers
  produces invalid SVG if original line was deleted; #82; PR #90
- Fix: Update layers panel on programmatic call to `createLayer`; #104;
  PR #106
- Fix: Trigger `svgEditorReady` after the canvas is ready (PR #96) and
  when opened through an iframe (#93; PR #127)
- Fix: Change the text input bindings to catch more input events (`input` as
  well as `keyup`; e.g., trigger for `ALT+keycode`); PR #85
- Fix: Layers in svgcanvas; PR #107
- Fix: `createSVGRect()` in `getIntersectionList`; `createSVGRect()` does not
  have parameters, they must be set on the object after; PR #138
- Fix: Resizing an element would set `stroke="null"` on it; PR #142
- Fix: Importing complex paths (paths with several "M/m" and "Z/z"); PR #195
- Fix (Firefox 59): Update `pathseg.js` to latest version to fix; #216; PR #217
- Fix (Firefox): Multiselect not working after zoom (#55; PR #56)
- Fix (Chrome/Opera): No longer saving or exporting in Chrome >= 60; #193;
  PR #201
- Fix (Chrome): Hide Overview panel in Chrome < 49 (rendering and performance
  issues); see #26 and <https://code.google.com/p/chromium/issues/detail?id=565120>;
  PR #44 and #46
- Fix (IE, Chrome): Some browsers require objects passed to `getInsectionList`
  to be of correct the type; PR #67
- Fix (IE11): `NoModificationAllowedError` upon selecting multiple elements
  (#54, PR #57)
- Fix (Browser-specific): Improve `supportsNativeTransformLists` detection
  beyond Firefox; PR #158
- Fix (Browser-specific): Overcome browsers blocking data URIs by Blob URLs
  where available for export; #222; PR #224
- Enhancement: Add ability to set SVG drawings without adding to the undo
  stack; PR #208
- Enhancement: Clipboard that works across tabs and windows; PR #206
- Enhancement: Add config options for text (font size and family,
  stroke width); PR #91
- Enhancement: Expose current zoom level (`getSnapToGrid`) through canvas for
  extensions; PR #87
- Enhancement: Insist on "image" mode for select image dialog to show,
  allowing extensions to add images without this behavior; PR #86
- Enhancement: Log errors from extensions to the browser console; PR #150
- Enhancement (i18n): zh-CN language option; PR #125
- Enhancement: Add `composer.json` to let PHP developers keep track of
  svgedit on `packagist.org`; PR #174.
- Enhancement: `addSvgElementFromJson` to create text nodes and build
  children; PR #130
- Optimization: `getBBox` performance improvements; PR #103
- Optimization: Loading time (by removing unnecessary code); PR #148
- Localization: French (PR #132) and German (PR #111) updates
- Refactoring: Added `HistoryRecordingService` and separate `layer.js`
  file; PR #107
- Refactoring: Migrate more to `draw.js` and utilities; PR #109
- Testing: Draw; PR #109
- Docs: Fix reference link in comment; PR #105
- Docs: Complete Markdown converted SvgCanvas docs; #92; PR #99
- Docs: Fix documentation Markdown headings; PR #188
- Git: Add `build` to ignore; PR #125
- Build: Additions/changes for Makefile; PR #89 and #108
- Build: Provide `package.json` for npm to reserve name (reflecting current
  state of `master`)

## 2.8.1 (Ellipse) - December 2nd, 2015

For a complete list of changes run:

```console
git log 81afaa9..5986f1e
```

- Enhancement: Use `getIntersectionList` when available
  (<https://github.com/SVG-Edit/svgedit/issues/36>)
- Enhancement: Switched to https for all URLs
  (<https://github.com/SVG-Edit/svgedit/issues/31>)
- Enhancement: Minor administrative updates (docs/, README.md, author emails)
- Fix: Bug where all icons were broken in Safari
  (<https://github.com/SVG-Edit/svgedit/issues/29>)
- Fix: Updated translations for "page" and "delete" in 57 locales.

## 2.8 (Ellipse) - November 24th, 2015

For a complete list of changes run:

```console
git log 4bb15e0..253b4bf
```

- Enhancement (Experimental): Client-side PDF export
  (issue [#1156](https://code.google.com/p/svg-edit/issues/detail?id=1156))
  (to data: URI) and server-side PDF export (where not supported in browser
  and using ext-server_opensave.js); uses
  [jsPDF](https://github.com/MrRio/jsPDF) library
- Enhancement: For image exports, provided "datauri" property to "exported"
  event.
- Enhancement: Allow config "exportWindowType" of value "new" or "same" to
  indicate whether to reuse the same export window upon subsequent exports
- Enhancement: Added openclipart support to imagelib extension
- Enhancement: allow showGrid to be set before load
- Enhancement: Support loading of (properly URL encoded) non-base64
  "data:image/svg+xml;utf8,"-style data URIs
- Enhancement: More clear naming of labels: "Open Image"->"Open SVG" and
  "Import SVG"->"Import Image" ( issue [#1206](https://code.google.com/p/svg-edit/issues/detail?id=1206))
- Enhancement: Included reference to (repository-ignored) `custom.css` file
  which once created by the user, as with config.js, allows customization
  without modifying the repo (its main editor file)
- Enhancement: Updated Slovenian locale.
- Demo enhancement: Support and demonstrate export in embedded editor
- Upgrade: canvg version
- Upgrade: Added PathSeg polyfill to workaround pathseg removal in browsers.
- Fix: pathtool bug where paths were erroneously deleted.
- Fix: Context menu did not work for groups.
- Fix: Avoid error in ungrouping function when no elements selected (was
  impacting MathJax "Ok" button).
- Fix: issue [#1205](https://code.google.com/p/svg-edit/issues/detail?id=1205)
  with Snap to Grid preventing editing
- Fix: bug in exportImage if svgEditor.setCustomHandlers calls made
- Fix: Ensure "loading..." message closes upon completion or error
- Fix: Ensure all dependencies are first available before canvg (and jsPDF) usage
- Fix: Allow for empty images
- Fix: Minor improvement in display when icon size is set to small
- Fix: Based64-encoding issues with Unicode text (e.g., in data URIs or icons)
- Fix: 2.7 regression in filesave.php for SVG saving (used by
  `ext-server_opensave.js` when client doesn't support the download attribute)
- Potentially breaking API changes (subject to further alteration before release):
    * Remove 2.7-deprecated "pngsave" (in favor of "exportImage")
    * Data URIs must be properly URL encoded (use encodeURIComponent() on the
      "data:..." prefix and double encodeURIComponent() the remaining content)
    * Remove "paramurl" parameter (use "url" or "source" with a data: URI instead)
    * svgCanvas.rasterExport now takes an optional window name as the third
      argument, with the supplied name also being provided as a
      "exportWindowName" property on the object passed to the [exportImage](https://code.google.com/p/svg-edit/wiki/ExtensionDocs#svgEditor_public_methods) method optionally supplied to svgEditor.setCustomHandlers.
    * Change 2.7 allowance of "PDF" as a type in the canvas "rasterExport"
      method and the "exported" event to instead be moved to the canvas
      "exportPDF" method and "exportedPDF" event respectively.

## 2.7.1 (applied to 2.7 branch) - April 17, 2014

- Fix important ID situation with embedded API
- Update functions available to embedded editor

## 2.7 (Deltoid curve) - April 7th, 2014

- Export to PNG, JPEG, BMP, WEBP (including quality control for JPEG/WEBP)
  for default editor and for the server_opensave extension
- Added Star, Polygon, and Panning Extensions r2318 r2319 r2333
- Added non-default extension, ext-xdomain-messaging.js, moving cross-origin
  messaging code (as used by the embedded editor) out of core and requiring,
  when the extension IS included, that configuration (an array
  "allowedOrigins") be set in order to allow access by any domain (even
  same domain).
- Cause embedded editor to pass on URL arguments to the child editor
  (child iframe)
- Added default extension, ext-storage.js moving storage setting code into
  this (optional) extension; contains dialog to ask user whether they wish
  to utilize local storage for prefs and/or content; provides configuration
  options to tweak behaviors.
- Allow for a new file config.js within the editor folder (but not committed
  to SVN and ignored) which is always loaded and can be used for supplying
  configuration which happens early enough to affect URL or user storage
  configuration, in addition to extension behavior configuration. Provided
  `config-sample.js` to indicate types of configuration one could use
  (see also `defaultPrefs`, `defaultExtensions`, and `defaultConfig` within
  `svg-editor.js`)
- Added configuration `preventAllURLConfig`, `lockExtensions`, and/or
  `preventURLContentLoading` for greater control of what can be configured
  via URL.
- Allow second argument object to setConfig containing
  `allowInitialUserOverride` booleans to allow for preference config in
  `config.js` to be overridden by URL or preferences in user storage;
  also can supply "overwrite" boolean in 2nd argument object if set to
  `false` to prevent overwriting of any prior-set configuration (URL
  config/pref setting occurs in this manner automatically for
  security reasons).
- Allow server_opensave extension to work wholly client-side (if
  browser supports the download attribute)
- Added WebAppFind extension
- Added new php_savefile extension to replace outdated, non-functioning
  server-save code; requires user to create `savefile_config.php` file
  and do any validation there (for their own security)
- Use addEventListener for 'beforeunload' event so user can add their
  own if desired
- Changed locale behavior to always load from locale file, including
  English. Allow extensions to add new `langReady` callback which is passed
  an object with `lang` and `uiStrings` properties whenever the locale data
  is first made available or changed by the user (this callback will not
  be invoked until the locale data is available). Extensions can add
  strings to all locales and utilize this mechanism.
- Made fixes impacting path issues and also ext-connector.js
- Fixed a bug where the position number supplied on an extension object
  was too high (e.g., if too few other extensions were included,
  the extension might not show up because its position was set too high).
- Added Polish locale
- Zoom features
- Make extension paths relative within extensions (issue 1184)
- Security improvements and other fixes
- Embedded editor can now work same domain without JSON parsing and the
  consequent potential loss of arguments or return values.
- Potentially breaking API changes:
    * Disallowed "extPath", "imgPath", "langPath", and "jGraduatePath"
      setting via URL and prevent cross-origin/cross-folder extensions
      being set by URL (security enhancement)
    * Deprecated "pngsave" option called by setCustomHandlers() in favor
      of "exportImage" (to accommodate export of other image types).
      Second argument will now supply, in addition to "issues" and
      "svg", the properties "type" (currently 'PNG', 'JPEG', 'BMP',
      'WEBP'), "mimeType", and "quality" (for 'JPEG' and 'WEBP' types).
    * Default extensions will now always load (along with those supplied
      in the URL unless the latter is prohibited by configuration), so
      if you do not wish your old code to load all of the default
      extensions, you will need to add `&noDefaultExtensions=true` to the
      URL (or add equivalent configuration in `config.js`).
      `ext-overview_window.js` can now be excluded though it is still
      a default.
    * Preferences and configuration options must be within the list supplied
      within `svg-editor.js` (should include those of all documented
      extensions).
    * Embedded messaging will no longer work by default for privacy/data
      integrity reasons. One must include the `ext-xdomain-messaging.js`
      extension and supply an array configuration item, `allowedOrigins`
      with potential values including: "\*" (to allow all
      origins--strongly discouraged!), "null" as a string to allow
      `file:///` access, window.location.origin (to allow same domain
      access), or specific trusted origins. The embedded editor works
      without the extension if the main editor is on the same domain,
      but if cross-origin control is needed, the `allowedOrigins` array
      must be supplied by a call to
      `svgEditor.setConfig({allowedOrigins: [origin1, origin2, etc.]})`
      in the new `config.js` file.

## 2.6 (Cycloid) - January 15th, 2013

- Support for Internet Explorer 9
- Context menu
- Cut/Copy/Paste/Paste in Place options
- Gridlines, snap to grid
- Merge layers
- Duplicate layer
- Image library
- Shape library
- Basic Server-based tools for file opening/saving
- In-group editing
- Cut/Copy/Paste
- full list: <http://code.google.com/p/svg-edit/issues/list?can=1&q=label%3ANeededFor-2.6>

## 2.5 - June 15, 2010

- Open Local Files (Firefox 3.6+ only)
- Import SVG into Drawing (Firefox 3.6+ only)
- Ability to create extensions/plugins
- Main menu and overall interface improvements
- Create and select elements outside the canvas
- Base support for the svg:use element
- Add/Edit Sub-paths
- Multiple path segment selection
- Radial Gradient support
- Connector lines
- Arrows & Markers
- Smoother freehand paths
- Foreign markup support (ForeignObject?/MathML)
- Configurable options
- File-loading options
- Eye-dropper tool (copy element style)
- Stroke linejoin and linecap options
- Export to PNG
- Blur tool
- Page-align single elements
- Inline text editing
- Line draw snapping with Shift key

## 2.4 - January 11, 2010

- Zoom
- Layers
- UI Localization
- Wireframe Mode
- Resizable UI (SVG icons)
- Set background color and/or image (for tracing)
- Convert Shapes to Paths
- X, Y coordinates for all elements
- Draggable Dialog boxes
- Select Non-Adjacent Elements
- Fixed-ratio resize
- Automatic Tool Switching
- Raster Images
- Group elements
- Add/Remove path nodes
- Curved Paths
- Floating point values for all attributes
- Text fields for all attributes
- Title element

## 2.3 - September 08, 2009

- Align Objects
- Rotate Objects
- Clone Objects
- Select Next/Prev Object
- Edit SVG Source
- Gradient picking
- Polygon Mode (Path Editing, Phase 1)

## 2.2 - July 08, 2009

- Multiselect Mode
- Undo/Redo Actions
- Resize Elements
- Contextual tools for rect, circle, ellipse, line, text elements
- Some updated button images
- Stretched the UI to fit the browser window
- Resizing of the SVG canvas
- Upgraded to jPicker 1.0.8

## 2.1 - June 17, 2009

- tooltips added to all UI elements
- fix flyout menus
- ask before clearing the drawing (suggested by martin.vidner)
- control group, fill and stroke opacity
- fix flyouts when using color picker
- change license from GPLv2 to Apache License v2.0
- replaced Farbtastic with jPicker, because of the license issues
- removed dependency on `svgcanvas.svg`, now created in JavaScript
- added Select tool
- using jQuery hosted by Google instead of local version
- allow dragging of elements
- save SVG file to separate tab
- create and edit text elements
- context panel tools
- change rect radius, font-family, font-size
- added keystroke shortcuts for all tools
- move to top/bottom

## 2.0 - June 03, 2009

- rewritten SVG-edit, so now it uses OOP
- draw ellipse, square
- created HTML interface similar to Inkscape

## 1.0 - February 06, 2009

- SVG-Edit released
