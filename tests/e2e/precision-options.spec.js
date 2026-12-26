import { test, expect } from './fixtures.js'
import { openMainMenu, setSvgSource, visitAndApproveStorage } from './helpers.js'

test('preferences round geometry and transforms separately on save', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="320" height="180" xmlns="http://www.w3.org/2000/svg">
    <rect id="part" x="10.12345" width="21.375" height="50" transform="translate(5.123456 7.765432)" opacity="0.375" data-depth="0.123456"/>
  </svg>`)
  const source = (savePrecision = false) => page.evaluate(savePrecision => {
    const canvas = window.svgEditor.svgCanvas
    const svg = savePrecision ? canvas.svgCanvasToString(true) : canvas.getSvgString()
    const rect = new DOMParser().parseFromString(svg, 'image/svg+xml').querySelector('#part')
    return ['x', 'transform', 'opacity', 'data-depth'].map(key => rect.getAttribute(key))
  }, savePrecision)
  const prefs = page.locator('#se-edit-prefs')
  const show = async () => {
    await openMainMenu(page)
    await page.locator('#tool_editor_prefs').click()
  }
  const initial = await source()
  await show()
  const coordinate = prefs.locator('#geometry_precision')
  const transform = prefs.locator('#transform_precision')
  await coordinate.fill('3')
  await transform.fill('4')
  await prefs.locator('#tool_prefs_save').click()
  expect(await source()).toEqual(initial)
  expect(await source(true)).toEqual(['10.123', 'translate(5.1235 7.7654)', '0.375', '0.123456'])
  await expect(coordinate).toBeHidden()
  await page.locator('#tool_editor_prefs').evaluate(item => item.click())
  await expect(coordinate).toHaveValue('3')
  await transform.fill('16')
  await prefs.locator('#tool_prefs_save').click()
  await expect(transform).toBeVisible()
  await coordinate.fill('')
  await transform.fill('')
  await prefs.locator('#tool_prefs_save').click()
  expect(await source()).toEqual(initial)
})

test('integer output handles negative values and exponents without touching the drawing', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect id="token" x="2.87" width="14" height="12"/></svg>')
  const result = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const part = canvas.getElement('token')
    part.setAttribute('transform', 'translate(1.8e1-2.9) scale(1.99)')
    canvas.setSvgOption('geometry_precision', 0)
    canvas.setSvgOption('transform_precision', 0)
    const saved = new DOMParser().parseFromString(canvas.svgCanvasToString(true), 'image/svg+xml').querySelector('#token')
    return [saved.getAttribute('x'), saved.getAttribute('transform'), part.getAttribute('x'), part.getAttribute('transform')]
  })
  expect(result).toEqual(['3', 'translate(18 -3) scale(2)', '2.87', 'translate(1.8e1-2.9) scale(1.99)'])
})

for (const button of ['#tool_save', '#tool_save_as']) {
  test(`precision applies to ${button} and reopens without losing fractional paint`, async ({ page }) => {
    await page.addInitScript(() => {
      for (let owner = window; owner; owner = Object.getPrototypeOf(owner)) {
        delete owner.showOpenFilePicker
        delete owner.showSaveFilePicker
        delete owner.showDirectoryPicker
      }
      // Observe the save fallback without invoking the host download manager.
      const createObjectURL = URL.createObjectURL
      const blobsByUrl = new Map()
      URL.createObjectURL = function (blob) {
        const url = createObjectURL.call(this, blob)
        if (blob.type === 'image/svg+xml') blobsByUrl.set(url, blob)
        return url
      }
      const click = HTMLAnchorElement.prototype.click
      HTMLAnchorElement.prototype.click = function () {
        const blob = blobsByUrl.get(this.href)
        if (blob && this.hasAttribute('download')) {
          window.precisionSavedSvg = blob.text()
          return
        }
        return click.call(this)
      }
    })
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="100">
      <defs><linearGradient id="paint"><stop offset="0.499" stop-color="red"/><stop offset="0.501" stop-color="blue"/></linearGradient></defs>
      <rect id="part" x="10.12345" width="50" height="20" fill="url(#paint)" opacity="0.004"/>
    </svg>`)
    await page.evaluate(() => {
      window.svgEditor.svgCanvas.getElement('part').setAttribute('transform', 'translate(1.12345 2.54321)')
    })
    await openMainMenu(page)
    await page.locator('#tool_editor_prefs').click()
    const prefs = page.locator('#se-edit-prefs')
    await prefs.locator('#geometry_precision').fill('3')
    await prefs.locator('#transform_precision').fill('4')
    await prefs.locator('#tool_prefs_save').click()
    await expect(prefs).toHaveAttribute('dialog', 'close')
    // Trigger the selected save action without racing the menu's close animation.
    await page.locator(button).evaluate(item => item.click())
    await page.waitForFunction(() => window.precisionSavedSvg !== undefined)
    const saved = await page.evaluate(() => window.precisionSavedSvg)
    const output = await page.evaluate(svg => {
      const document = new DOMParser().parseFromString(svg, 'image/svg+xml')
      const part = document.getElementById('part')
      return ['x', 'transform', 'opacity'].map(key => part.getAttribute(key))
    }, saved)
    expect(output).toEqual(['10.123', 'translate(1.1235 2.5432)', '0.004'])
    await page.reload()
    await setSvgSource(page, saved)
    await expect(page.locator('#part')).toHaveAttribute('opacity', '0.004')
    await expect(page.locator('#part')).toHaveAttribute('x', '10.123')
    const stops = page.locator('#svgcontent linearGradient stop')
    await expect(stops.nth(0)).toHaveAttribute('offset', '0.499')
    await expect(stops.nth(1)).toHaveAttribute('offset', '0.501')
  })
}
