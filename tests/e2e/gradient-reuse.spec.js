import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const applyGradient = (page, attributes) => page.evaluate((attributes) => {
  const { svgCanvas } = window.svgEditor
  const linearGradient = document.getElementById('existing').cloneNode(true)
  linearGradient.id = 'picked'
  for (const name of ['gradientTransform', 'gradientUnits', 'spreadMethod']) {
    linearGradient.removeAttribute(name)
  }
  for (const [name, value] of Object.entries(attributes)) linearGradient.setAttribute(name, value)
  svgCanvas.addToSelection([document.getElementById('shape')], true)
  svgCanvas.setPaint('fill', { type: 'linearGradient', linearGradient, alpha: 100 })
}, attributes)

const load = async (page, attribute) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <defs>
      <linearGradient id="existing" x1="0" y1="0" x2="1" y2="0" ${attribute}>
        <stop offset="0" stop-color="#ff0000" />
        <stop offset="1" stop-color="#0000ff" />
      </linearGradient>
    </defs>
    <g class="layer">
      <title>Layer 1</title>
      <rect x="10" y="10" width="50" height="50" fill="url(#existing)" />
      <rect id="shape" x="100" y="100" width="50" height="50" fill="#00ff00" />
    </g>
  </svg>`)
}

for (const attribute of ['gradientTransform="rotate(90)"', 'spreadMethod="reflect"']) {
  test(`does not reuse a gradient that has ${attribute}`, async ({ page }) => {
    await load(page, attribute)
    await applyGradient(page, {})

    await expect(page.locator('#shape')).toHaveAttribute('fill', /^url\(#/)
    await expect(page.locator('#shape')).not.toHaveAttribute('fill', 'url(#existing)')
    await expect(page.locator('#svgcontent linearGradient')).toHaveCount(2)
  })
}

test('distinguishes an omitted radial center from zero and reuses identical percentages', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <defs>
      <radialGradient id="existing">
        <stop offset="0" stop-color="#ff0000" />
        <stop offset="1" stop-color="#0000ff" />
      </radialGradient>
    </defs>
    <g class="layer">
      <title>Layer 1</title>
      <rect x="100" width="50" height="50" fill="url(#existing)" />
      <rect id="shape" width="50" height="50" fill="#00ff00" />
    </g>
  </svg>`)

  const apply = cx => page.evaluate(cx => {
    const { svgCanvas } = window.svgEditor
    const radialGradient = document.getElementById('existing').cloneNode(true)
    radialGradient.id = 'picked'
    radialGradient.setAttribute('cx', cx)
    svgCanvas.addToSelection([document.getElementById('shape')], true)
    svgCanvas.setPaint('fill', { type: 'radialGradient', radialGradient, alpha: 100 })
  }, cx)

  await apply('0')
  await expect(page.locator('#svgcontent radialGradient[cx="0"]')).toHaveCount(1)
  await apply('30%')
  await apply('30%')
  await expect(page.locator('#svgcontent radialGradient[cx="30%"]')).toHaveCount(1)
})

test('still reuses a gradient that paints the same', async ({ page }) => {
  await load(page, 'gradientUnits="objectBoundingBox"')
  await applyGradient(page, { spreadMethod: 'pad' })

  await expect(page.locator('#shape')).toHaveAttribute('fill', 'url(#existing)')
  await expect(page.locator('#svgcontent linearGradient')).toHaveCount(1)
})
