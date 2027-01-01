import { test, expect } from './fixtures.js'
import { openMainMenu, setSvgSource } from './helpers.js'

test.use({ locale: 'en-US' })

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    document.cookie = 'svgeditstore=prefsOnly'
    localStorage.setItem('svg-edit-lang', 'hi')
  })
  await page.goto('/index.html')
  await expect(page.locator('#svgroot')).toBeVisible()
  expect(await page.evaluate(() => window.svgEditor.i18next.language)).toBe('hi')
})

test('Hindi clipboard choices resolve conflicting SVG definitions', async ({ page }) => {
  for (const [label, action] of [
    ['मौजूदा का उपयोग करें', 'use-existing'],
    ['मौजूदा को बदलें', 'replace-existing'],
    ['दोनों रखें', 'keep-both']
  ]) {
    const result = page.evaluate(() => window.svgEditor.resolveClipboardConflicts(window, { conflicts: ['gradient1'] }))
    await expect(page.getByText(/gradient1/)).toBeVisible()
    await page.getByText(label, { exact: true }).click()
    expect(await result).toBe(action)
  }
})

test('shows Hindi sizing tooltips for a selected path', async ({ page }) => {
  await setSvgSource(page, '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><path id="shape" d="M10 10h60v40z"/></svg>')
  await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('shape')], true))
  await expect(page.locator('#selected_width').getByTitle('चौड़ाई बदलें')).toBeVisible()
  await expect(page.locator('#selected_height').getByTitle('ऊँचाई बदलें')).toBeVisible()
  await expect(page.locator('#tool_keep_ratio').getByTitle('अनुपात बनाए रखें')).toBeVisible()
})

test('shows a Hindi error when a drawing cannot be loaded from a URL', async ({ page }) => {
  await page.route('**/missing.svg', route => route.fulfill({ status: 404 }))
  await page.evaluate(() => window.svgEditor.loadFromURL('/missing.svg'))
  await expect(page.locator('se-elix-alert-dialog')).toContainText('URL से छवि लोड नहीं हो सकी')
})

test('shows the export format and quality prompts in Hindi', async ({ page }) => {
  await openMainMenu(page)
  await page.locator('#tool_export').click()
  await expect(page.locator('#export_select')).toHaveText('निर्यात के लिए छवि का फ़ॉर्मैट चुनें:')
  await expect(page.locator('#se-quality #label')).toHaveText('गुणवत्ता:')
})

test('localizes a warning supplied by an exporter in the PNG save notice', async ({ page }) => {
  await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    const png = await canvas.rasterExport('PNG', 1, '', { avoidEvent: true })
    // An external exporter can still report a code without a translation.
    canvas.call('exported', { ...png, issues: [''], issueCodes: ['[stroke-dasharray]'] })
    URL.revokeObjectURL(png.bloburl)
  })
  const notice = page.locator('se-elix-alert-dialog')
  await expect(notice).toContainText('छवि को PNG फ़ाइल के रूप में')
  await expect(notice).toContainText('इन समस्याओं पर भी ध्यान दें: • डैश वाली रेखाएँ बिना अंतराल के दिख सकती हैं।')
})
