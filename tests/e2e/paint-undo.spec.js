import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

for (const property of ['fill', 'stroke']) {
  test(`one Undo restores the ${property} and its opacity after a palette click`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">
      <rect id="box" x="20" y="20" width="60" height="60" fill="blue" stroke="blue"
        stroke-width="4" ${property}-opacity="0.4"/>
    </svg>`)
    const box = page.locator('#box')
    await box.click()
    const modifiers = property === 'stroke' ? ['Shift'] : []
    await page.locator('#palette #js-se-palette [data-rgb="#ff0000"]').click({ modifiers })
    const check = async (color, opacity) => {
      await expect(box).toHaveCSS(property, color)
      await expect(box).toHaveCSS(property + '-opacity', opacity)
    }
    await check('rgb(255, 0, 0)', '1')
    await page.locator('#tool_undo').click()
    await check('rgb(0, 0, 255)', '0.4')
    await page.locator('#tool_redo').click()
    await check('rgb(255, 0, 0)', '1')
  })
}

test('one Undo restores the fill and its inherited opacity after using the picker', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">
    <g class="layer" fill-opacity="0.4"><title>Layer 1</title>
      <rect id="box" x="20" y="20" width="60" height="60" fill="#ff0000"/>
    </g>
  </svg>`)
  const box = page.locator('#box')
  await expect(box).toHaveCSS('fill-opacity', '0.4')
  const depth = () => page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())
  const before = await depth()
  await box.click()
  await page.locator('#fill_color #picker').click()
  await page.locator('#fill_color input.Hex').fill('0000ff')
  await page.locator('#fill_color input.Hex').press('End')
  await page.locator('#fill_color tr.Alpha input[type=text]').fill('80')
  await page.locator('#fill_color tr.Alpha input[type=text]').press('End')
  await page.locator('#fill_color input.Ok').click()
  await expect(box).toHaveCSS('fill', 'rgb(0, 0, 255)')
  await expect(box).toHaveCSS('fill-opacity', '0.8')
  expect(await depth()).toBe(before + 1)
  await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
  await expect(box).toHaveCSS('fill', 'rgb(255, 0, 0)')
  expect(await box.getAttribute('fill-opacity')).toBeNull()
  await expect(box).toHaveCSS('fill-opacity', '0.4')
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.redo())
  await expect(box).toHaveCSS('fill', 'rgb(0, 0, 255)')
  await expect(box).toHaveCSS('fill-opacity', '0.8')
  await setSvgSource(page, saved)
  await expect(box).toHaveCSS('fill-opacity', '0.4')
})

test('stroke opacity alone is undoable and repeating it adds no step', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">
    <rect id="box" width="60" height="60" stroke="#ff0000" stroke-opacity="0.6"/>
  </svg>`)
  const result = await page.evaluate(() => {
    const c = window.svgEditor.svgCanvas
    const box = document.getElementById('box')
    c.selectOnly([box])
    const depth = c.undoMgr.getUndoStackSize()
    const paint = () => c.setPaint('stroke', { solidColor: 'ff0000', alpha: 0 })
    const state = () => [c.undoMgr.getUndoStackSize() - depth, box.getAttribute('stroke-opacity')]
    paint()
    paint()
    const changed = state()
    c.undoMgr.undo()
    const undone = state()
    c.undoMgr.redo()
    return [changed, undone, state()]
  })
  expect(result).toEqual([[1, '0'], [0, '0.6'], [1, '0']])
})

test('undoing gradient paint restores the group opacity and the colours of its children', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">
    <g class="layer"><title>Layer 1</title>
      <g id="pair" fill-opacity="0.3">
        <rect width="60" height="60" fill="red"/>
        <circle cx="120" cy="40" r="20" fill="blue"/>
      </g>
    </g>
  </svg>`)
  const group = page.locator('#pair')
  await page.evaluate(() => {
    const c = window.svgEditor.svgCanvas
    const linearGradient = document.createElementNS('http://www.w3.org/2000/svg', 'linearGradient')
    linearGradient.innerHTML = '<stop stop-color="green"/><stop offset="1" stop-color="gold"/>'
    c.selectOnly([document.getElementById('pair')])
    c.setPaint('fill', { linearGradient, alpha: 60 })
  })
  const fills = () => group.locator('rect, circle').evaluateAll(shapes => shapes.map(s => s.getAttribute('fill')))
  const applied = await fills()
  expect(applied[0]).toMatch(/^url\(#/)
  expect(applied[1]).toBe(applied[0])
  await expect(group).toHaveAttribute('fill-opacity', '0.6')
  await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
  expect(await fills()).toEqual(['red', 'blue'])
  expect(await group.getAttribute('fill-opacity')).toBe('0.3')
  await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.redo())
  expect(await fills()).toEqual(applied)
  await expect(group).toHaveAttribute('fill-opacity', '0.6')
})

for (const palette of ['#js-se-palette', '#palette_popup']) {
  test(`right-click changes only the stroke in ${palette}`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">
      <rect id="box" x="20" y="20" width="60" height="60" fill="blue" stroke="black" stroke-width="4"/>
    </svg>`)
    const box = page.locator('#box')
    await box.click()
    if (palette === '#palette_popup') await page.locator('#palette .palette_expand_btn').click()
    await page.locator(`#palette ${palette} [data-rgb="#ff0000"]`).click({ button: 'right' })
    await expect(box).toHaveCSS('stroke', 'rgb(255, 0, 0)')
    await expect(box).toHaveCSS('fill', 'rgb(0, 0, 255)')
    await page.locator('#tool_undo').click()
    await expect(box).toHaveCSS('stroke', 'rgb(0, 0, 0)')
  })
}
