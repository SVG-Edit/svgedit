import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('undo restores the position and size as they were written', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  for (const [name, attributes] of Object.entries({
    rect: { x: '25%', y: '2cm', width: '20%', height: '5em' },
    circle: { cx: '50%', cy: '30%', r: '1cm' },
    ellipse: { cx: '50%', cy: '3cm', rx: '10%', ry: '1cm' },
    line: { x1: '1in', y1: '10%', x2: '50%', y2: '50%' }
  })) {
    test(`of a ${name}`, async ({ page }) => {
      const source = Object.entries(attributes).map(([attr, value]) => `${attr}="${value}"`).join(' ')
      await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
        <g class="layer"><title>Layer 1</title><${name} id="shape" ${source} stroke="black"/></g>
      </svg>`)
      const shape = page.locator('#shape')
      const first = Object.keys(attributes)[0]
      for (const [method, args] of [['moveSelectedElements', [40, 20]], ['flipSelectedElements', [-1, 1]]]) {
        const before = await shape.boundingBox()
        await page.evaluate(([method, args]) => {
          const { svgCanvas } = window.svgEditor
          svgCanvas.selectOnly([document.getElementById('shape')], true)
          svgCanvas[method](...args)
        }, [method, args])
        if (method === 'moveSelectedElements') await expect(shape).not.toHaveAttribute(first, attributes[first])

        await page.locator('#tool_undo').click()
        for (const [attr, value] of Object.entries(attributes)) {
          await expect(shape).toHaveAttribute(attr, value)
        }
        const after = await shape.boundingBox()
        expect(after.x).toBeCloseTo(before.x, 1)
        expect(after.y).toBeCloseTo(before.y, 1)
      }
    })
  }

  test('without adding the ones that were not there', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
      <g class="layer"><title>Layer 1</title><rect id="shape" x="30" width="60" height="40"/></g>
    </svg>`)
    await page.evaluate(() => {
      const { svgCanvas } = window.svgEditor
      svgCanvas.selectOnly([document.getElementById('shape')], true)
      svgCanvas.moveSelectedElements(40, 20)
    })
    await expect(page.locator('#shape')).toHaveAttribute('y', '20')
    await page.locator('#tool_undo').click()
    await expect(page.locator('#shape')).not.toHaveAttribute('y')
    await page.locator('#tool_redo').click()
    await expect(page.locator('#shape')).toHaveAttribute('y', '20')
  })
})
