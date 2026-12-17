import { expect, test } from './fixtures.js'
import { visitAndApproveStorage } from './helpers.js'

test('imports different SVG sources and reuses an identical source', async ({ page }) => {
  await visitAndApproveStorage(page)
  const imports = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    return ['#0a0000', '#1B0000', '#0a0000'].map(fill => {
      // The first two sources have the same legacy 32-bit hash.
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="40" height="40" fill="${fill}"/></svg>`
      const imported = canvas.importSvgString(svg, false, false, true)
      const reference = canvas.getHref(imported)
      const rect = document.querySelector(reference).querySelector('rect')
      return { reference, fill: rect.getAttribute('fill').toLowerCase() }
    })
  })

  expect(imports.map(item => item.fill)).toEqual(['#0a0000', '#1b0000', '#0a0000'])
  expect(imports[1].reference).not.toBe(imports[0].reference)
  expect(imports[2].reference).toBe(imports[0].reference)
})

test('drops cached imports whose symbols were undone', async ({ page }) => {
  await visitAndApproveStorage(page)
  const cached = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const source = fill => `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="40" height="40" fill="${fill}"/></svg>`
    canvas.importSvgString(source('#aa0000'), false, false, true)
    canvas.undoMgr.undo()
    canvas.importSvgString(source('#00aa00'), false, false, true)
    return {
      undone: Boolean(canvas.getImportIds(source('#aa0000'))),
      current: Boolean(canvas.getImportIds(source('#00aa00')))
    }
  })

  expect(cached).toEqual({ undone: false, current: true })
})
