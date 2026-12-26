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

const plain = '<rect id="shape" x="60" y="60" width="90" height="60" fill="teal" stroke="none"/>'
const defaults = `<polyline id="shape" points="60,60 150,60 150,150" fill="gold" stroke="red" stroke-width="1"
  stroke-dasharray="none" stroke-linecap="butt" stroke-linejoin="miter" stroke-opacity="1" fill-opacity="1"/>`
for (const [name, content] of Object.entries({
  'without an outline in a group with one': `<g stroke="blue" stroke-width="12">${plain}</g>`,
  'without an outline in a group with one from a style sheet': `<style>.lined { stroke: blue; stroke-width: 12px }</style><g class="lined">${plain}</g>`,
  'without an outline in a symbol with an outlined use': `<defs><symbol id="art">${plain}</symbol></defs><use href="#art" stroke="blue" stroke-width="12"/>`,
  'with default values in a group with other ones': `<g stroke-width="12" stroke-dasharray="20" stroke-linecap="round"
    stroke-linejoin="round" stroke-opacity="0.3" fill-opacity="0.3">${defaults}</g>`,
  'in an alpha mask': `<defs><mask id="alpha" style="mask-type:alpha"><circle cx="105" cy="90" r="25" fill="black"/></mask></defs>
    <g mask="url(#alpha)">${plain}</g>`,
  'with an ry of 0': '<rect id="shape" x="60" y="60" width="90" height="60" rx="20" ry="0"/>',
  'with an rx of 0': '<rect id="shape" x="60" y="60" width="90" height="60" rx="0" ry="20"/>',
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

const stripes = '<stop offset="0.5" stop-color="gold"/><stop offset="0.5" stop-color="teal"/>'
const heart = 'M0.5 0.875 L0.125 0.4375 A0.1875 0.1875 0 0 1 0.5 0.3125 A0.1875 0.1875 0 0 1 0.875 0.4375 Z'
for (const [name, defs, attrs] of [
  ['with a striped gradient', `<linearGradient id="paint" x2="0.0125" spreadMethod="repeat">${stripes}</linearGradient>`, 'fill="url(#paint)"'],
  ['with a gradient that covers a small part of it', '<linearGradient id="paint" x1="0.498" x2="0.502"><stop offset="0" stop-color="gold"/><stop offset="1" stop-color="teal"/></linearGradient>', 'fill="url(#paint)"'],
  ['with rings', `<radialGradient id="paint" cx="0.375" r="0.0375" spreadMethod="repeat">${stripes}</radialGradient>`, 'fill="url(#paint)"'],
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

test('blend modes and isolation survive selection, saving and reopening', async ({ page }) => {
  const source = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
    <g class="layer" style="isolation: isolate"><title>Layer 1</title>
      <rect width="100" height="100" fill="yellow"/>
      <rect id="overlap" x="50" width="100" height="100" fill="cyan"
        style="mix-blend-mode: multiply !important; mix-blend-mode: normal"/>
      <g id="shaded" style="mix-blend-mode: screen"><circle cx="80" cy="80" r="10" fill="red"/></g>
    </g>
  </svg>`
  await setSvgSource(page, source)
  const overlap = page.locator('#svgcontent #overlap')
  await expect(overlap).toHaveCSS('mix-blend-mode', 'multiply')
  await overlap.click()
  const saved = await save(page)
  expect(saved).not.toContain('pointer-events')
  expect(saved).toContain('multiply !important')
  expect(await render(page, saved)).toBe(await render(page, source))
  await setSvgSource(page, saved)
  await expect(overlap).toHaveCSS('mix-blend-mode', 'multiply')
  await expect(page.locator('#svgcontent #shaded')).toHaveCSS('mix-blend-mode', 'screen')
  await expect(page.locator('#svgcontent .layer')).toHaveCSS('isolation', 'isolate')
})

test('artwork pointer events and embedded HTML blending survive a round trip', async ({ page }) => {
  await setSvgSource(page, wrap(`
    <rect id="target" width="100" height="100" style="pointer-events: fill !important; mix-blend-mode: screen"/>
    <rect id="other" x="150" width="50" height="50" style="pointer-events: none; isolation: isolate"/>
    <foreignObject y="120" width="100" height="50">
      <div xmlns="http://www.w3.org/1999/xhtml" style="mix-blend-mode: multiply; isolation: isolate">Text</div>
    </foreignObject>`))
  const target = page.locator('#svgcontent #target')
  await target.click()
  await expect(target).toHaveCSS('pointer-events', 'fill')
  const saved = await save(page)
  expect(saved).toContain('pointer-events: fill !important')
  expect(saved).toContain('pointer-events: none')
  expect(saved).not.toContain('pointer-events: inherit')
  await setSvgSource(page, saved)
  const embedded = page.locator('#svgcontent foreignObject div')
  await expect(embedded).toHaveCSS('mix-blend-mode', 'multiply')
  await expect(embedded).toHaveCSS('isolation', 'isolate')
  expect(await save(page)).toContain('pointer-events: fill !important')
})
