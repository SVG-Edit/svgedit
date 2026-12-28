import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('a cloned instance follows a selected target once and keeps an unselected one', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer"><title>Layer 1</title>
      <use id="instance" href="#tile" x="60"/>
      <rect id="tile" x="20" y="20" width="30" height="20"/>
      <use id="external" href="#circle" x="120"/>
      <circle id="circle" cx="20" cy="100" r="10"/>
    </g>
  </svg>`)
  const select = () => page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly(['tile', 'instance', 'external'].map(id => canvas.getElement(id)), true)
  })
  await select()
  await page.locator('#tool_clone_multi').click()
  const layer = page.locator('#svgcontent .layer')
  const copies = layer.locator('use:not(#instance, #external)')
  const id = await layer.locator('rect:not(#tile)').getAttribute('id')
  const check = async () => {
    await expect(copies.first()).toHaveAttribute('href', '#' + id)
    await expect(copies.last()).toHaveAttribute('href', '#circle')
    expect(await copies.evaluateAll(uses => uses.map(use => {
      const box = use.getBBox()
      const point = new DOMPoint(box.x, box.y).matrixTransform(use.getCTM()).matrixTransform(use.parentElement.getCTM().inverse())
      return [point.x, point.y, box.width]
    }))).toEqual([[100, 40, 30], [150, 110, 20]])
  }
  await check()
  await page.locator('#tool_undo').click()
  await expect(copies).toHaveCount(0)
  await page.locator('#tool_redo').click()
  await check()
  await select()
  const saved = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.deleteSelectedElements()
    return canvas.getSvgString()
  })
  await visitAndApproveStorage(page)
  await setSvgSource(page, saved)
  await check()
})

test('cloning a path and its label moves the label only once', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer"><title>Layer 1</title>
      <path id="curve" d="M20 40 L240 41"/>
      <text><textPath href="#curve">Bus stop</textPath></text>
    </g>
  </svg>`)
  await page.evaluate(() => window.svgEditor.svgCanvas.selectAllInCurrentLayer())
  await page.locator('#tool_clone_multi').click()
  const layer = page.locator('#svgcontent .layer')
  const id = await layer.locator('path:not(#curve)').getAttribute('id')
  await expect(layer.locator('textPath').last()).toHaveAttribute('href', '#' + id)
  const [original, copy] = await layer.locator('text').evaluateAll(labels =>
    labels.map(label => label.getBoundingClientRect().toJSON())
  )
  expect(copy.x - original.x).toBeCloseTo(20, 1)
  expect(copy.y - original.y).toBeCloseTo(20, 1)
})

test('text with a path of its own does not follow the shape it links to', async ({ page }) => {
  await visitAndApproveStorage(page)
  const open = () => setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><g class="layer"><title>Layer 1</title>
    <path id="curve" d="M60 200h200" stroke="red" fill="none"/>
    <text id="label" font-size="20"><textPath href="#curve" path="M60 100h200">Hello</textPath></text></g></svg>`)
  // The text next to the curve, for the originals or the copies
  const offset = () => page.locator('#svgcontent').evaluate(layer => {
    const last = name => [...layer.querySelectorAll(name)].at(-1).getBoundingClientRect()
    return [last('text').x - last('path').x, last('text').y - last('path').y].map(Math.round)
  })
  const select = () => page.evaluate(() =>
    window.svgEditor.svgCanvas.selectOnly(['curve', 'label'].map(id => document.getElementById(id))))

  await open()
  const before = await offset()
  await page.evaluate(() => window.svgEditor.svgCanvas.setResolution('fit', 'fit'))
  expect(await offset()).toEqual(before)

  await open()
  await select()
  await page.evaluate(() => window.svgEditor.svgCanvas.cloneSelectedElements(40, 30))
  await expect(page.locator('#svgcontent text')).toHaveCount(2)
  expect(await offset()).toEqual(before)
})

test('fitting keeps text with a path of its own in place when a style scales its group', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="220">
    <style>.caption { transform: scale(.85) }</style>
    <g class="layer"><title>Road</title>
      <path id="road" d="M60 120H300" stroke="blue" stroke-width="4" fill="none"/>
      <g class="caption"><text font-size="20" fill="red"><textPath href="#road" path="M80 130H300">Bus stop</textPath></text></g>
    </g></svg>`)
  const offset = () => page.locator('#svgcontent').evaluate(layer => {
    const [text, path] = ['text', 'path'].map(name => layer.querySelector(name).getBoundingClientRect())
    return [text.x - path.x, text.y - path.y].map(Math.round)
  })
  const before = await offset()
  await page.evaluate(() => window.svgEditor.svgCanvas.setResolution('fit'))
  expect(await offset()).toEqual(before)
  await page.locator('#tool_undo').click()
  expect(await offset()).toEqual(before)
  await page.locator('#tool_redo').click()
  expect(await offset()).toEqual(before)
})
