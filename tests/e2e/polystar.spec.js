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
