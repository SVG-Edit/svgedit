import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const sample = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
  <g class="layer"><title>Artwork</title>
    <rect id="back" x="20" y="20" width="60" height="60" fill="blue"/>
    <a id="link" href="drawing.svg" fill="red"><rect id="box" x="20" y="20" width="60" height="60"/></a>
  </g>
</svg>`

test('paste retains a selected link, its paint and its stacking order', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, sample)
  await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectAllInCurrentLayer()
    canvas.copySelectedElements()
    await canvas.pasteElements('in_place')
  })
  const state = () => page.locator('#svgcontent .layer rect').evaluateAll(rects =>
    rects.map(rect => [rect.closest('a')?.getAttribute('href') || '', getComputedStyle(rect).fill]))
  const original = [['', 'rgb(0, 0, 255)'], ['drawing.svg', 'rgb(255, 0, 0)']]
  expect(await state()).toEqual([...original, ...original])
  await page.locator('#tool_undo').click()
  expect(await state()).toEqual(original)
  await page.locator('#tool_redo').click()
  expect(await state()).toEqual([...original, ...original])
})

test('copying from inside a link copies just the selected child', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, sample)
  await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setContext('link')
    canvas.selectOnly([document.getElementById('box')])
    canvas.copySelectedElements()
    await canvas.pasteElements('in_place')
  })
  await expect(page.locator('#svgcontent a')).toHaveCount(1)
  await expect(page.locator('#link > rect')).toHaveCount(2)
})

test('cut and paste restore the linked shape in a single paste step', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, sample)
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly([document.getElementById('box')])
    canvas.cutSelectedElements()
  })
  const link = page.locator('#svgcontent a[href="drawing.svg"] > rect')
  await expect(link).toHaveCount(0)
  await page.evaluate(() => window.svgEditor.svgCanvas.pasteElements('in_place'))
  await expect(link).toHaveCSS('fill', 'rgb(255, 0, 0)')
  await page.locator('#tool_undo').click()
  await expect(link).toHaveCount(0)
  await page.locator('#tool_undo').click()
  await expect(link).toHaveCount(1)
})
