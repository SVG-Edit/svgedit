import { test, expect } from './fixtures.js'

test.beforeEach(async ({ page }) => {
  await page.goto('/index.html?extensions=ext-overview_window&storagePrompt=false')
  await page.waitForFunction(() => window.svgEditor?.isReady && window.svgEditor.extensionsAdded)
  await page.evaluate(() => {
    const editor = window.svgEditor
    editor.layersPanel.toggleSidePanel(true)
    editor.svgCanvas.setResolution(1000, 800)
    editor.updateCanvas()
    editor.workarea.scrollTo(0, 0)
  })
  await page.locator('#overviewMiniView').scrollIntoViewIfNeeded()
})

const measure = page => page.evaluate(() => {
  const { workarea } = window.svgEditor
  const mini = document.getElementById('overviewMiniView').getBoundingClientRect()
  const box = document.getElementById('overview_window_view_box').getBoundingClientRect()
  return {
    left: box.left - mini.left,
    top: box.top - mini.top,
    right: mini.right - box.right,
    bottom: mini.bottom - box.bottom,
    x: workarea.scrollLeft,
    y: workarea.scrollTop,
    maxX: workarea.scrollWidth - workarea.clientWidth,
    maxY: workarea.scrollHeight - workarea.clientHeight
  }
})

test('the overview shows the entire canvas and tracks both scroll limits', async ({ page }) => {
  const bounds = await page.locator('#overviewMiniView').evaluate(el => {
    const root = document.getElementById('svgroot')
    const { x, y, width, height } = el.viewBox.baseVal
    return { actual: [x, y, width, height], expected: [0, 0, root.width.baseVal.value, root.height.baseVal.value] }
  })
  expect(bounds.actual).toEqual(bounds.expected)
  await expect.poll(async () => Math.abs((await measure(page)).left)).toBeLessThan(1)
  expect(Math.abs((await measure(page)).top)).toBeLessThan(1)
  await page.evaluate(() => window.svgEditor.workarea.scrollTo(1e6, 1e6))
  await expect.poll(async () => Math.abs((await measure(page)).right)).toBeLessThan(1)
  expect(Math.abs((await measure(page)).bottom)).toBeLessThan(1)
})

test('clicking the left edge centers vertically and dragging to the corner pans to the end', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const mini = await page.locator('#overviewMiniView').boundingBox()
  await page.mouse.click(mini.x, mini.y + mini.height / 2)
  expect(errors).toEqual([])
  const { x, y, maxY } = await measure(page)
  expect(x).toBe(0)
  expect(Math.abs(y - maxY / 2)).toBeLessThan(35)

  const box = await page.locator('#overview_window_view_box').boundingBox()
  await page.mouse.move(box.x + 3, box.y + 3)
  await page.mouse.down()
  await page.mouse.move(mini.x + mini.width - 1, mini.y + mini.height - 1, { steps: 4 })
  await page.mouse.up()
  const end = await measure(page)
  expect([end.x, end.y]).toEqual([end.maxX, end.maxY])
  await expect.poll(async () => Math.abs((await measure(page)).right)).toBeLessThan(1)
  expect(Math.abs((await measure(page)).bottom)).toBeLessThan(1)
})
