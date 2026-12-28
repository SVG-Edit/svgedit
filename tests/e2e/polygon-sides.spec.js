import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const centerOf = (polygon) => polygon.evaluate((element) => {
  const vertices = Array.from(element.points).slice(0, Number(element.getAttribute('sides')))
  return {
    x: vertices.reduce((sum, { x }) => sum + x, 0) / vertices.length,
    y: vertices.reduce((sum, { y }) => sum + y, 0) / vertices.length
  }
})

const undoSize = (page) => page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())

const squarePoints = '250,200 200,250 150,200 200,150 250,200'

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer">
      <title>Layer 1</title>
      <polygon id="shape" shape="regularPoly" sides="4" orient="x" edge="70.710678" cx="200" cy="200"
        fill="#ff0000" points="${squarePoints}" />
    </g>
  </svg>`)
  await page.locator('#shape').click()
})

test('changing the number of sides keeps the polygon in place', async ({ page }) => {
  const polygon = page.locator('#shape')
  const sides = page.locator('#polySides input')

  for (const value of ['5', '6', '3', '4']) {
    await sides.fill(value)
    await sides.press('Enter')
    await expect(polygon).toHaveAttribute('sides', value)
    // The first vertex is repeated to close the outline
    expect(await polygon.evaluate((element) => element.points.length)).toBe(Number(value) + 1)
    const { x, y } = await centerOf(polygon)
    expect(x).toBeCloseTo(200, 1)
    expect(y).toBeCloseTo(200, 1)
  }
})

test('a fractional number of sides is rounded', async ({ page }) => {
  const polygon = page.locator('#shape')
  const sides = page.locator('#polySides input')

  for (const [value, rounded] of [['5.4', '5'], ['6.5', '7'], ['4', '4']]) {
    await sides.fill(value)
    await sides.press('Enter')
    await expect(polygon).toHaveAttribute('sides', rounded)
    await expect(sides).toHaveValue(rounded)
    const { x, y } = await centerOf(polygon)
    expect(x).toBeCloseTo(200, 1)
    expect(y).toBeCloseTo(200, 1)
  }
})

test('one undo restores the number of sides and the outline', async ({ page }) => {
  const polygon = page.locator('#shape')
  const sides = page.locator('#polySides input')
  const before = await undoSize(page)

  await sides.fill('6')
  await sides.press('Enter')
  await expect(polygon).toHaveAttribute('sides', '6')
  const changed = await polygon.getAttribute('points')
  expect(changed).not.toBe(squarePoints)
  expect(await undoSize(page)).toBe(before + 1)

  await page.locator('#tool_undo').click()
  await expect(polygon).toHaveAttribute('sides', '4')
  await expect(polygon).toHaveAttribute('points', squarePoints)

  await page.locator('#tool_redo').click()
  await expect(polygon).toHaveAttribute('sides', '6')
  await expect(polygon).toHaveAttribute('points', changed)
})

test('typing a number of sides that starts with 1 keeps the polygon in place', async ({ page }) => {
  const polygon = page.locator('#shape')
  const sides = page.locator('#polySides input')
  const before = await undoSize(page)

  await sides.click()
  await page.keyboard.type('12')
  // The polygon waits for the whole number
  await expect(polygon).toHaveAttribute('points', squarePoints)
  await page.keyboard.press('Enter')

  await expect(polygon).toHaveAttribute('sides', '12')
  const { x, y } = await centerOf(polygon)
  expect(x).toBeCloseTo(200, 1)
  expect(y).toBeCloseTo(200, 1)
  expect(await undoSize(page)).toBe(before + 1)
})

test('clearing the number of sides leaves the polygon alone', async ({ page }) => {
  const polygon = page.locator('#shape')
  const sides = page.locator('#polySides input')

  await sides.click()
  await page.keyboard.press('Backspace')
  await expect(sides).toHaveValue('')
  await page.keyboard.press('Tab')

  await expect(sides).toHaveValue('4')
  await expect(polygon).toHaveAttribute('points', squarePoints)
})

test('a polygon keeps its sides when fewer than 3 are typed', async ({ page }) => {
  const polygon = page.locator('#shape')
  const sides = page.locator('#polySides input')

  for (const [value, key] of [['1', 'Tab'], ['2', 'Enter']]) {
    await sides.click()
    await page.keyboard.type(value)
    await page.keyboard.press(key)
    await expect(sides).toHaveValue('4')
    await expect(polygon).toHaveAttribute('sides', '4')
    await expect(polygon).toHaveAttribute('points', squarePoints)
  }
})

test('a number of sides typed before an arrow key at the limit is not lost', async ({ page }) => {
  const polygon = page.locator('#shape')
  const sides = page.locator('#polySides input')

  for (const [value, result] of [['3', '3'], ['2', '3']]) {
    await sides.click()
    await page.keyboard.type(value)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Tab')
    await expect(sides).toHaveValue(result)
    await expect(polygon).toHaveAttribute('sides', result)
  }
})
