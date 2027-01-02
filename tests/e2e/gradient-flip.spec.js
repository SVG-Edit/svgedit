import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('flipping a shape also flips a gradient without coordinates', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <defs>
      <linearGradient id="gradient">
        <stop offset="0" stop-color="#ff0000" />
        <stop offset="1" stop-color="#0000ff" />
      </linearGradient>
    </defs>
    <g class="layer">
      <title>Layer 1</title>
      <rect id="shape" x="100" y="100" width="50" height="50" fill="url(#gradient)" />
    </g>
  </svg>`)
  await page.locator('#shape').click()
  await page.locator('#tool_flip_h').click()

  const flipped = page.locator('#svgcontent linearGradient:not(#gradient)')
  await expect(page.locator('#shape')).toHaveAttribute('fill', `url(#${await flipped.getAttribute('id')})`)
  await expect(flipped).toHaveAttribute('x1', '100%')
  await expect(flipped).toHaveAttribute('x2', '0%')
})

test('flipping a gradient keeps its fallback color through undo and redo', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">
    <defs><linearGradient id="ink"><stop stop-color="blue"/><stop offset="1" stop-color="green"/></linearGradient></defs>
    <rect id="shape" x="30" y="20" width="80" height="50" fill="url(#ink) red"/>
  </svg>`)
  const shape = page.locator('#shape')
  await shape.click()
  await page.locator('#tool_flip_h').click()
  const mirrored = await page.locator('#svgcontent linearGradient:not(#ink)').getAttribute('id')
  await expect(shape).toHaveAttribute('fill', `url(#${mirrored}) red`)
  await page.locator('#tool_undo').click()
  await expect(shape).toHaveAttribute('fill', 'url(#ink) red')
  await page.locator('#tool_redo').click()
  await expect(shape).toHaveAttribute('fill', `url(#${mirrored}) red`)
})

test('undoing a flip brings back the gradients of a shape', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <defs>
      <linearGradient id="across"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient>
      <radialGradient id="round" cx="0.2" cy="0.3"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/></radialGradient>
    </defs>
    <g class="layer">
      <title>Layer 1</title>
      <rect id="shape" x="100" y="100" width="90" height="50" fill="url(#across)" stroke="url(#round)" stroke-width="10"/>
    </g>
  </svg>`)
  const shape = page.locator('#shape')
  const gradients = page.locator('#svgcontent').locator('linearGradient, radialGradient')
  await shape.click()
  await page.locator('#tool_flip_h').click()
  await expect(gradients).toHaveCount(4)
  const fill = await shape.getAttribute('fill')
  const stroke = await shape.getAttribute('stroke')

  await page.locator('#tool_undo').click()
  await expect(shape).toHaveAttribute('fill', 'url(#across)')
  await expect(shape).toHaveAttribute('stroke', 'url(#round)')
  await expect(gradients).toHaveCount(2)

  await page.locator('#tool_redo').click()
  await expect(shape).toHaveAttribute('fill', fill)
  await expect(shape).toHaveAttribute('stroke', stroke)
  await expect(gradients).toHaveCount(4)
})

test('flipping a shared gradient keeps stop IDs unique through undo and redo', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <defs><linearGradient id="ink"><stop id="startColor" stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient></defs>
    <rect id="shape" x="20" y="20" width="60" height="60" fill="url(#ink)"/>
    <rect x="120" y="20" width="60" height="60" fill="url(#ink)"/>
  </svg>`)
  // Imported animations are sanitized. Extensions can add them on the live canvas.
  await page.locator('#svgcontent #ink').evaluate(gradient => {
    const animation = document.createElementNS(gradient.namespaceURI, 'animate')
    animation.id = 'pulse'
    animation.setAttribute('attributeName', 'y2')
    animation.setAttribute('values', '0;1;0')
    animation.setAttribute('dur', '2s')
    gradient.append(animation)
  })
  await page.locator('#shape').click()
  for (const action of ['flip_h', 'undo', 'redo']) {
    await page.locator('#tool_' + action).click()
    expect(await page.locator('#svgcontent [id="startColor"]').count()).toBe(1)
    await expect(page.locator('#svgcontent #pulse')).toHaveCount(1)
    await expect(page.locator('#svgcontent linearGradient:not(#ink) animate[attributeName="y2"]')).toHaveCount(action === 'undo' ? 0 : 1)
  }
  await expect(page.locator('#svgcontent linearGradient:not(#ink)')).toHaveAttribute('href', '#ink')
})
