import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('undo in the built editor', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
      <g class="layer"><title>Layer 1</title>
        <text id="lines" x="100" y="120" font-size="24">One<tspan id="second" x="120" y="150">Two</tspan></text>
      </g>
    </svg>`)
  })

  const savedSize = page => page.evaluate(() => {
    const svg = new DOMParser().parseFromString(window.svgEditor.svgCanvas.getSvgString(), 'image/svg+xml')
    return [svg.documentElement.getAttribute('width'), svg.documentElement.getAttribute('height')]
  })

  const expectSize = async (page, width, height) => {
    expect(await savedSize(page)).toEqual([width, height])
    const canvas = page.locator('#canvasBackground')
    await expect(canvas).toHaveAttribute('width', width)
    await expect(canvas).toHaveAttribute('height', height)
  }

  test('restores the document size', async ({ page }) => {
    await page.evaluate(() => {
      window.svgEditor.svgCanvas.setResolution(500, 333)
      window.svgEditor.updateCanvas()
    })
    await expectSize(page, '500', '333')

    await page.locator('#tool_undo').click()
    await expectSize(page, '400', '300')

    await page.locator('#tool_redo').click()
    await expectSize(page, '500', '333')
  })

  test('restores the layers', async ({ page }) => {
    const layers = page.locator('#layerlist td.layername')
    await expect(layers).toHaveText(['Layer 1'])
    await page.evaluate(() => {
      window.svgEditor.svgCanvas.createLayer('Layer 2')
      window.svgEditor.layersPanel.populateLayers()
    })
    await expect(layers).toHaveText(['Layer 2', 'Layer 1'])

    await page.locator('#tool_undo').click()
    await expect(layers).toHaveText(['Layer 1'])

    await page.locator('#tool_redo').click()
    await expect(layers).toHaveText(['Layer 2', 'Layer 1'])
  })

  test('keeps the lines of a text in place', async ({ page }) => {
    const lines = page.locator('#lines')
    const second = page.locator('#second')
    await page.evaluate(() => {
      const { svgCanvas } = window.svgEditor
      svgCanvas.selectOnly([svgCanvas.getElement('lines')])
      svgCanvas.changeSelectedAttribute('x', 80)
    })
    await expect(lines).toHaveAttribute('x', '80')

    await page.locator('#tool_undo').click()
    await expect(lines).toHaveAttribute('x', '100')
    await expect(second).toHaveAttribute('x', '120')
    await expect(second).toHaveAttribute('y', '150')

    await page.locator('#tool_redo').click()
    await expect(lines).toHaveAttribute('x', '80')
    await expect(second).toHaveAttribute('x', '120')
    await expect(second).toHaveAttribute('y', '150')
  })
})
