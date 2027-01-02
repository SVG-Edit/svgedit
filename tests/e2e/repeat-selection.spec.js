import { test, expect } from './fixtures.js'
import { openMainMenu, setSvgSource, visitAndApproveStorage } from './helpers.js'

test('repeat previews a grid, preserves the original and undoes the grid together', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="240">
    <g class="layer"><title>Labels</title>
      <rect id="label" x="120" y="40" width="50" height="20" fill="blue"/>
    </g>
  </svg>`)
  await page.locator('#svgcontent #label').click()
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

test('repeated connectors stay attached to both copies through Undo, Redo and reopening', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg"
      xmlns:se="http://svg-edit.googlecode.com" width="640" height="480">
    <g class="layer"><title>Diagram</title>
      <polyline id="conn_line" se:connector="left right" points="100,100 140,100 180,100"
        fill="none" stroke="black"/>
      <circle id="left" cx="80" cy="100" r="20" fill="red"/>
      <circle id="right" cx="200" cy="100" r="20" fill="blue"/>
    </g>
  </svg>`)
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly(['left', 'right', 'conn_line'].map(id => canvas.getElement(id)), true)
  })
  await openMainMenu(page)
  await page.locator('#tool_repeat_selection').click()
  const dialog = page.getByRole('dialog', { name: 'Repeat Selection' })
  await dialog.getByLabel('Columns').fill('2')
  await dialog.getByLabel('Rows').fill('1')
  await dialog.getByLabel('Horizontal step').fill('150')
  await dialog.getByRole('button', { name: 'Create copies' }).click()
  await expect(dialog).toHaveCount(0)

  const lines = page.locator('#svgcontent polyline')
  const checkConnections = async () => {
    await expect(lines).toHaveCount(2)
    const routes = await lines.evaluateAll(elements => elements.map(line => {
      const [left, right] = line.getAttributeNS('http://svg-edit.googlecode.com', 'connector').split(/\s+/)
      const drawing = line.closest('#svgcontent')
      const leftCircle = drawing.querySelector('#' + CSS.escape(left))
      const rightCircle = drawing.querySelector('#' + CSS.escape(right))
      const endpoint = index => line.points.getItem(index).matrixTransform(line.getScreenCTM())
      const start = endpoint(0)
      const end = endpoint(line.points.numberOfItems - 1)
      const leftBox = leftCircle.getBoundingClientRect()
      const rightBox = rightCircle.getBoundingClientRect()
      return {
        ids: [left, right],
        offset: leftBox.left,
        scale: leftBox.width / 40,
        errors: [
          start.x - leftBox.right, end.x - rightBox.left,
          start.y - (leftBox.top + leftBox.height / 2),
          end.y - (rightBox.top + rightBox.height / 2)
        ]
      }
    }))
    const original = routes.find(route => route.ids[0] === 'left')
    const copied = routes.find(route => route !== original)
    expect(original.ids).toEqual(['left', 'right'])
    expect(copied.ids).not.toContain('left')
    expect(copied.ids).not.toContain('right')
    expect((copied.offset - original.offset) / original.scale).toBeCloseTo(150, 0)
    for (const route of routes) {
      for (const error of route.errors) expect(Math.abs(error)).toBeLessThan(1)
    }
  }
  await checkConnections()
  await page.locator('#tool_undo').click()
  await expect(lines).toHaveCount(1)
  await expect(page.locator('#svgcontent circle')).toHaveCount(2)
  await page.locator('#tool_redo').click()
  await checkConnections()
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await setSvgSource(page, saved)
  await checkConnections()
})
