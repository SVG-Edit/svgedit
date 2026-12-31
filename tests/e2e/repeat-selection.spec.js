import { test, expect } from './fixtures.js'
import { openMainMenu, setSvgSource, visitAndApproveStorage } from './helpers.js'

test('repeat previews a grid, preserves the original and undoes the grid together', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="240">
    <g class="layer"><title>Labels</title>
      <rect id="label" x="120" y="40" width="50" height="20" fill="blue"/>
    </g>
  </svg>`)
  await page.locator('#label').click()
  const shapes = page.locator('#svgcontent .layer > rect')
  const dialog = page.getByRole('dialog', { name: 'Repeat Selection' })
  await openMainMenu(page)
  await page.locator('#tool_repeat_selection').click()
  await dialog.getByLabel('Horizontal step').fill('-55')
  await dialog.getByLabel('Vertical step').fill('30')
  await expect(dialog.locator('svg rect')).toHaveCount(6)
  await expect(shapes).toHaveCount(1)
  await dialog.getByRole('button', { name: 'Create copies' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(shapes).toHaveCount(6)
  const positions = () => shapes.evaluateAll(rects => rects.map(rect => {
    const box = rect.getBoundingClientRect()
    const original = rects[0].getBoundingClientRect()
    return [Math.round((box.x - original.x) * 50 / original.width), Math.round((box.y - original.y) * 20 / original.height)]
  }))
  const expected = [[0, 0], [-55, 0], [-110, 0], [0, 30], [-55, 30], [-110, 30]]
  expect(await positions()).toEqual(expected)
  await page.locator('#tool_undo').click()
  await expect(shapes).toHaveCount(1)
  await page.locator('#tool_redo').click()
  expect(await positions()).toEqual(expected)
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await setSvgSource(page, saved)
  await expect(shapes).toHaveCount(6)
  expect(await positions()).toEqual(expected)
})

test('repeated groups keep paint supplied by a rule outside the group', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="240">
    <style>#tag > rect { fill: red; stroke: blue }</style>
    <g class="layer"><title>Labels</title>
      <g id="tag"><rect x="20" y="20" width="50" height="30"/></g>
    </g>
  </svg>`)
  const saved = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly([canvas.getElement('tag')], true)
    canvas.repeatSelection({ columns: 3, rows: 1, stepX: 65, stepY: 0 })
    return canvas.getSvgString()
  })
  await setSvgSource(page, saved)
  const labels = page.locator('#svgcontent .layer > g > rect')
  await expect(labels).toHaveCount(3)
  for (const label of await labels.all()) {
    await expect(label).toHaveCSS('fill', 'rgb(255, 0, 0)')
    await expect(label).toHaveCSS('stroke', 'rgb(0, 0, 255)')
  }
  await labels.last().click()
  await page.evaluate(() => window.svgEditor.svgCanvas.setColor('fill', '#008800'))
  await expect(labels.last()).toHaveCSS('fill', 'rgb(0, 136, 0)')
  await expect(labels.first()).toHaveCSS('fill', 'rgb(255, 0, 0)')
})
