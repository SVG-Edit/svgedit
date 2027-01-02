import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

for (const [name, definition, original, other = original, id = 'badge'] of [
  ['shared blur', '<filter id="badge_blur"><feGaussianBlur stdDeviation="2"/></filter>', 'filter="url(#badge_blur)"'],
  ['shared blur with an encoded reference', '<filter id="badge_blur"><feGaussianBlur stdDeviation="2"/></filter>', 'filter="url(#badge_blur)"', 'filter="url(#badge%5Fblur)"'],
  ['shared blur with a UTF-8 reference', '<filter id="café_blur"><feGaussianBlur stdDeviation="2"/></filter>', 'filter="url(#café_blur)"', 'filter="url(#caf%C3%A9_blur)"', 'café'],
  ['unrelated gradient', '<linearGradient id="badge_blur"><stop offset="0" stop-color="gold"/></linearGradient>', 'fill="url(#badge_blur)"']
]) {
  test(`editing a blur preserves the ${name} using the suggested ID`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg width="400" height="200" xmlns="http://www.w3.org/2000/svg">
      <defs>${definition}</defs>
      <rect id="other" x="20" y="30" width="50" height="50" ${other}/>
      <rect id="${id}" x="140" y="30" width="50" height="50" ${original}/>
    </svg>`)
    const old = page.locator(`#svgcontent #${id}_blur`)
    const before = await old.evaluate(el => el.outerHTML)
    const badge = page.locator('#' + id)
    const filter = await badge.getAttribute('filter')
    const otherFilter = await page.locator('#other').getAttribute('filter')
    await badge.click()
    await page.evaluate(() => window.svgEditor.svgCanvas.setBlur(6, true))
    const check = async () => {
      expect(await old.evaluate(el => el.outerHTML)).toBe(before)
      expect(await badge.getAttribute('filter')).not.toBe(`url(#${id}_blur)`)
      expect(await badge.evaluate(el => Number(window.svgEditor.svgCanvas.getBlur(el)))).toBe(6)
    }
    await check()
    await page.locator('#tool_undo').click()
    expect(await badge.getAttribute('filter')).toBe(filter)
    await page.locator('#tool_redo').click()
    await check()
    if (filter) {
      await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
      expect(await page.locator('#other').getAttribute('filter')).toBe(otherFilter)
      await expect(old.locator('feGaussianBlur')).toHaveAttribute('stdDeviation', '2')
      expect(await badge.evaluate(el => Number(window.svgEditor.svgCanvas.getBlur(el)))).toBe(6)
    }
  })
}

test('consecutive blur previews reuse their own filter when another shape uses a style reference', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="400" height="200" xmlns="http://www.w3.org/2000/svg">
    <defs><filter id="badge_blur"><feGaussianBlur stdDeviation="2"/></filter></defs>
    <rect id="other" x="20" y="30" width="50" height="50" style="filter:url('#badge_blur')"/>
    <rect id="badge" x="140" y="30" width="50" height="50" filter="url(#badge_blur)"/>
  </svg>`)
  const badge = page.locator('#badge')
  await badge.click()
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setBlurNoUndo(5)
    canvas.setBlurNoUndo(8)
  })
  await expect(page.locator('#badge_blur feGaussianBlur')).toHaveAttribute('stdDeviation', '2')
  await expect(page.locator('#svgcontent filter')).toHaveCount(2)
  expect(await badge.evaluate(el => Number(window.svgEditor.svgCanvas.getBlur(el)))).toBe(8)
})

for (const [name, id, region, root] of [
  ['root filter', 'badge_blur', '', 'filter="url(#badge_blur)"'],
  ['root style', 'badge_blur', '', 'style="filter:url(#badge_blur)"'],
  ['custom region', 'badge_blur_1', 'x="0" y="0" width="50%" height="100%"', '']
]) {
  test(`changing blur preserves the ${name} through undo and redo`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg width="320" height="140" xmlns="http://www.w3.org/2000/svg" ${root}>
      <defs><filter id="${id}" ${region}><feGaussianBlur stdDeviation="2"/></filter></defs>
      <rect id="badge" x="40" y="40" width="70" height="60" fill="red" filter="url(#${id})"/>
    </svg>`)
    const badge = page.locator('#badge')
    const original = () => page.locator(`#svgcontent #${id}`).evaluate(el => el.outerHTML)
    const before = await original()
    await badge.evaluate(el => {
      const canvas = window.svgEditor.svgCanvas
      canvas.selectOnly([el], true)
      canvas.setBlur(6, true)
    })
    expect(await original()).toBe(before)
    await expect(badge).not.toHaveAttribute('filter', `url(#${id})`)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
    await expect(badge).toHaveAttribute('filter', `url(#${id})`)
    expect(await original()).toBe(before)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.redo())
    expect(await original()).toBe(before)
    expect(await badge.evaluate(el => Number(window.svgEditor.svgCanvas.getBlur(el)))).toBe(6)
  })
}

test('invalid blur units leave the current filter and history intact', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="400" height="200" xmlns="http://www.w3.org/2000/svg">
    <defs><filter id="badge_blur"><feGaussianBlur stdDeviation="2"/></filter></defs>
    <rect id="badge" x="140" y="30" width="50" height="50" filter="url(#badge_blur)"/>
  </svg>`)
  const badge = page.locator('#badge')
  await badge.click()
  const field = page.locator('#blur input')
  await expect(field).toHaveValue('20')
  const depth = () => page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())
  const before = await depth()
  await field.fill('5px')
  await field.press('Enter')
  expect(await badge.getAttribute('filter')).toBe('url(#badge_blur)')
  await expect(field).toHaveValue('20')
  expect(await depth()).toBe(before)
  await field.fill('0')
  await field.press('Enter')
  await expect(badge).not.toHaveAttribute('filter')
  await page.locator('#tool_undo').click()
  await expect(badge).toHaveAttribute('filter', 'url(#badge_blur)')
})

test('a rejected edit after selection changes restores the new shape’s blur', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="400" height="200" xmlns="http://www.w3.org/2000/svg">
    <defs><filter id="badge_blur"><feGaussianBlur stdDeviation="2"/></filter></defs>
    <rect id="badge" x="140" y="30" width="50" height="50" filter="url(#badge_blur)"/>
    <rect id="other" x="20" y="30" width="50" height="50"/>
  </svg>`)
  await page.locator('#badge').click()
  const field = page.locator('#blur input')
  await field.fill('15')
  await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('other')], true))
  await field.fill('5px')
  await field.press('Enter')
  expect(await field.inputValue()).toBe('0')
  await expect(page.locator('#other')).not.toHaveAttribute('filter')
})

test('blur works on an imported shape whose ID contains parentheses', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="400" height="200" xmlns="http://www.w3.org/2000/svg">
    <rect id="badge(1)" x="30" y="30" width="80" height="60"/>
  </svg>`)
  const shape = page.locator('#svgcontent [id="badge(1)"]')
  await shape.click()
  await page.evaluate(() => window.svgEditor.svgCanvas.setBlur(4, true))
  const check = async () => {
    expect(await shape.evaluate(el => getComputedStyle(el).filter)).not.toBe('none')
    expect(await shape.evaluate(el => Number(window.svgEditor.svgCanvas.getBlur(el)))).toBe(4)
  }
  await check()
  await page.locator('#tool_undo').click()
  await expect(shape).toHaveCSS('filter', 'none')
  await page.locator('#tool_redo').click()
  await check()
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await check()
})
