import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('leaving a group keeps opacity set through the drawing API', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">
    <style>.art { opacity: 25% !important }</style>
    <g class="layer art" id="back" style="opacity:0.6"><title>Back</title><rect width="20" height="20"/></g>
    <g class="layer"><title>Front</title><g id="edit"><circle r="10"/></g></g>
  </svg>`)
  const opacity = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setContext(document.getElementById('edit'))
    canvas.getCurrentDrawing().setLayerOpacity('Back', 0.7)
    canvas.leaveContext()
    return getComputedStyle(document.getElementById('back')).opacity
  })
  expect(opacity).toBe('0.7')
})
