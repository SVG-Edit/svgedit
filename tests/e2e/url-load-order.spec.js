import { test, expect } from './fixtures.js'
import { visitAndApproveStorage } from './helpers.js'

const drawing = id => `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="90"><rect id="${id}" width="20" height="30"/></svg>`

for (const method of ['loadFromURL', 'loadFromString', 'clear']) {
  test(`a slow SVG URL cannot replace a drawing after ${method}`, async ({ page }) => {
    await visitAndApproveStorage(page)
    let capture
    const pending = new Promise(resolve => { capture = resolve })
    await page.route('**/slow.svg', capture)
    await page.route('**/new.svg', route => route.fulfill({ contentType: 'image/svg+xml', body: drawing('fresh') }))
    await page.evaluate(() => {
      window.firstLoad = window.svgEditor.loadFromURL('/slow.svg')
    })
    const route = await pending
    await page.evaluate(async ({ method, source }) => {
      const editor = window.svgEditor
      if (method === 'clear') editor.svgCanvas.clear()
      else await editor[method](method === 'loadFromURL' ? '/new.svg' : source)
    }, { method, source: drawing('fresh') })
    const snapshot = () => page.evaluate(() => {
      const canvas = window.svgEditor.svgCanvas
      return { svg: canvas.getSvgString(), undo: canvas.undoMgr.getUndoStackSize() }
    })
    const before = await snapshot()
    if (method !== 'clear') expect(before.svg).toContain('fresh')
    await route.fulfill({ contentType: 'image/svg+xml', body: drawing('stale') })
    await page.evaluate(() => window.firstLoad)
    expect(await snapshot()).toEqual(before)
  })
}
