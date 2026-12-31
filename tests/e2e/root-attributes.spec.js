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

test('renaming a text label keeps the accessible name and description of the chart', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, chartSource.replace('aria-describedby="summary"', 'aria-describedby="summary period period2"')
    .replace('</svg>', '<text id="period2" x="100" y="20">Q2</text></svg>'))
  const result = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const root = canvas.getSvgContent()
    const read = () => [root.getAttribute('aria-labelledby'), root.getAttribute('aria-describedby')]
    const before = read()
    canvas.changeSelectedAttribute('id', 'quarter', [document.getElementById('period')])
    const renamed = read()
    canvas.undoMgr.undo()
    const undone = read()
    canvas.undoMgr.redo()
    return { before, renamed, undone, redone: read(), saved: canvas.getSvgString() }
  })
  const original = ['chart-title period', 'summary period period2']
  const renamed = ['chart-title quarter', 'summary quarter period2']
  expect(result.before).toEqual(original)
  expect(result.renamed).toEqual(renamed)
  expect(result.undone).toEqual(original)
  expect(result.redone).toEqual(renamed)
  await page.setContent(result.saved)
  await expect(page.locator('svg')).toHaveAccessibleName('Sales Q1')
  await expect(page.locator('svg')).toHaveAccessibleDescription('Sales doubled in March. Q1 Q2')
})

test('a diagram keeps styles scoped to its root ID when opened and saved', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" id="chart.v1" width="300" height="200">
    <style>#chart\\.v1 .edge { stroke: navy } [id="chart.v1"] .node { fill: gold }</style>
    <path class="edge" d="M40 60H220"/>
    <rect class="node" x="20" y="40" width="60" height="40"/>
  </svg>`)

  const paint = () => page.evaluate(() => {
    const edge = document.querySelector('#svgcontent .edge')
    const node = document.querySelector('#svgcontent .node')
    return [getComputedStyle(edge).stroke, getComputedStyle(node).fill]
  })
  const colors = ['rgb(0, 0, 128)', 'rgb(255, 215, 0)']
  expect(await paint()).toEqual(colors)

  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await setSvgSource(page, saved)
  expect(await paint()).toEqual(colors)
  await page.setContent(saved)
  await expect(page.locator('svg[id="chart.v1"] .edge')).toHaveCSS('stroke', colors[0])
  await expect(page.locator('svg[id="chart.v1"] .node')).toHaveCSS('fill', colors[1])
})

test('an empty data flag on the root still styles the drawing after saving', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90" data-active="">
    <style>svg[data-active] rect { fill: teal }</style>
    <rect width="60" height="20"/>
  </svg>`)
  const shape = page.locator('#svgcontent rect')
  await expect(shape).toHaveCSS('fill', 'rgb(0, 128, 128)')
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await setSvgSource(page, saved)
  await expect(page.locator('#svgcontent')).toHaveAttribute('data-active', '')
  await expect(shape).toHaveCSS('fill', 'rgb(0, 128, 128)')
})
