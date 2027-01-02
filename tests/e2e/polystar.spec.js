import { readFile } from 'node:fs/promises'
import { test, expect } from './fixtures.js'
import { openMainMenu, setSvgSource, visitAndApproveStorage } from './helpers.js'

async function drawStar (page) {
  await page.locator('#tools_polygon .handle').click()
  await page.locator('#tool_star').click()
  const { x, y, width, height } = await page.locator('#svgcontent').boundingBox()
  const centerX = x + width / 2
  const centerY = y + height / 2
  await page.mouse.move(centerX, centerY)
  await page.mouse.down()
  await page.mouse.move(centerX + 60, centerY)
  await page.mouse.up()
  const shape = page.locator('#svgcontent polygon')
  await expect(shape).toHaveCount(1)
  // The canvas records the insertion after the drawing animation finishes.
  await expect.poll(() => page.evaluate(() => (
    window.svgEditor.svgCanvas.undoMgr.getNextUndoCommandText()
  ))).toBe('Create polygon')
  await page.locator('#tool_select').click()
  await shape.click()
  return shape
}

async function changeNumber (field, value) {
  await field.fill(value)
  await field.press('Enter')
}

async function selectStar (star) {
  await star.evaluate((element) => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.clearSelection()
    svgCanvas.addToSelection([element], true)
  })
}

test('restores star controls after confirming SVG Source and edits the geometry', async ({ page }) => {
  await visitAndApproveStorage(page)
  const star = await drawStar(page)
  const points = page.locator('#starNumPoints input')
  const multiplier = page.locator('#RadiusMultiplier input')
  const shift = page.locator('#radialShift input')
  await changeNumber(points, '7')
  await expect(star).toHaveAttribute('point', '7')
  await changeNumber(multiplier, '2')
  await expect(star).toHaveAttribute('starRadiusMultiplier', '2')

  await page.locator('#tool_source').click()
  await expect(page.locator('#svg_source_textarea')).toBeVisible()
  await page.locator('#tool_source_save').click()
  await expect(page.locator('#se-svg-editor-dialog')).toHaveAttribute('dialog', 'closed')
  await selectStar(star)

  await expect(points).toBeVisible()
  await expect(points).toHaveValue('7')
  await expect(multiplier).toHaveValue('2')
  const undoSize = () => page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())
  const previousUndoSize = await undoSize()
  const savedGeometry = await star.getAttribute('points')
  await changeNumber(multiplier, '4')
  await expect(star).not.toHaveAttribute('points', savedGeometry)
  await expect(star).toHaveAttribute('starRadiusMultiplier', '4')
  await expect.poll(undoSize).toBe(previousUndoSize + 1)
  const adjustedRadius = await star.getAttribute('points')
  await page.locator('#tool_undo').click()
  await expect(star).toHaveAttribute('points', savedGeometry)
  await expect(star).toHaveAttribute('starRadiusMultiplier', '2')
  await page.locator('#tool_redo').click()
  await expect(star).toHaveAttribute('points', adjustedRadius)
  await expect(star).toHaveAttribute('starRadiusMultiplier', '4')

  await selectStar(star)
  await changeNumber(shift, '0.25')
  await expect(star).not.toHaveAttribute('points', adjustedRadius)
  await expect(star).toHaveAttribute('radialshift', '0.25')
})

test('restores the saved radius multiplier after Save As and Open', async ({ page }) => {
  await page.addInitScript(() => {
    delete window.showSaveFilePicker
    delete window.showOpenFilePicker
  })
  await visitAndApproveStorage(page)
  const star = await drawStar(page)
  const multiplier = page.locator('#RadiusMultiplier input')
  await changeNumber(multiplier, '2')
  await expect(star).toHaveAttribute('starRadiusMultiplier', '2')

  await openMainMenu(page)
  const downloading = page.waitForEvent('download')
  await page.locator('#tool_save_as').click()
  const file = await downloading
  const buffer = await readFile(await file.path())
  await visitAndApproveStorage(page)
  await openMainMenu(page)
  const choosingFile = page.waitForEvent('filechooser')
  await page.locator('#tool_open').click()
  const chooser = await choosingFile
  await chooser.setFiles({
    name: 'star.svg',
    mimeType: 'image/svg+xml',
    buffer
  })
  await expect(page.locator('#svgcontent polygon')).toHaveCount(1)
  await star.click()

  await expect(star).toHaveAttribute('starRadiusMultiplier', '2')
  await expect(multiplier).toBeVisible()
  await expect(multiplier).toHaveValue('2')
})

test('existing star markup keeps its shape controls after import', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer">
      <title>Layer 1</title>
      <polygon id="legacy-star" shape="star" point="4" r="40" orient="point" radialshift="0" starRadiusMultiplier="2"
        points="100,60 114,86 140,100 114,114 100,140 86,114 60,100 86,86" />
    </g>
  </svg>`)
  const star = page.locator('#legacy-star')
  await star.click()
  await expect(page.locator('#starNumPoints input')).toHaveValue('4')
  await expect(page.locator('#RadiusMultiplier input')).toHaveValue('2')
  await expect(page.locator('#star_panel')).toBeVisible()
})

for (const [field, attribute, value, key] of [
  ['starNumPoints', 'point', '12', 'Enter'],
  ['RadiusMultiplier', 'starRadiusMultiplier', '4.5', 'Tab'],
  ['radialShift', 'radialshift', '1.25', 'Enter']
]) {
  test(`typing in ${field} can be cancelled or undone as one edit`, async ({ page }) => {
    await visitAndApproveStorage(page)
    const star = await drawStar(page)
    const input = page.locator(`#${field} input`)
    const original = await input.inputValue()
    const points = await star.getAttribute('points')
    const undoSize = () => page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())
    const before = await undoSize()

    await input.click()
    await page.keyboard.type(value)
    await expect(star).toHaveAttribute('points', points)
    await page.keyboard.press('Escape')
    await expect(input).toHaveValue(original)
    expect(await undoSize()).toBe(before)

    await input.selectText()
    await page.keyboard.type(value)
    await page.keyboard.press(key)
    await expect(star).toHaveAttribute(attribute, value)
    await expect(star).not.toHaveAttribute('points', points)
    expect(await undoSize()).toBe(before + 1)
    await page.locator('#tool_undo').click()
    await expect(star).toHaveAttribute(attribute, original)
    await expect(star).toHaveAttribute('points', points)
  })
}

test('draws a five-point star without retracing its first edge', async ({ page }) => {
  await visitAndApproveStorage(page)
  const star = await drawStar(page)
  expect(await star.evaluate(el => el.points.length)).toBe(10)
})

test('rounds fractional star points in both the panel and the drawing', async ({ page }) => {
  await visitAndApproveStorage(page)
  const star = await drawStar(page)
  const points = page.locator('#starNumPoints input')
  await changeNumber(points, '6.5')
  expect(await points.inputValue()).toBe('7')
  expect(await star.getAttribute('point')).toBe('7')
  expect(await star.evaluate(el => el.points.length)).toBe(14)
})

for (const count of [1, 2]) {
  test(`keeps the stretched inner radius of a ${count}-point star`, async ({ page }) => {
    await visitAndApproveStorage(page)
    const vertices = count === 1 ? '300,150 350,200' : '300,150 350,200 300,250 250,200'
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
      <g class="layer"><title>Layer 1</title>
        <polygon shape="star" point="${count}" cx="300" cy="200" r="100" starRadiusMultiplier="2"
          radialshift="${count === 1 ? -Math.PI / 2 : 0}" points="${vertices}" />
      </g>
    </svg>`)
    const star = page.locator('#svgcontent polygon')
    await selectStar(star)
    await changeNumber(page.locator('#RadiusMultiplier input'), '4')
    expect(await star.evaluate(el => el.points[1].x)).toBeCloseTo(325)
  })
}

test('a copied star can go down to one tip and back without jumping', async ({ page }) => {
  await visitAndApproveStorage(page)
  await drawStar(page)
  await changeNumber(page.locator('#radialShift input'), '0.25')
  await page.locator('#tool_clone').click()
  const stars = page.locator('#svgcontent polygon')
  await expect(stars).toHaveCount(2)
  const copy = stars.last()
  const outline = () => copy.evaluate(el => Array.from(el.points, p => [p.x, p.y]).slice(0, 10))
  const before = await outline()
  const field = page.locator('#starNumPoints input')
  await changeNumber(field, '1')
  await expect(copy).toHaveAttribute('point', '1')
  expect(await outline()).toHaveLength(2)
  await changeNumber(field, '5')
  await expect(copy).toHaveAttribute('point', '5')
  const after = await outline()
  for (const [index, [x, y]] of before.entries()) {
    expect(after[index][0]).toBeCloseTo(x, 2)
    expect(after[index][1]).toBeCloseTo(y, 2)
  }
  await page.locator('#tool_undo').click()
  await expect(copy).toHaveAttribute('point', '1')
  await page.locator('#tool_redo').click()
  expect(await outline()).toEqual(after)
})

test('a one-tip star carries its center when copied', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer"><title>Layer 1</title>
      <polygon shape="star" point="1" cx="300" cy="200" r="50" starRadiusMultiplier="2"
        radialshift="${-Math.PI / 2}" points="300,150 325,200" />
    </g>
  </svg>`)
  const stars = page.locator('#svgcontent polygon')
  await selectStar(stars.first())
  await page.locator('#tool_clone').click()
  await expect(stars).toHaveCount(2)
  const copy = stars.last()
  const [tipX, tipY] = await copy.evaluate(el => [el.points[0].x, el.points[0].y])
  expect(tipX).toBeGreaterThan(300)
  expect(tipY).toBeGreaterThan(150)
  await changeNumber(page.locator('#starNumPoints input'), '4')
  await expect(copy).toHaveAttribute('point', '4')
  const [x, y] = await copy.evaluate(el => [el.points[4].x, el.points[4].y])
  expect(x).toBeCloseTo(tipX)
  // The opposite tip is one diameter below the first.
  expect(y).toBeCloseTo(tipY + 100)
})

test('keeps the rotation pivot through point edits, Undo and Redo', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer"><title>Layer 1</title>
      <polygon shape="star" point="5" r="100" starRadiusMultiplier="2" transform="rotate(30 300 190.45)"
        points="300,100 329,160 395,169 348,215 359,281 300,250 241,281 252,215 205,169 271,160" />
    </g>
  </svg>`)
  const star = page.locator('#svgcontent polygon')
  await selectStar(star)
  const pivot = () => star.evaluate(el => {
    const { e, f } = el.transform.baseVal.getItem(0).matrix
    return [e, f]
  })
  const [x, y] = await pivot()
  await changeNumber(page.locator('#starNumPoints input'), '6')
  await expect(star).toHaveAttribute('point', '6')
  expect(await pivot()).toEqual([x, y])
  await page.locator('#tool_undo').click()
  expect(await pivot()).toEqual([x, y])
  await page.locator('#tool_redo').click()
  const [redoX, redoY] = await pivot()
  expect(redoX).toBeCloseTo(x)
  expect(redoY).toBeCloseTo(y)
})

test('resizes the selected star grips after Undo and Redo', async ({ page }) => {
  await visitAndApproveStorage(page)
  await drawStar(page)
  const grip = page.locator('#selectorGrip_resize_e')
  const before = await grip.getAttribute('cx')
  await changeNumber(page.locator('#starNumPoints input'), '6')
  const after = await grip.getAttribute('cx')
  expect(after).not.toBe(before)
  // Replay the edit with a handler that retains selection, unlike the toolbar.
  const replay = action => page.evaluate(method => {
    const canvas = window.svgEditor.svgCanvas
    const command = canvas.undoMgr.undoStack.at(-1)
    command[method]({
      handleHistoryEvent (type, cmd) {
        if (type.startsWith('after_')) canvas.call('changed', cmd.elements())
      }
    })
  }, action)
  await replay('unapply')
  expect(await grip.getAttribute('cx')).toBe(before)
  await replay('apply')
  expect(await grip.getAttribute('cx')).toBe(after)
})

for (const [tool, name, type] of [
  ['#tool_star', 'star', 'star'],
  ['#tool_polygon', 'polygon', 'regularPoly']
]) {
  test(`a ${name} follows the pointer at any zoom`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await page.evaluate(() => {
      window.svgEditor.setConfig({ gridSnapping: false })
    })
    const shape = page.locator('#svgcontent polygon')
    // How far the shape reaches from where the drag began, in screen pixels
    const getReach = (start) => shape.evaluate((element, start) => {
      const matrix = element.getScreenCTM()
      return Math.max(...[...element.points].map((point) => {
        const { x, y } = point.matrixTransform(matrix)
        return Math.hypot(x - start.x, y - start.y)
      }))
    }, start)
    let expected
    for (const zoom of [1, 2, 0.5]) {
      await page.evaluate((zoom) => {
        window.svgEditor.svgCanvas.clear()
        window.svgEditor.zoomChanged(window, { width: 0, height: 0, x: 320, y: 240, zoom })
      }, zoom)
      await page.locator('#tools_polygon .handle').click()
      await page.locator(tool).click()
      const box = await page.locator('#workarea').boundingBox()
      const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      await page.mouse.move(start.x, start.y)
      await page.mouse.down()
      await page.mouse.move(start.x + 60, start.y)
      await expect(shape).toHaveAttribute('shape', type)
      await expect(shape).toHaveAttribute('points', /\d/)
      const reach = await getReach(start)
      await page.mouse.move(start.x + 120, start.y)
      const farther = await getReach(start)
      await page.mouse.up()

      // The size at 100% is what every other zoom has to match
      expected ??= reach
      expect(reach).toBeGreaterThan(20)
      expect(Math.abs(reach - expected)).toBeLessThan(2)
      expect(Math.abs(farther - 2 * expected)).toBeLessThan(3)
    }
  })
}
