import { test, expect } from './fixtures.js'
import { clickDrawing, setSvgSource, visitAndApproveStorage } from './helpers.js'

// The square fills the viewBox, so it shows how the symbol fits the instance.
const cases = [
  ['the size of the use', 'viewBox="0 0 24 24"', 'width="120" height="120"', [100, 50, 120, 120]],
  ['the size of the symbol', 'viewBox="0 0 24 24" width="48" height="48"', '', [100, 50, 48, 48]],
  ['a percentage', 'viewBox="0 0 24 24"', 'width="25%" height="100"', [100, 50, 100, 100]],
  ['a font relative size', 'viewBox="0 0 24 24"', 'width="3em" height="3em"', [100, 50, 60, 60]],
  ['a percentage position', 'viewBox="0 0 24 24"', 'x="50%" y="10%" width="48" height="48"', [200, 30, 48, 48]],
  ['a viewBox that starts elsewhere', 'viewBox="-12 6 24 24"', 'width="48" height="48"', [100, 50, 48, 48]],
  ['a wide instance', 'viewBox="0 0 24 24"', 'width="120" height="60"', [130, 50, 60, 60]],
  ['xMaxYMid', 'viewBox="0 0 24 24" preserveAspectRatio="xMaxYMid"', 'width="120" height="60"', [160, 50, 60, 60]],
  ['xMidYMin', 'viewBox="0 0 24 24" preserveAspectRatio="xMidYMin meet"', 'width="60" height="120"', [100, 50, 60, 60]],
  ['xMidYMax', 'viewBox="0 0 24 24" preserveAspectRatio="xMidYMax meet"', 'width="60" height="120"', [100, 110, 60, 60]],
  ['slice', 'viewBox="0 0 24 24" preserveAspectRatio="xMinYMin slice"', 'width="120" height="60"', [100, 50, 120, 120]],
  ['none', 'viewBox="0 0 24 24" preserveAspectRatio="none"', 'width="120" height="60"', [100, 50, 120, 60]]
]

test.describe('unlink a symbol with a viewBox', () => {
  for (const [name, symbol, use, expected] of cases) {
    test(`keeps the size and place with ${name}`, async ({ page }) => {
      await visitAndApproveStorage(page)
      const [x, y] = symbol.includes('-12') ? [-12, 6] : [0, 0]
      await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
        <defs><symbol id="icon" ${symbol}><rect x="${x}" y="${y}" width="24" height="24" fill="blue"/></symbol></defs>
        <g class="layer" font-size="20"><title>Layer 1</title><use id="instance" href="#icon" ${use.includes('x=') ? '' : 'x="100" y="50"'} ${use}/></g>
      </svg>`)

      await clickDrawing(page, expected[0] + 10, expected[1] + 10)
      await page.locator('#tool_unlink_use').click()
      await expect(page.locator('#instance')).toHaveCount(0)

      const artwork = page.locator('#svgcontent .layer > rect')
      await expect(artwork).toHaveCount(1)
      const box = await artwork.evaluate(
        rect => ['x', 'y', 'width', 'height'].map(name => Number(rect.getAttribute(name)))
      )
      box.forEach((value, i) => expect(value).toBeCloseTo(expected[i], 3))

      await page.locator('#tool_undo').click()
      await expect(page.locator('#instance')).toHaveCount(1)
      await expect(artwork).toHaveCount(0)
    })
  }
})

// Each one is drawn in a symbol that is 100 units wide and high
const percentages = {
  'a rectangle': '<rect x="10%" y="10%" width="50%" height="40%"/>',
  'a circle in a group': '<g transform="rotate(5)"><circle cx="50%" cy="50%" r="40%"/></g>',
  'a line and its dashes': '<g><line x1="10%" y1="10%" x2="90%" y2="80%" stroke="red" stroke-width="5%" stroke-dasharray="10% 5%"/></g>',
  'a text': '<text x="50%" y="50%" text-anchor="middle" font-size="20">Hi<tspan x="10%" dy="20%">yo</tspan></text>',
  'a nested viewport': '<svg x="10%" y="10%" width="50%" height="50%" viewBox="0 0 10 10"><rect width="100%" height="50%"/></svg>',
  'a nested viewport without a size': '<svg viewBox="0 0 10 10"><rect width="100%" height="50%"/></svg>',
  'a nested viewport with an automatic size': '<svg width="auto" height="auto" viewBox="0 0 10 10"><rect width="100%" height="50%"/></svg>',
  'a nested symbol': '<use href="#inner" x="10%" width="50%" height="50%"/>',
  'a nested symbol without a size': '<use href="#inner"/>'
}

test.describe('unlink a symbol with percentages', () => {
  for (const [name, artwork] of Object.entries(percentages)) {
    for (const viewport of ['viewBox="0 0 100 100"', 'width="100" height="100"']) {
      test(`keeps the look of ${name} (${viewport})`, async ({ page }) => {
        await visitAndApproveStorage(page)
        await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
          <defs>
            <symbol id="inner" viewBox="0 0 10 10"><path d="M1 1h8v5h-8z" fill="green"/></symbol>
            <symbol id="icon" ${viewport}>${artwork}</symbol>
          </defs>
          <g class="layer"><title>Layer 1</title>
            <use id="instance" href="#icon" x="20" y="10" ${viewport.includes('viewBox') ? 'width="200" height="150"' : ''}/>
          </g>
        </svg>`)
        // Draws the document without the editor around it
        const draw = () => page.evaluate(async () => {
          const { svgCanvas } = window.svgEditor
          svgCanvas.clearSelection()
          const image = new Image()
          image.src = `data:image/svg+xml,${encodeURIComponent(svgCanvas.getSvgString())}`
          await image.decode()
          const context = new OffscreenCanvas(300, 200).getContext('2d')
          context.drawImage(image, 0, 0)
          const { data } = context.getImageData(0, 0, 300, 200)
          return Array.from({ length: data.length / 4 }, (_, i) => data[i * 4 + 3])
        })
        const before = await draw()
        expect(before.filter(alpha => alpha > 0).length).toBeGreaterThan(100)
        const countChanged = async () => (await draw()).filter((alpha, i) => Math.abs(alpha - before[i]) > 60).length

        await page.evaluate(() => {
          const { svgCanvas } = window.svgEditor
          svgCanvas.selectOnly([svgCanvas.getElement('instance')], true)
        })
        await page.locator('#tool_unlink_use').click()
        await expect(page.locator('#instance')).toHaveCount(0)
        // A few pixels at the edges can differ
        expect(await countChanged()).toBeLessThan(20)

        await page.locator('#tool_undo').click()
        await expect(page.locator('#instance')).toHaveCount(1)
        expect(await countChanged()).toBe(0)
      })
    }
  }
})

test.describe('unlink a symbol with percentages in other places', () => {
  const unlink = async (page, symbol) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
      <defs><symbol id="icon" viewBox="0 0 100 100" ${symbol}</symbol></defs>
      <g class="layer"><title>Layer 1</title><use id="instance" href="#icon" width="100" height="100"/></g>
    </svg>`)
    await page.evaluate(() => {
      const { svgCanvas } = window.svgEditor
      svgCanvas.selectOnly([svgCanvas.getElement('instance')], true)
    })
    await page.locator('#tool_unlink_use').click()
    await expect(page.locator('#instance')).toHaveCount(0)
    return page.locator('#svgcontent .layer rect')
  }

  for (const [value, expected] of [['calc(50% - 10px)', 40], ['min(50%, 60px)', 50], ['calc(10px + 2.5e1%)', 35]]) {
    test(`keeps the width in ${value}`, async ({ page }) => {
      const rect = await unlink(page, `><rect width="${value}" height="40%"/>`)
      expect(await rect.evaluate(rect => rect.getBBox().width)).toBeCloseTo(expected, 3)
      await page.locator('#tool_undo').click()
      await expect(page.locator('#icon rect')).toHaveAttribute('width', value)
    })
  }

  test('keeps an outline width from the symbol', async ({ page }) => {
    const rect = await unlink(page, 'stroke="red" stroke-width="8%"><rect x="20" y="20" width="50" height="40"/>')
    await expect(rect).toHaveAttribute('stroke-width', '8')
  })
})
