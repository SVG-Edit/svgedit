import { test, expect } from './fixtures.js'
import { openMainMenu, setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('Shapes and images', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  test('renders a shape and image', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer">
        <title>Layer 1</title>
        <rect id="svg_1" x="50" y="50" width="80" height="80" fill="#00ff00" />
        <image id="svg_2" href="./images/logo.svg" x="150" y="150" width="80" height="80" />
      </g>
    </svg>`)
    await expect(page.locator('#svg_1')).toHaveAttribute('width', /.+/)
    await expect(page.locator('#svg_2')).toHaveAttribute('href', './images/logo.svg')
    await page.locator('#svg_2').click()
  })

  async function importPng (page, width, height) {
    const png = await page.evaluate(([w, h]) => {
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      canvas.getContext('2d').fillRect(0, 0, w, h)
      return canvas.toDataURL()
    }, [width, height])
    await openMainMenu(page)
    const chooser = page.waitForEvent('filechooser')
    await page.locator('#tool_import').click()
    await (await chooser).setFiles({
      name: 'tile.png',
      mimeType: 'image/png',
      buffer: Buffer.from(png.split(',')[1], 'base64')
    })
    await expect(page.locator('#svgcontent image')).toBeVisible()
    await page.locator('#title_panel > p').click()
    return png
  }

  for (const [width, height] of [[100, 60], [640, 480]]) {
    test(`one Undo removes a ${width} × ${height} PNG and keeps the previous rectangle`, async ({ page }) => {
      await page.keyboard.press('r')
      const box = await page.locator('#canvasBackground > rect').boundingBox()
      await page.mouse.move(box.x + 80, box.y + 70)
      await page.mouse.down()
      await page.mouse.move(box.x + 200, box.y + 160)
      await page.mouse.up()
      const rect = page.locator('#svgcontent g.layer > rect')
      await expect(rect).toBeVisible()

      await page.evaluate(() => { window.svgEditor.showSaveWarning = false })
      const png = await importPng(page, width, height)
      expect.soft(await page.evaluate(() => window.svgEditor.showSaveWarning)).toBe(true)
      const image = page.locator('#svgcontent image')
      const bounds = () => image.evaluate(el => {
        const { x, y, width, height } = el.getBBox()
        return [x, y, width, height]
      })
      const centered = [(640 - width) / 2, (480 - height) / 2, width, height]
      expect(await bounds()).toEqual(centered)

      await page.locator('#tool_undo').click()
      await expect(rect).toBeVisible()
      await expect(image).toHaveCount(0)
      expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())).not.toContain('data:image/png')

      await page.locator('#tool_redo').click()
      await expect(image).toHaveAttribute('href', png)
      expect(await bounds()).toEqual(centered)
    })
  }

  test('PNG import does not move a shape selected by an extension', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <rect id="marker" x="20" y="20" width="24" height="16" fill="blue"/>
    </svg>`)
    await page.evaluate(() => {
      const canvas = window.svgEditor.svgCanvas
      return canvas.addExtension('select-marker', async () => ({
        elementChanged ({ elems }) {
          if (elems.some(el => el?.localName === 'image')) {
            canvas.selectOnly([canvas.getSvgContent().getElementById('marker')])
          }
        }
      }), {})
    })

    await importPng(page, 100, 60)
    const marker = page.locator('#marker')
    expect(await marker.evaluate(el => window.svgEditor.svgCanvas.getSelectedElements()[0] === el)).toBe(true)
    await expect(marker).toHaveAttribute('x', '20')
    await expect(marker).toHaveAttribute('y', '20')
    await page.locator('#tool_undo').click()
    await expect(page.locator('#svgcontent image')).toHaveCount(0)
    await expect(marker).toHaveAttribute('x', '20')
    await expect(marker).toHaveAttribute('y', '20')
  })
})
