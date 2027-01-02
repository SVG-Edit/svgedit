import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

// Looking at the source prepares the drawing as saving does: it drops gradients,
// filters and symbols that nothing uses at that moment.
const viewSource = async page => {
  await page.locator('#tool_source').click()
  const source = page.locator('#svg_source_textarea')
  await expect(source).toBeVisible()
  const text = await source.inputValue()
  await page.locator('#tool_source_cancel').click()
  return text
}

test('undo brings back a deleted shape with its gradient and blur after a save', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <defs>
      <linearGradient id="grad"><stop offset="0" stop-color="#ff0000"/><stop offset="1" stop-color="#0000ff"/></linearGradient>
      <filter id="blur"><feGaussianBlur stdDeviation="2"/></filter>
    </defs>
    <rect id="shape" x="100" y="100" width="200" height="150" fill="url(#grad)" filter="url(#blur)"/>
  </svg>`)

  await page.locator('#shape').click()
  await page.keyboard.press('Delete')
  await expect(page.locator('#shape')).toHaveCount(0)
  expect(await viewSource(page)).not.toContain('linearGradient')

  await page.locator('#tool_undo').click()
  await expect(page.locator('#shape')).toHaveCount(1)
  await expect(page.locator('#svgcontent #grad')).toHaveCount(1)
  await expect(page.locator('#svgcontent #blur')).toHaveCount(1)
  const source = await viewSource(page)
  expect(source).toContain('linearGradient id="grad"')
  expect(source).toContain('filter id="blur"')
  expect(errors).toEqual([])
})

test('undo after saving restores an escaped paint without changing the other gradient', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">
    <defs>
      <linearGradient id="paint_a"><stop stop-color="red"/></linearGradient>
      <linearGradient id="paint%5Fa"><stop stop-color="blue"/></linearGradient>
    </defs>
    <rect id="shape" x="10" y="10" width="40" height="40" fill="url(#paint%5Fa) lime"/>
    <rect x="80" y="10" width="40" height="40" fill="url(#paint%255Fa) lime"/>
  </svg>`)
  await page.locator('#shape').click()
  await page.keyboard.press('Delete')
  const deleted = await viewSource(page)
  expect(deleted).not.toContain('id="paint_a"')
  expect(deleted).toContain('id="paint%5Fa"')

  await page.locator('#tool_undo').click()
  const saved = await viewSource(page)
  const pixels = await page.evaluate(async svg => {
    const image = new Image()
    image.src = 'data:image/svg+xml,' + encodeURIComponent(svg)
    await image.decode()
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.drawImage(image, 0, 0)
    return [30, 100].map(x => [...ctx.getImageData(x, 30, 1, 1).data])
  }, saved)
  expect(pixels).toEqual([[255, 0, 0, 255], [0, 0, 255, 255]])
})

test('undo after saving restores a use of a nested shape and its accessible name', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160">
    <defs>
      <svg id="icons" width="80" height="60"><rect id="tile" width="35" height="32" fill="teal"/></svg>
      <svg id="labels" width="80" height="60"><title id="caption">Station</title></svg>
    </defs>
    <use id="copy" href="#tile" x="30" y="40" role="img" aria-labelledby="caption"/>
  </svg>`)
  const copy = page.locator('#svgcontent #copy')
  await copy.click()
  await page.keyboard.press('Delete')
  await expect(copy).toHaveCount(0)
  const deleted = await viewSource(page)
  expect(deleted).not.toContain('id="tile"')
  expect(deleted).not.toContain('id="caption"')

  await page.locator('#tool_undo').click()
  const check = async () => {
    expect(await copy.evaluate(el => el.getBBox().width)).toBe(35)
    await expect(copy).toHaveAccessibleName('Station')
  }
  await check()
  await setSvgSource(page, await viewSource(page))
  await check()
})
