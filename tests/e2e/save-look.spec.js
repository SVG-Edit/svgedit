import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const wrap = content => `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
  <g class="layer"><title>Layer 1</title>${content}</g>
</svg>`
const save = page => page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
const render = (page, svg) => page.evaluate(async svg => {
  const image = new Image()
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = 400
  canvas.height = 300
  canvas.getContext('2d').drawImage(image, 0, 0)
  return canvas.toDataURL()
}, svg)
// How the shape is drawn on the canvas
const style = (page, selector) => page.locator(selector).evaluate(elem => {
  const { stroke, strokeWidth, strokeDasharray, strokeLinecap, strokeLinejoin, strokeOpacity, fillOpacity } = getComputedStyle(elem)
  return { stroke, strokeWidth, strokeDasharray, strokeLinecap, strokeLinejoin, strokeOpacity, fillOpacity }
})

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
})

test('the canvas clipping setting takes precedence over inline overflow on the root', async ({ page }) => {
  await page.evaluate(() => window.svgEditor.svgCanvas.setConfig({ show_outside_canvas: false }))
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" style="overflow:visible">
    <style>svg { overflow: hidden }</style>
    <rect width="500" height="100"/>
  </svg>`)
  await expect(page.locator('#svgcontent')).toHaveCSS('overflow', 'hidden')
})

const pixels = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFUlEQVR4nGP4z8DwHwgZGP4zMPwHAB/uBP3mZ0mGAAAAAElFTkSuQmCC'
const plain = '<rect id="shape" x="60" y="60" width="90" height="60" fill="teal" stroke="none"/>'
const defaults = `<polyline id="shape" points="60,60 150,60 150,150" fill="gold" stroke="red" stroke-width="1"
  stroke-dasharray="none" stroke-linecap="butt" stroke-linejoin="miter" stroke-opacity="1" fill-opacity="1"/>`
for (const [name, content] of Object.entries({
  'styled by a class list starting with se_': '<style>.se_region.active { fill: teal }</style><rect id="shape" class="se_region active" width="90" height="60"/>',
  'without an outline in a group with one': `<g stroke="blue" stroke-width="12">${plain}</g>`,
  'without an outline in a group with one from a style sheet': `<style>.lined { stroke: blue; stroke-width: 12px }</style><g class="lined">${plain}</g>`,
  'without an outline in a symbol with an outlined use': `<defs><symbol id="art">${plain}</symbol></defs><use href="#art" stroke="blue" stroke-width="12"/>`,
  'inside a nested SVG with visible overflow': '<svg x="60" y="60" width="50" height="50" overflow="visible"><circle id="shape" r="40" fill="teal"/></svg>',
  'inside a nested SVG with overflow set by a style': '<svg x="60" y="60" width="50" height="50" style="overflow:visible"><circle id="shape" r="40" fill="teal"/></svg>',
  'styled by an attribute containing a tab': '<style>[data-key="a\\9 b"] { fill: teal }</style><rect id="shape" data-key="a&#9;b" width="90" height="60"/>',
  'in a use that is partly transparent': `<defs><symbol id="art">${plain}</symbol></defs><use href="#art" opacity="0.3"/>`,
  'that is a picture with sharp pixels': `<image id="shape" x="60" y="60" width="90" height="60" style="image-rendering:pixelated" href="${pixels}"/>`,
  'that is text explicitly inheriting a baseline shift': '<g baseline-shift="20"><text id="shape" x="60" y="90" font-size="24" baseline-shift="inherit">Label</text><text x="180" y="90">Sibling</text></g>',
  'with a miter limit just above the cutoff for a right angle': '<polyline id="shape" points="50,50 150,50 150,150" fill="none" stroke="teal" stroke-width="40" stroke-miterlimit="1.4144"/>',
  'that is text with a shifted baseline': '<text id="shape" x="60" y="90" font-size="24" baseline-shift="20">Label</text>',
  'that is text raised above a path': `<path id="track" d="M20 100H280" stroke="teal"/>
    <text id="shape" font-size="24"><textPath href="#track" style="baseline-shift:12px">Station</textPath></text>`,
  'that is text aligned to the middle of a path': `<path id="track" d="M20 100H280" stroke="teal"/>
    <text id="shape" font-size="24"><textPath href="#track" alignment-baseline="middle">Station</textPath></text>`,
  'that is text in a group with a baseline': '<g dominant-baseline="hanging"><text id="shape" x="60" y="60" font-size="40">Text</text></g>',
  'that is embedded HTML with a clip path': `<clipPath id="clip"><circle cx="100" cy="90" r="25"/></clipPath>
    <foreignObject id="shape" x="60" y="60" width="90" height="60" clip-path="url(#clip)"><div xmlns="http://www.w3.org/1999/xhtml">A few words of text on three lines</div></foreignObject>`,
  'with default values in a group with other ones': `<g stroke-width="12" stroke-dasharray="20" stroke-linecap="round"
    stroke-linejoin="round" stroke-opacity="0.3" fill-opacity="0.3">${defaults}</g>`,
  'with filter interpolation inherited from defs': `<defs color-interpolation-filters="sRGB">
    <filter id="blur"><feGaussianBlur stdDeviation="8"/></filter></defs>
    <g id="shape" filter="url(#blur)"><rect width="80" height="80"/><rect x="80" width="80" height="80" fill="white"/></g>`,
  'in a clipped reused symbol': `<defs><clipPath id="cut"><circle cx="100" cy="90" r="20"/></clipPath>
    <symbol id="icon" clip-path="url(#cut)">${plain}</symbol></defs><use href="#icon"/>`,
  'in a masked reused symbol': `<defs><mask id="fade"><rect width="100" height="150" fill="white"/></mask>
    <symbol id="icon" mask="url(#fade)">${plain}</symbol></defs><use href="#icon"/>`,
  'in an alpha mask': `<defs><mask id="alpha" style="mask-type:alpha"><circle cx="105" cy="90" r="25" fill="black"/></mask></defs>
    <g mask="url(#alpha)">${plain}</g>`,
  'in a mask with a fill': `<mask id="mask" fill="white"><path d="M70 70h70v40h-70z"/></mask><g mask="url(#mask)">${plain}</g>`,
  'in a clip path with a clip rule and a clip path': `<clipPath id="round"><circle cx="105" cy="90" r="40"/></clipPath>
    <clipPath id="ring" clip-path="url(#round)" clip-rule="evenodd"><path d="M50 50h110v80h-110z M90 80h30v20h-30z"/></clipPath>
    <g clip-path="url(#ring)">${plain}</g>`,
  'with a marker inheriting its color from defs': `<defs fill="red">
    <marker id="dot" markerWidth="8" markerHeight="8" refX="4" refY="4"><circle cx="4" cy="4" r="4"/></marker>
    </defs><path id="shape" d="M30 30h100" stroke="blue" stroke-width="5" marker-end="url(#dot)"/>`,
  'with a pattern inheriting its outline from defs': `<defs style="stroke: blue; stroke-width: 5">
    <pattern id="tile" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M0 0L20 20"/></pattern>
    </defs><rect id="shape" width="120" height="80" fill="url(#tile)"/>`,
  'with a marker that has a fill and shows what is outside of it': `<marker id="arrow" style="overflow:visible" fill="red" orient="auto">
    <path d="M0 0 -8 -5v10z"/></marker><path id="shape" d="M60 60h90" stroke="teal" stroke-width="5" marker-end="url(#arrow)"/>`,
  'with a pattern that has an outline': `<pattern id="hatch" width="10" height="10" patternUnits="userSpaceOnUse" stroke="red" stroke-width="3">
    <path d="M0 0 10 10"/></pattern><rect id="shape" x="60" y="60" width="90" height="60" fill="url(#hatch)"/>`,
  'with an ry of 0': '<rect id="shape" x="60" y="60" width="90" height="60" rx="20" ry="0"/>',
  'with markers from a shorthand': `<marker id="dot" markerWidth="6" markerHeight="6" refX="3" refY="3" style="overflow:visible"><circle cx="3" cy="3" r="3"/></marker>
    <path id="shape" d="M60 60h90v60" fill="none" stroke="teal" stroke-width="5" style="marker:url(#dot)"/>`,
  'without the end marker of a shorthand': `<marker id="dot" markerWidth="6" markerHeight="6" refX="3" refY="3"><circle cx="3" cy="3" r="3"/></marker>
    <g style="marker:url(#dot)"><path id="shape" d="M60 60h90v60" fill="none" stroke="teal" stroke-width="5" style="marker-end:none"/></g>`,
  'with isolated right-to-left text': '<text id="shape" x="20" y="60" font-size="24">Item <tspan direction="rtl" style="unicode-bidi:isolate">123 שלום</tspan> (2026)</text>',
  'with inline unicode-bidi overriding a style sheet': `<style>.mixed { unicode-bidi: normal }</style>
    <text id="shape" x="20" y="60" font-size="24">Item <tspan class="mixed" direction="rtl" style="unicode-bidi:isolate">123 שלום</tspan> (2026)</text>`,
  'that is text with a white-space style': '<text id="shape" x="20" y="60" font-size="20" style="white-space:pre">a      b\n   c</text>',
  'that is text with a white-space style on one line': `<text id="shape" x="20" y="60" font-size="20" xml:space="preserve">a      b<tspan x="20" y="90"
    style="white-space:normal">c      d</tspan></text>`,
  'that is text on the other side of a path': `<defs><path id="curve" d="M20 100Q150 20 280 100"/></defs>
    <text id="shape" font-size="20"><textPath href="#curve" side="right">hello you</textPath></text>`,
  'that is text on a path of its own': '<text id="shape" font-size="20"><textPath path="M20 100Q150 20 280 100">hello you</textPath></text>',
  'that uses small capitals from a group': '<g style="font-variant-caps:small-caps"><text id="shape" x="20" y="60" font-size="32">New York</text></g>',
  'that disables ligatures': '<text id="shape" x="20" y="60" font-family="serif" font-size="32" style="font-variant-ligatures:none">office</text>',
  'that is text in capitals': '<g style="text-transform:uppercase"><text id="shape" x="20" y="60" font-size="24">hello <tspan style="text-transform:none">you</tspan></text></g>',
  'that is linked text in capitals': '<a href="https://example.org" style="text-transform:uppercase"><text id="shape" x="20" y="60" font-size="24">hello</text></a>',
  'that is a copy of text in definitions with a shadow': '<defs style="text-shadow:4px 4px red"><text id="word" font-size="24">hello</text></defs><use id="shape" href="#word" x="20" y="60"/>',
  'that is text with a shadow': '<text id="shape" x="20" y="60" font-size="24" style="text-shadow:4px 4px red">hello</text>',
  'with a font adjusted by x-height': '<text id="shape" x="20" y="90" font-size="32" style="font-size-adjust:0.8">Station</text>',
  'with an underline set entirely by CSS': '<text id="shape" x="30" y="80" font-size="32" style="text-decoration-line:underline;text-decoration-color:red">Station</text>',
  'with a styled underline': '<text id="shape" x="30" y="80" font-size="32" text-decoration="underline" style="text-decoration-color:red;text-decoration-style:wavy;text-decoration-thickness:3px;text-underline-offset:6px">Station</text>',
  'that is text without kerning': '<text id="shape" x="20" y="60" font-size="40" style="font-kerning:none">AVAVAV To</text>',
  'that is text with a font feature': '<text id="shape" x="20" y="60" font-size="40" style="font-feature-settings:&quot;kern&quot; 0">AVAVAV To</text>',
  'that is upright vertical text': '<text id="shape" x="60" y="20" font-size="20" style="writing-mode:vertical-rl;text-orientation:upright">Hello</text>',
  'with visible overflow on embedded HTML': `<foreignObject id="shape" x="30" y="50" width="40" height="30" overflow="visible">
    <div xmlns="http://www.w3.org/1999/xhtml" style="white-space:nowrap">A long caption</div></foreignObject>`,
  'that is HTML in capitals with a shadow': `<foreignObject id="shape" x="20" y="40" width="200" height="120"><div
    xmlns="http://www.w3.org/1999/xhtml" style="text-transform:uppercase;text-shadow:4px 4px red">hello</div></foreignObject>`,
  'that is HTML with a white-space style': `<foreignObject id="shape" x="20" y="40" width="200" height="120" style="white-space:pre"><div
    xmlns="http://www.w3.org/1999/xhtml">a      b<p style="white-space:pre-wrap">c      d</p><p style="white-space:normal">e      f</p></div></foreignObject>`,
  'with an rx of 0': '<rect id="shape" x="60" y="60" width="90" height="60" rx="0" ry="20"/>',
  'that is text with a font shorthand': '<g font-weight="bold"><text id="shape" x="60" y="100" style="font: italic 40px serif">Text</text></g>',
  'with an ry of 0 and an rx from a style sheet': '<style>.round { rx: 20px }</style><rect id="shape" class="round" x="60" y="60" width="90" height="60" ry="0"/>'
})) {
  test(`saving keeps the look of a shape ${name}`, async ({ page }) => {
    const source = wrap(content)
    await setSvgSource(page, source)
    const before = await style(page, '#shape')
    const expected = await render(page, source)

    expect(await render(page, await save(page))).toBe(expected)
    // Saving doesn't change the drawing on the canvas either
    expect(await style(page, '#shape')).toEqual(before)
    expect(await render(page, await save(page))).toBe(expected)
  })
}

for (const [outer, inner] of [['linearRGB', 'sRGB'], ['sRGB', 'linearRGB']]) {
  test(`unlink keeps a gradient's own ${inner} rule when its ID changes`, async ({ page }) => {
    const source = wrap(`<style>#paint { color-interpolation: ${inner} }</style>
      <symbol id="tile"><defs color-interpolation="${outer}">
        <linearGradient id="paint" gradientUnits="userSpaceOnUse" x1="0%" x2="200">
          <stop offset="0" stop-color="red"/><stop offset="1" stop-color="lime"/>
        </linearGradient>
      </defs><rect width="200" height="100" fill="url(#paint)"/></symbol>
      <use id="instance" href="#tile"/>`)
    const expected = await render(page, source)
    await setSvgSource(page, source)
    expect(await render(page, await save(page))).toBe(expected)
    await page.locator('#instance').click({ position: { x: 50, y: 40 } })
    await page.locator('#tool_unlink_use').click()
    await expect(page.locator('#instance')).toHaveCount(0)
    const saved = await save(page)
    expect(await render(page, saved)).toBe(expected)
    await setSvgSource(page, saved)
    expect(await render(page, await save(page))).toBe(expected)
  })
}

for (const [name, rule, group, space = 'linearRGB'] of [
  ['inherits a literal color space', '', ''],
  ['inherits a variable fallback', '', '', 'var(--missing, linearRGB)'],
  ['inherits through an unset variable', '', 'color-interpolation="var(--missing)"'],
  ['uses the variable on defs before the fallback', 'defs { --space: sRGB }', '', 'var(--space, linearRGB)'],
  ['overrides defs', '.ink { color-interpolation: sRGB }', 'class="ink"'],
  ['overrides sRGB with linear light', '.ink { color-interpolation: linearRGB }', 'class="ink"', 'sRGB'],
  ['only affects matching groups', '.ink { color-interpolation: sRGB }', 'class="other"'],
  ['respects an inline override', '.ink { color-interpolation: sRGB }', 'class="ink" style="color-interpolation:linearRGB"'],
  ['respects an important rule', '.ink { color-interpolation: sRGB !important }', 'class="ink" style="color-interpolation:linearRGB"']
]) {
  test(`gradient under a styled group: ${name}`, async ({ page }) => {
    const source = wrap(`${rule ? `<style>${rule}</style>` : ''}
      <defs color-interpolation="${space}"><g ${group}>
        <linearGradient id="paint"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="lime"/></linearGradient>
      </g></defs><rect width="200" height="100" fill="url(#paint)"/>`)
    const expected = await render(page, source)
    await setSvgSource(page, source)
    const saved = await save(page)
    expect(await render(page, saved)).toBe(expected)
    await setSvgSource(page, saved)
    expect(await render(page, await save(page))).toBe(expected)
  })
}

const stripes = '<stop offset="0.5" stop-color="gold"/><stop offset="0.5" stop-color="teal"/>'
const heart = 'M0.5 0.875 L0.125 0.4375 A0.1875 0.1875 0 0 1 0.5 0.3125 A0.1875 0.1875 0 0 1 0.875 0.4375 Z'
for (const [name, defs, attrs] of [
  ['with a striped gradient', `<linearGradient id="paint" x2="0.0125" spreadMethod="repeat">${stripes}</linearGradient>`, 'fill="url(#paint)"'],
  ['with a gradient that covers a small part of it', '<linearGradient id="paint" x1="0.498" x2="0.502"><stop offset="0" stop-color="gold"/><stop offset="1" stop-color="teal"/></linearGradient>', 'fill="url(#paint)"'],
  ['with rings', `<radialGradient id="paint" cx="0.375" r="0.0375" spreadMethod="repeat">${stripes}</radialGradient>`, 'fill="url(#paint)"'],
  ['with a radial gradient that starts from a circle', '<radialGradient id="paint" fr="30%"><stop offset="0" stop-color="gold"/><stop offset="1" stop-color="teal"/></radialGradient>', 'fill="url(#paint)"'],
  ['with a gradient in linear light', '<linearGradient id="paint" color-interpolation="linearRGB"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="lime"/></linearGradient>', 'fill="url(#paint)"'],
  ['with a pattern', '<pattern id="paint" width="0.0125" height="1"><rect width="2" height="200" fill="teal"/></pattern>', 'fill="url(#paint)"'],
  ['with a clip path', `<clipPath id="clip" clipPathUnits="objectBoundingBox"><path d="${heart}"/></clipPath>`, 'clip-path="url(#clip)"'],
  ['with a mask', '<mask id="mask" maskContentUnits="objectBoundingBox"><circle cx="0.4375" cy="0.5" r="0.1875" fill="white"/></mask>', 'mask="url(#mask)"']
]) {
  test(`saving keeps the look of a wide shape ${name}`, async ({ page }) => {
    const source = wrap(`<defs>${defs}</defs><rect x="0" y="50" width="400" height="200" ${attrs}/>`)
    await setSvgSource(page, source)
    const saved = await save(page)
    expect(await render(page, saved)).toBe(await render(page, source))

    await setSvgSource(page, saved)
    expect(await save(page)).toBe(saved)
  })
}

// Opening a drawing converts these to fractions of the shape
for (const [name, shapes] of [
  ['one shape', '<rect x="20" y="20" width="160" height="80" fill="url(#paint)"/>'],
  ['two shapes', '<rect x="20" y="20" width="160" height="80" fill="url(#paint)"/><rect x="60" y="120" width="200" height="60" fill="url(#paint)"/>']
]) {
  test(`saving keeps the start and the color space of a gradient in pixels on ${name}`, async ({ page }) => {
    const source = wrap(`<defs><radialGradient id="paint" gradientUnits="userSpaceOnUse" cx="110" cy="120" r="100" fr="35"
      color-interpolation="linearRGB"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="lime"/></radialGradient></defs>${shapes}`)
    await setSvgSource(page, source)
    const difference = await page.evaluate(async svgs => {
      const [a, b] = await Promise.all(svgs.map(async svg => {
        const image = new Image()
        image.src = 'data:image/svg+xml,' + encodeURIComponent(svg)
        await image.decode()
        const context = Object.assign(document.createElement('canvas'), { width: 400, height: 300 }).getContext('2d')
        context.drawImage(image, 0, 0)
        return context.getImageData(0, 0, 400, 300).data
      }))
      return a.reduce((most, value, i) => Math.max(most, Math.abs(value - b[i])), 0)
    }, [source, await save(page)])
    // Rounding can change a color by a few steps
    expect(difference).toBeLessThan(8)
  })
}

test('saving keeps the width of the stripes of a gradient in pixels', async ({ page }) => {
  await setSvgSource(page, wrap(`<defs><linearGradient id="paint" gradientUnits="userSpaceOnUse" x1="0" x2="6" spreadMethod="repeat">${stripes}</linearGradient></defs>
    <rect x="0" y="50" width="400" height="200" fill="url(#paint)"/>`))
  // Opening the drawing turned the 6 pixels into a fraction of the 400
  const x2 = await page.evaluate(svg => new DOMParser().parseFromString(svg, 'image/svg+xml')
    .getElementById('paint').getAttribute('x2'), await save(page))
  expect(x2 * 400).toBeCloseTo(6)
})

test('undo and redo after a save keep an outline turned off in a group with one', async ({ page }) => {
  await setSvgSource(page, wrap('<g id="group" stroke="blue" stroke-width="12"><rect id="shape" x="60" y="60" width="90" height="60" stroke="red"/></g>'))
  await page.evaluate(() => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.selectOnly([document.getElementById('shape')])
    svgCanvas.setColor('stroke', 'none')
  })
  await save(page)
  const shape = page.locator('#shape')
  await expect(shape).toHaveCSS('stroke', 'none')
  await page.locator('#tool_undo').click()
  await expect(shape).toHaveCSS('stroke', 'rgb(255, 0, 0)')
  await page.locator('#tool_redo').click()
  await save(page)
  await expect(shape).toHaveCSS('stroke', 'none')
})

test('pasting a group keeps a shape without an outline in it', async ({ page }) => {
  await setSvgSource(page, wrap(`<g id="group" stroke="blue" stroke-width="12">${plain}</g>`))
  await page.evaluate(async () => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.selectOnly([document.getElementById('group')])
    svgCanvas.copySelectedElements()
    await svgCanvas.pasteElements('in_place')
  })
  const shapes = page.locator('#svgcontent g.layer > g > rect')
  await expect(shapes).toHaveCount(2)
  await expect(shapes.nth(1)).toHaveCSS('stroke', 'none')
})

test('ungrouping after a save keeps a shape without an outline', async ({ page }) => {
  await setSvgSource(page, wrap(`<g id="group" stroke="blue" stroke-width="12">${plain}</g>`))
  await save(page)
  await page.evaluate(() => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.selectOnly([document.getElementById('group')])
    svgCanvas.ungroupSelectedElement()
  })
  await expect(page.locator('#group')).toHaveCount(0)
  await expect(page.locator('#shape')).toHaveCSS('stroke', 'none')
})

const lined = '<g id="group" stroke="blue" stroke-width="12" stroke-linecap="round"><rect id="shape" x="60" y="60" width="60" height="60"/></g>'
const draw = async (page, x, y) => {
  await page.evaluate(() => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.setMode('rect')
    svgCanvas.setCurShape('stroke', 'none')
    svgCanvas.setCurShape('stroke_width', 1)
  })
  const box = await page.locator('#canvasBackground > rect').boundingBox()
  await page.mouse.move(box.x + x, box.y + y)
  await page.mouse.down()
  await page.mouse.move(box.x + x + 50, box.y + y + 40)
  await page.mouse.up()
}

test('a new shape without an outline keeps that when pasted into a group with one', async ({ page }) => {
  await setSvgSource(page, wrap(lined))
  await draw(page, 200, 200)
  await page.evaluate(() => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.selectOnly([document.querySelector('#svgcontent g.layer > rect')])
    svgCanvas.copySelectedElements()
    svgCanvas.setMode('select')
  })
  await page.locator('#shape').dblclick()
  await page.evaluate(() => window.svgEditor.svgCanvas.pasteElements('in_place'))
  const shapes = page.locator('#group > rect')
  await expect(shapes).toHaveCount(2)
  await expect(shapes.nth(1)).toHaveCSS('stroke', 'none')
})

test('a new shape has no other default attributes, except where its group has other values', async ({ page }) => {
  await setSvgSource(page, wrap(lined))
  await draw(page, 200, 200)
  const outside = page.locator('#svgcontent g.layer > rect')
  await expect(outside).toHaveCount(1)
  expect((await outside.evaluate(elem => elem.getAttributeNames())).filter(name => /^stroke|opacity/.test(name))).toEqual(['stroke'])

  await page.evaluate(() => window.svgEditor.svgCanvas.setMode('select'))
  await page.locator('#shape').dblclick()
  await draw(page, 200, 60)
  const inside = page.locator('#group > rect').nth(1)
  await expect(inside).toHaveCSS('stroke', 'none')
  await expect(inside).toHaveCSS('stroke-width', '1px')
  await expect(inside).toHaveCSS('stroke-linecap', 'butt')
  await save(page)
  await expect(inside).toHaveCSS('stroke', 'none')

  await page.locator('#tool_undo').click()
  await expect(page.locator('#group > rect')).toHaveCount(1)
  await page.locator('#tool_redo').click()
  await expect(inside).toHaveCSS('stroke', 'none')
  await save(page)
  await expect(inside).toHaveCSS('stroke', 'none')
  await expect(inside).toHaveCSS('stroke-width', '1px')
})

const tile = `<pattern id="tile" width="20" height="20" patternUnits="userSpaceOnUse">
  <rect width="10" height="10"/><rect x="10" y="10" width="10" height="10" fill="green"/></pattern>`
for (const [name, paint] of Object.entries({
  'a separate defs': `<defs>${tile}</defs>`,
  'a separate blue defs': `<defs fill="blue">${tile}</defs>`,
  'the layer': tile
})) {
  test(`a pattern in ${name} keeps its own color next to a red marker`, async ({ page }) => {
    const source = wrap(`<defs fill="red">
      <marker id="dot" markerWidth="8" markerHeight="8" refX="4" refY="4"><circle cx="4" cy="4" r="4"/></marker>
      </defs>${paint}
      <rect width="120" height="80" fill="url(#tile)"/>
      <path d="M30 100h100" stroke="blue" stroke-width="5" marker-end="url(#dot)"/>`)
    const expected = await render(page, source)
    await setSvgSource(page, source)
    const saved = await save(page)
    expect(await render(page, saved)).toBe(expected)
    await setSvgSource(page, saved)
    expect(await render(page, await save(page))).toBe(expected)
  })
}

test('a pattern in explicitly hidden defs stays hidden after saving and reopening', async ({ page }) => {
  const source = wrap(`<defs display="none">${tile}</defs>
    <rect width="120" height="80" fill="url(#tile)"/>`)
  const expected = await render(page, source)
  await setSvgSource(page, source)
  const saved = await save(page)
  expect(await render(page, saved)).toBe(expected)
  await setSvgSource(page, saved)
  expect(await render(page, await save(page))).toBe(expected)
})
