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

test('typing a number of sides changes the polygon once', async ({ page }) => {
  const polygon = page.locator('#shape')
  const sides = page.locator('#polySides input')
  const before = await undoSize(page)

  await sides.click()
  await page.keyboard.type('30')
  // The polygon waits for the whole number and doesn't become a triangle first
  await expect(polygon).toHaveAttribute('points', squarePoints)
  await page.keyboard.press('Enter')

  await expect(polygon).toHaveAttribute('sides', '30')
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

test('changing the number of sides keeps the size of a resized polygon', async ({ page }) => {
  const polygon = page.locator('#shape')
  const sides = page.locator('#polySides input')
  const size = () => polygon.evaluate((element) => {
    const { x, y, width, height } = element.getBBox()
    return [x, y, width, height].map(Math.round)
  })

  const grip = await page.locator('#selectorGrip_resize_se').boundingBox()
  const x = grip.x + grip.width / 2
  const y = grip.y + grip.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 50, y + 25)
  await page.mouse.move(x + 100, y + 50)
  await page.mouse.up()
  await expect.poll(size).toEqual([150, 150, 200, 150])

  // With edges of the same length, eight corners are on a circle that is
  // sin(180° / 4) / sin(180° / 8) = 1.848 times as large
  await sides.fill('8')
  await sides.press('Enter')
  await expect(polygon).toHaveAttribute('sides', '8')
  expect(await size()).toEqual([65, 86, 370, 277])

  await sides.fill('4')
  await sides.press('Enter')
  await expect(polygon).toHaveAttribute('sides', '4')
  expect(await size()).toEqual([150, 150, 200, 150])
})

test('a polygon keeps at least three sides', async ({ page }) => {
  const polygon = page.locator('#shape')
  const sides = page.locator('#polySides input')
  const before = await polygon.getAttribute('points')
  for (const count of ['2', '1']) {
    await sides.fill(count)
    await sides.press('Enter')
    await expect(polygon).toHaveAttribute('sides', '4')
    await expect(polygon).toHaveAttribute('points', before)
  }
})

test('undoing a side count change puts a rotated polygon back in place', async ({ page }) => {
  const polygon = page.locator('#shape')
  await page.evaluate(() => window.svgEditor.svgCanvas.setRotationAngle(45))
  const corners = () => polygon.evaluate(el => {
    const matrix = el.getCTM()
    return Array.from(el.points, vertex => {
      const { x, y } = vertex.matrixTransform(matrix)
      return [x, y]
    })
  })
  const before = await corners()
  const sides = page.locator('#polySides input')
  await sides.fill('3')
  await sides.press('Enter')
  await expect(polygon).toHaveAttribute('sides', '3')
  const after = await corners()
  await page.locator('#tool_undo').click()
  expect(await corners()).toEqual(before)
  await page.locator('#tool_redo').click()
  expect(await corners()).toEqual(after)
})
