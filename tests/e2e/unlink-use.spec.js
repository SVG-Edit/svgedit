import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('unlink a use of a shape', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  const unlink = async (page, artwork) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
      <g class="layer"><title>Layer 1</title>${artwork}</g>
    </svg>`)
    await page.locator('#instance').click()
    await page.locator('#tool_unlink_use').click()
    await expect(page.locator('#instance')).toHaveCount(0)
  }

  test('keeps the shape and leaves a copy in place of the use', async ({ page }) => {
    await unlink(page, `<rect id="shape" x="20" y="20" width="60" height="40"/>
      <use id="instance" href="#shape" x="100" y="50" fill="blue"/>`)

    const shapes = page.locator('#svgcontent .layer > rect')
    const expectUnlinked = async () => {
      await expect(shapes).toHaveCount(2)
      await expect(shapes.first()).toHaveAttribute('id', 'shape')
      await expect(shapes.last()).not.toHaveAttribute('id', 'shape')
      await expect(shapes.last()).toHaveAttribute('x', '120')
      await expect(shapes.last()).toHaveAttribute('y', '70')
      await expect(shapes.last()).toHaveCSS('fill', 'rgb(0, 0, 255)')
    }
    await expectUnlinked()

    await page.locator('#tool_undo').click()
    await expect(page.locator('#instance')).toHaveAttribute('href', '#shape')
    await expect(page.locator('#instance')).toBeVisible()
    await expect(shapes).toHaveCount(1)

    await page.locator('#tool_redo').click()
    await expect(page.locator('#instance')).toHaveCount(0)
    await expectUnlinked()
  })

  test('keeps a group with its own look', async ({ page }) => {
    await unlink(page, `<g id="shape" transform="translate(20 10)" opacity="0.5" fill="green">
        <rect x="20" y="20" width="60" height="40"/>
      </g>
      <use id="instance" href="#shape" x="100" y="50"/>`)

    const groups = page.locator('#svgcontent .layer > g')
    await expect(groups).toHaveCount(2)
    await expect(groups.locator('rect')).toHaveCount(2)
    await expect(groups.last()).toHaveAttribute('opacity', '0.5')
    await expect(groups.last()).toHaveAttribute('fill', 'green')
    const [original, copy] = await groups.locator('rect').evaluateAll(
      rects => rects.map(rect => rect.getBoundingClientRect().toJSON())
    )
    expect(copy.x - original.x).toBeCloseTo(100, 1)
    expect(copy.y - original.y).toBeCloseTo(50, 1)
    expect(copy.width).toBeCloseTo(original.width, 1)
  })

  test('keeps a text', async ({ page }) => {
    await unlink(page, `<text id="shape" x="40" y="60" font-size="30">Hello</text>
      <use id="instance" href="#shape" x="100" y="50"/>`)

    await expect(page.locator('#svgcontent .layer > text')).toHaveText(['Hello', 'Hello'])
  })
})
