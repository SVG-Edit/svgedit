import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const drawing = transform => `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
  <g class="layer" id="source" transform="translate(60 30) scale(2)"><title>Source</title>
    <a id="map" href="map.svg" transform="translate(12 8)"><rect id="shape" x="20" y="20" width="40" height="30"/></a>
    <rect id="block" x="110" y="40" width="12" height="14"/>
  </g>
  <g class="layer" id="target" transform="${transform}"><title>Target</title></g>
</svg>`

const move = () => {
  const canvas = window.svgEditor.svgCanvas
  canvas.selectOnly([document.getElementById('block'), document.getElementById('shape')])
  return canvas.moveSelectedToLayer('Target')
}

test('moving to a transformed layer keeps the page coordinates of a link and a shape', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, drawing('translate(400 0) rotate(90)'))
  const corners = () => page.evaluate(() => ['shape', 'block'].map(id => {
    const el = document.getElementById(id)
    const root = document.getElementById('svgcontent')
    const matrix = root.getScreenCTM().inverse().multiply(el.getScreenCTM())
    const { x, y, width, height } = el.getBBox()
    return [[x, y], [x + width, y + height]].map(([a, b]) => {
      const point = new DOMPoint(a, b).matrixTransform(matrix)
      return [Math.round(point.x), Math.round(point.y)]
    })
  }))
  const before = await corners()
  expect(await page.evaluate(move)).toBe(true)
  const check = async () => {
    await expect(page.locator('#target > #map > #shape, #target > #block')).toHaveCount(2)
    expect(await corners()).toEqual(before)
  }
  await check()
  await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
  await expect(page.locator('#source > #map')).toHaveAttribute('transform', 'translate(12 8)')
  expect(await page.locator('#svgcontent #block').getAttribute('transform')).toBeNull()
  expect(await corners()).toEqual(before)
  await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.redo())
  await check()
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await check()
})

test('a layer with no inverse leaves the selection and undo history untouched', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, drawing('scale(0 1)'))
  const history = () => page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())
  const before = await history()
  expect(await page.evaluate(move)).toBe(false)
  await expect(page.locator('#source > #map > #shape, #source > #block')).toHaveCount(2)
  expect(await history()).toBe(before)
})

for (const href of ['href', 'xlink:href']) {
  test(`moving the target of a use with ${href} leaves both positions unchanged`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg width="640" height="400" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">
      <g class="layer" id="source" transform="translate(60 30) scale(2)"><title>Source</title>
        <rect id="shape" x="20" y="20" width="40" height="30"/>
      </g>
      <g class="layer" id="target"><title>Target</title></g>
      <g class="layer"><title>References</title><use id="copy" ${href}="#shape" x="200" y="80"/></g>
    </svg>`)
    const bounds = () => page.evaluate(() => ['shape', 'copy'].map(id => {
      const { x, y, width, height } = document.getElementById(id).getBoundingClientRect()
      return [x, y, width, height].map(Math.round)
    }))
    const before = await bounds()
    expect(before[1][2]).toBeGreaterThan(0)
    await page.locator('#shape').evaluate(el => {
      const canvas = window.svgEditor.svgCanvas
      canvas.selectOnly([el], true)
      canvas.moveSelectedToLayer('Target')
    })
    await expect(page.locator('#target #shape')).toHaveCount(1)
    expect(await bounds()).toEqual(before)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
    await expect(page.locator('#source > #shape')).toHaveCount(1)
    await expect(page.locator('#target > g')).toHaveCount(0)
    expect(await bounds()).toEqual(before)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.redo())
    expect(await bounds()).toEqual(before)
    await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
    expect(await bounds()).toEqual(before)
  })
}

test('moving a text path to a rotated layer keeps the label on its guide', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer" transform="translate(60 30) scale(2)"><title>Labels</title>
      <text id="label" font-size="16"><textPath href="#shape" startOffset="12">Bus stop</textPath></text>
    </g>
    <g class="layer" id="target" transform="translate(450 0) rotate(90)"><title>Target</title></g>
    <g class="layer" transform="translate(60 30) scale(2)"><title>Source</title>
      <path id="shape" d="M20 80H220" stroke="blue" stroke-width="3" fill="none"/>
    </g>
  </svg>`)
  const position = () => page.locator('#svgcontent text#label').evaluate(el => {
    const { x, y } = el.getStartPositionOfChar(0)
    return [Math.round(x), Math.round(y)]
  })
  const before = await position()
  expect(before[0]).toBe(32)
  await page.locator('#shape').evaluate(el => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly([el], true)
    canvas.moveSelectedToLayer('Target')
  })
  await expect(page.locator('#target #shape')).toHaveCount(1)
  expect(await position()).toEqual(before)
  await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
  expect(await position()).toEqual(before)
  await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.redo())
  expect(await position()).toEqual(before)
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  expect(await position()).toEqual(before)
})

test('a CSS transform keeps its effect when moving to a rotated layer', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, drawing('translate(400 0) rotate(90)').replace(
    '<rect id="block"', '<style>#block { transform: translate(35px, 10px) }</style><rect id="block"'
  ))
  const block = page.locator('#svgcontent #block')
  const position = () => block.evaluate(el => {
    const root = document.getElementById('svgcontent')
    const { a, b, c, d, e, f } = root.getScreenCTM().inverse().multiply(el.getScreenCTM())
    return [a, b, c, d, e, f].map(n => Math.round(n * 1000) / 1000 || 0)
  })
  const before = await position()
  await expect(block).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 35, 10)')
  expect(await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly([document.getElementById('block')])
    return canvas.moveSelectedToLayer('Target')
  })).toBe(true)
  const check = async () => {
    await expect(page.locator('#target #block')).toHaveCount(1)
    expect(await position()).toEqual(before)
  }
  await check()
  await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
  await expect(page.locator('#source > #block')).toHaveCount(1)
  expect(await position()).toEqual(before)
  await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.redo())
  await check()
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await check()
})
