import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('Editing a shape that is rotated around another point', () => {
  const hand = (page) => page.locator('#hand')

  const open = async (page, transform) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer"><title>Layer 1</title>
        <rect id="hand" x="316" y="140" width="8" height="100" transform="${transform}"/>
      </g></svg>`)
    await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('hand')], true))
  }
  const change = (page, attr, value) => page.evaluate(
    ([attr, value]) => window.svgEditor.svgCanvas.changeSelectedAttribute(attr, value), [attr, value]
  )
  const box = (page) => hand(page).evaluate((elem) => {
    const { x, y, width, height } = elem.getBoundingClientRect()
    return { x, y, width, height }
  })
  const expectBox = async (page, expected) => {
    const actual = await box(page)
    for (const side of Object.keys(expected)) expect(actual[side]).toBeCloseTo(expected[side], 0)
  }

  // Firefox writes commas between the numbers
  const expectRotation = (page, ...numbers) =>
    expect(hand(page)).toHaveAttribute('transform', new RegExp(`^rotate\\(${numbers.join(',? ')}\\)$`))

  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  for (const transform of ['rotate(90 320 240)', 'rotate(90)', 'translate(300 -100) rotate(90 20 30)', 'rotate(0) rotate(90 320 240)']) {
    test(`${transform} stays in place when the position changes`, async ({ page }) => {
      await open(page, transform)
      const before = await box(page)

      await change(page, 'x', 346)
      await expectBox(page, { ...before, x: before.x + 30 })
      const after = await box(page)

      await page.locator('#tool_undo').click()
      await expectBox(page, before)
      await page.locator('#tool_redo').click()
      await expectBox(page, after)
    })
  }

  test('a height change moves the rotation center with the shape, and undo restores it', async ({ page }) => {
    await open(page, 'rotate(60 320 240)')
    await change(page, 'height', 90)
    await expectRotation(page, 60, 320, 235)
    await page.locator('#tool_undo').click()
    await expectRotation(page, 60, 320, 240)
  })

  test('many changes do not make the rotation center drift', async ({ page }) => {
    await open(page, 'rotate(33 320 240)')
    for (let i = 1; i <= 50; i++) await change(page, 'x', 316 + i)
    await expectRotation(page, 33, 370, 240)
    for (let i = 0; i < 50; i++) await page.locator('#tool_undo').click()
    await expectRotation(page, 33, 320, 240)
  })

  test('a shape rotated around its own center still turns around it', async ({ page }) => {
    await open(page, 'rotate(60 320 190)')
    await change(page, 'height', 90)
    await expectRotation(page, 60, 320, 185)
  })
})
