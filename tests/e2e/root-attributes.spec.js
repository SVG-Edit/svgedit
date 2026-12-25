import { test, expect } from './fixtures.js'
import { openMainMenu, setSvgSource, visitAndApproveStorage } from './helpers.js'

// As in icon sets such as Feather: the shapes take their paint from the root
const icon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"
  color="#ff0000" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/></svg>`

const paint = shape => shape.evaluate(element => {
  const { fill, stroke, strokeWidth, strokeLinecap } = getComputedStyle(element)
  return { fill, stroke, strokeWidth, strokeLinecap }
})
const expected = { fill: 'none', stroke: 'rgb(255, 0, 0)', strokeWidth: '2px', strokeLinecap: 'round' }

test('an opened icon keeps the paint of its root element', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, icon)
  expect(await paint(page.locator('#svgcontent circle'))).toEqual(expected)

  await page.locator('#tool_source').click()
  await expect(page.locator('#svg_source_textarea')).toHaveValue(/<svg (?=[^>]*color="#ff0000")(?=[^>]*stroke="currentColor")[^>]*fill="none"/)
})

test('an imported icon keeps the paint of its root element', async ({ page }) => {
  await visitAndApproveStorage(page)
  await openMainMenu(page)
  const chooser = page.waitForEvent('filechooser')
  await page.locator('#tool_import').click()
  await (await chooser).setFiles({ name: 'icon.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(icon) })

  const shape = page.locator('#svgcontent symbol circle')
  await expect(shape).toHaveCount(1)
  expect(await paint(shape)).toEqual(expected)
})

const chartSource = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"
    role="img" aria-labelledby="chart-title period" aria-describedby="summary">
  <title id="chart-title">Sales</title>
  <desc id="summary">Sales doubled in March.</desc>
  <text id="period" x="10" y="20">Q1</text>
  <rect x="10" y="30" width="60" height="20"/>
</svg>`

test('a saved chart keeps its accessible name and description', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, chartSource)
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await page.setContent(saved)
  const chart = page.locator('svg')
  await expect(chart).toHaveAttribute('role', 'img')
  await expect(chart).toHaveAccessibleName('Sales Q1')
  await expect(chart).toHaveAccessibleDescription('Sales doubled in March.')
})

test('a decorative icon stays hidden from assistive technology after saving', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" aria-hidden="true">
    <circle cx="12" cy="12" r="10"/>
  </svg>`)
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await page.setContent(saved)
  await expect(page.locator('svg')).toHaveAttribute('aria-hidden', 'true')
})

test('an imported chart keeps its own labels after saving and reopening', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><text id="period">Q2</text></svg>')
  await page.evaluate(source => { window.svgEditor.svgCanvas.importSvgString(source) }, chartSource)

  const symbol = page.locator('#svgcontent symbol')
  const checkLabels = async () => {
    const title = await symbol.locator('title').getAttribute('id')
    const period = await symbol.locator('text').getAttribute('id')
    const summary = await symbol.locator('desc').getAttribute('id')
    expect(summary).toBeTruthy()
    expect(period).not.toBe('period')
    await expect(symbol).toHaveAttribute('aria-labelledby', `${title} ${period}`)
    await expect(symbol).toHaveAttribute('aria-describedby', summary)
  }
  await checkLabels()
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await setSvgSource(page, saved)
  await checkLabels()
})
