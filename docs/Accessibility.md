# Accessibility

We run some automated accessibility tests to try to ensure best practices
for visually impaired as well as accessibility's benefits for
non-impaired users.

## Label a shape or image

Select one shape, image or group and enter a short name in **Label** on the
top toolbar. Press Enter or leave the field to save the name in an SVG
`<title>`. For example, label a path on a map “Riverside trail”. The label
does not draw text on the page or change the object's ID.

Clear the field to remove the title. Undo restores it. A linked copy
(`<use>`) displays its source label read-only.

## Known rule problems

Here are the [rules](https://github.com/dequelabs/axe-core/blob/develop/doc/rule-descriptions.md)
currently being reported:

1. `meta-viewport` - Regarding "Zooming and scaling must not be disabled",
    `<meta name="viewport" content="...user-scalable=no">`; this rule
    is ignored in tests, as it is a known issue. We do have our
    own zoom controls. It should also require a lot of work to refactor.
1. `color-contrast` - Regarding "Elements must have sufficient color
    contrast", the following at least have been reported:
    `#sidepanel_handle`, `#main_icon > span`, `#stroke_style`.
1. `duplicate-id`, - Regarding "id attribute value must be unique", the
    selector `#fill_color > svg > defs > lineargradient` is being reported,
    and it is due to multiple IDs within `editor/images/svg_edit_icons.svg`
    (due to internal duplicates and/or because of cloning?).

## Choose a color with the keyboard

Tab to the button beside the palette and press Enter to open it. Use the
arrow keys to move between colors. Home goes to no color and End goes to
the last swatch. Press Enter or Space to set the fill. Hold Shift with
either key to set the stroke. Escape returns to the palette button.
