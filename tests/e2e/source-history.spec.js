import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('Save follows Undo and Redo of an SVG source edit', async ({ page }) => {
  await page.addInitScript(() => {
    delete window.showOpenFilePicker
    delete window.showSaveFilePicker
    delete HTMLInputElement.prototype.showPicker
  })
  await visitAndApproveStorage(page)
  const source = (width, color) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="120">
    <g class="layer"><title>Page ${width}</title>
      <rect id="tile" x="10" y="10" width="40" height="40" fill="${color}"/>
    </g>
  </svg>`
  await setSvgSource(page, source(220, '#ff0000'))
  await setSvgSource(page, source(350, '#0000ff'))

  await page.locator('#sidepanel_handle').first().click()
  await page.evaluate(() => {
    window.svgEditor.svgCanvas.setCurrentZoom(2)
    window.svgEditor.updateCanvas()
  })

  const checkSave = async (width, color) => {
    await expect(page.locator('#tile')).toBeVisible()
    await expect(page.locator('#tile')).toHaveAttribute('fill', color)
    await expect.soft(page.locator('#layerlist tbody tr.layer td.layername')).toHaveText([`Page ${width}`])
    expect.soft(await page.evaluate(() => window.svgEditor.svgCanvas.getZoom())).toBe(2)
    await expect.soft(page.locator('#svgcontent')).toHaveAttribute('width', String(Number(width) * 2))
    await page.locator('#title_panel > p').click()
    const pending = page.waitForEvent('download')
    await page.keyboard.press('s')
    const file = await pending
    const chunks = []
    for await (const chunk of await file.createReadStream()) chunks.push(chunk)
    const saved = await page.evaluate(text => {
      const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
      return [doc.documentElement.getAttribute('width'), doc.querySelector('#tile')?.getAttribute('fill')]
    }, Buffer.concat(chunks).toString())
    expect.soft(saved).toEqual([width, color])
  }

  await page.locator('#tool_undo').click()
  await checkSave('220', '#ff0000')
  await page.locator('#tool_redo').click()
  await checkSave('350', '#0000ff')
})

for (const action of ['Cancel', 'Escape']) {
  test(`reopening SVG source discards edits closed with ${action}`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="120">
      <rect id="tile" width="40" height="40" fill="red"/>
    </svg>`)
    const source = page.locator('#svg_source_textarea')
    await page.locator('#tool_source').click()
    const original = await source.inputValue()
    expect(original).toContain('id="tile"')
    await source.fill(original.replace('id="tile"', 'id="discarded"'))
    if (action === 'Cancel') await page.locator('#tool_source_cancel').click()
    else await source.press('Escape')
    await expect(source).toBeHidden()
    await expect(page.locator('#tile')).toBeVisible()

    await page.locator('#tool_source').click()
    expect(await source.inputValue()).toBe(original)
    await page.locator('#tool_source_save').click()
    await expect(page.locator('#tile')).toBeVisible()
    await expect(page.locator('#discarded')).toHaveCount(0)
  })
}

test('the dynamic size toggle cannot overwrite an edited source draft', async ({ page }) => {
  await visitAndApproveStorage(page)
  await page.locator('#tool_source').click()
  const source = page.locator('#svg_source_textarea')
  const toggle = page.locator('#tool_source_dynamic')
  const original = await source.inputValue()
  const draft = original.replace('</svg>', '<circle r="10"/></svg>')
  await source.fill(draft)
  await toggle.evaluate(input => input.click())
  expect(await source.inputValue()).toBe(draft)
  await expect(toggle).toBeDisabled()

  await source.fill(original)
  await expect(toggle).toBeEnabled()
  await toggle.click()
  await expect(source).not.toHaveValue(original)
})

test('reverting a rejected SVG fragment keeps the drawing and its redo history', async ({ page }) => {
  await visitAndApproveStorage(page)
  const source = id => `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="120">
    <rect id="${id}" width="40" height="40" fill="red"/>
  </svg>`
  await setSvgSource(page, source('original'))
  await setSvgSource(page, source('later'))
  await page.locator('#tool_undo').click()
  await expect(page.locator('#original')).toBeVisible()

  await setSvgSource(page, '<g xmlns="http://www.w3.org/2000/svg"><circle id="fragment" r="20"/></g>')
  const dialog = page.locator('se-elix-alert-dialog')
  await expect(dialog).toContainText('Revert back to original SVG source?')
  await dialog.getByRole('button', { name: 'Ok' }).click()
  await expect(page.locator('#svg_source_textarea')).toBeHidden()
  await expect(page.locator('#fragment')).toHaveCount(0)
  await expect(page.locator('#original')).toBeVisible()
  await page.locator('#tool_source').click()
  await expect(page.locator('#svg_source_textarea')).toHaveValue(/id="original"/)
  await page.locator('#tool_source_cancel').click()

  await page.locator('#tool_redo').click()
  await expect(page.locator('#later')).toBeVisible()
  await page.locator('#tool_undo').click()
  await expect(page.locator('#original')).toBeVisible()
})

test('cancelling the discard prompt keeps the source draft in copy mode', async ({ page }) => {
  await visitAndApproveStorage(page)
  await page.evaluate(() => window.svgEditor.topPanel.showSourceEditor(null, true))
  const source = page.locator('#svg_source_textarea')
  const draft = (await source.inputValue()).replace('</svg>', '<circle r="20"/></svg>')
  await source.fill(draft)
  const done = page.locator('#copy_save_done')
  await done.click()
  const prompt = page.locator('se-elix-alert-dialog')
  await prompt.getByRole('button', { name: 'Cancel' }).click()
  await expect(source).toBeVisible()
  await expect(source).toHaveValue(draft)
  await done.click()
  await prompt.getByRole('button', { name: 'Ok', exact: true }).click()
  await expect(source).toBeHidden()
})
