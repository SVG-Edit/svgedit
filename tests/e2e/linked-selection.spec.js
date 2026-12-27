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
