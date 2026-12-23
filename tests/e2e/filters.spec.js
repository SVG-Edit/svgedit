import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

/** Wraps filter primitives in a drawing with one filtered blue square. */
const drawing = primitives => `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">
  <defs><filter id="effect" x="0" y="0" width="100" height="100" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">${primitives}</filter></defs>
  <g class="layer"><title>Layer 1</title>
    <rect id="shape" x="20" y="20" width="50" height="50" fill="#0000ff" filter="url(#effect)"/>
  </g>
</svg>`

/** Draws an SVG string to a canvas and returns the RGBA values at one point. */
const colorAt = (page, svg, point) => page.evaluate(async ({ svg, point }) => {
  const image = new Image()
  image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`
  await image.decode()
  const context = Object.assign(document.createElement('canvas'), { width: 100, height: 100 }).getContext('2d')
  context.drawImage(image, 0, 0)
  return [...context.getImageData(...point, 1, 1).data]
}, { svg, point })

const effects = [
  {
    name: 'an inner shadow',
    point: [22, 22],
    color: [255, 0, 0, 255],
    primitives: `<feOffset in="SourceAlpha" dx="10" dy="10" result="moved"/>
      <feComposite in="SourceAlpha" in2="moved" operator="arithmetic" k2="1" k3="-1" result="edge"/>
      <feFlood flood-color="#ff0000" result="red"/>
      <feComposite in="red" in2="edge" operator="in" result="shadow"/>
      <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="shadow"/></feMerge>`
  },
  {
    name: 'a drop shadow',
    point: [75, 75],
    color: [255, 0, 0, 255],
    primitives: '<feDropShadow dx="10" dy="10" stdDeviation="0" flood-color="#ff0000"/>'
  },
  {
    name: 'a blend mode',
    point: [40, 40],
    color: [0, 0, 0, 255],
    primitives: `<feFlood flood-color="#ff0000" result="red"/>
      <feBlend in="SourceGraphic" in2="red" mode="multiply"/>`
  },
  {
    name: 'a filter limited to part of the shape',
    point: [60, 60],
    color: [0, 0, 255, 255],
    primitives: `<feFlood x="20" y="20" width="20" height="20" flood-color="#ff0000" result="red"/>
      <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="red"/></feMerge>`
  }
]

for (const { name, point, color, primitives } of effects) {
  test(`${name} looks the same after opening and saving`, async ({ page }) => {
    const original = drawing(primitives)
    await visitAndApproveStorage(page)
    expect(await colorAt(page, original, point)).toEqual(color)

    await setSvgSource(page, original)
    await expect(page.locator('#svgcontent #shape')).toHaveCount(1)

    const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    expect(await colorAt(page, saved, point)).toEqual(color)
  })
}
