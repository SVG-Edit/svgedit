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
