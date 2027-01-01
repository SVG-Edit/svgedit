import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const wrap = content => `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
  <g class="layer"><title>Layer 1</title>${content}</g>
</svg>`
const save = page => page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
const render = (page, svg) => page.evaluate(async svg => {
  const image = new Image()
  image.src = 'data:image/svg+xml,' + encodeURIComponent(svg)
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = 300
  canvas.height = 200
  const context = canvas.getContext('2d')
  context.drawImage(image, 0, 0)
  return [...context.getImageData(0, 0, 300, 200).data]
}, svg)
const countChanged = (before, after) => {
  let changed = 0
  for (let i = 3; i < before.length; i += 4) {
    if (Math.abs(before[i] - after[i]) > 64) changed++
  }
  return changed
}

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
})

for (const transform of [
  'translate(60px, 20px)',
  'translate(60px)',
  'rotate(30deg)',
  'translate(80px, 20px) rotate(45deg) scale(1.5)',
  'rotate(0.1turn)',
  'rotate(-0.2rad) translateY(40px)',
  'translateX(1in)',
  'scaleX(2)',
  'skew(10deg, 5deg)',
  'rotateZ(30deg)',
  'translate3d(60px, 20px, 0)',
  'matrix(1, 0.2, 0, 1, 30, 10)'
]) {
  test(`opening and saving keeps the CSS transform ${transform}`, async ({ page }) => {
    const source = wrap(`<rect x="40" y="30" width="60" height="40" fill="red" style="transform: ${transform}"/>`)
    await setSvgSource(page, source)
    const saved = await save(page)
    // A few pixels at the edges can differ
    expect(countChanged(await render(page, source), await render(page, saved))).toBeLessThan(10)
    await setSvgSource(page, saved)
    expect(countChanged(await render(page, source), await render(page, await save(page)))).toBeLessThan(10)
  })
}

test('a small CSS scale of a large shape is not rounded to zero', async ({ page }) => {
  const source = wrap('<rect id="tiny-scale" y="20" width="100000000" height="50" style="transform: scaleX(0.0000004)"/>')
  await setSvgSource(page, source)
  // Check the saved geometry directly: engines can rasterize this oversized rectangle differently.
  const scaledWidth = await page.evaluate(svg => {
    const rect = new DOMParser().parseFromString(svg, 'image/svg+xml').getElementById('tiny-scale')
    return rect.transform.baseVal.consolidate().matrix.a * Number(rect.getAttribute('width'))
  }, await save(page))
  expect(scaledWidth).toBeCloseTo(40, 4)
})

test('a CSS transform replaces the attribute and can be edited', async ({ page }) => {
  await setSvgSource(page, wrap(`<g id="group" transform="rotate(10)" style="transform: rotate(30deg)"><path d="M40 30h60v40"/></g>
    <g id="none" transform="rotate(10)" style="transform: none"><path d="M40 30h60v40"/></g>
    <g id="initial" transform="rotate(10)" style="transform: initial"><path d="M40 30h60v40"/></g>
    <g id="percentage" transform="rotate(10)" style="transform: translate(10%)"><path d="M40 30h60v40"/></g>`))
  await expect(page.locator('#group')).toHaveAttribute('transform', 'rotate(30)')
  await expect(page.locator('#none')).not.toHaveAttribute('transform')
  await expect(page.locator('#initial')).not.toHaveAttribute('transform')
  // The attribute cannot say this, so it stays as it was
  await expect(page.locator('#percentage')).toHaveAttribute('transform', 'rotate(10)')
  const angle = await page.evaluate(() => window.svgEditor.svgCanvas.getRotationAngle(document.getElementById('group')))
  expect(angle).toBe(30)
})

for (const transform of ['scaleX(-1)', 'rotate(180deg)', 'scale(-1, 1)', 'matrix(-1, 0, 0, -1, 0, 0) !important']) {
  test(`a drawing whose root has the CSS transform ${transform} stays on the page`, async ({ page }) => {
    const content = '<rect x="40" y="30" width="60" height="40" fill="red"/>'
    await setSvgSource(page, wrap(content).replace('<svg ', `<svg style="transform: ${transform}" `))
    await expect(page.locator('#svgcontent')).not.toHaveAttribute('transform')
    expect(countChanged(await render(page, wrap(content)), await render(page, await save(page)))).toBe(0)
  })
}

test('a style rule that transforms the root by its ID keeps the drawing on the page', async ({ page }) => {
  const bar = '<rect id="bar" x="40" y="30" width="60" height="40"/>'
  await setSvgSource(page, wrap(bar))
  const position = await page.locator('#bar').boundingBox()
  for (const rule of ['transform: rotate(-90deg) !important', 'rotate: 90deg', 'scale: 2', 'translate: 40px']) {
    await setSvgSource(page, wrap(`<style>#ring { ${rule} }</style>${bar}`).replace('<svg ', '<svg id="ring" '))
    expect(await page.locator('#bar').boundingBox()).toEqual(position)
  }
})

test('a CSS transform that leaves the plane is not flattened', async ({ page }) => {
  await setSvgSource(page, wrap(`<g id="tilted" transform="rotate(10)" style="transform: rotateX(30deg)"><path d="M40 30h60v40"/></g>
    <g id="raised" transform="rotate(10)" style="transform: translateZ(10px)"><path d="M40 30h60v40"/></g>`))
  await expect(page.locator('#tilted')).toHaveAttribute('transform', 'rotate(10)')
  await expect(page.locator('#raised')).toHaveAttribute('transform', 'rotate(10)')
})

test('a CSS transform with units keeps its transform-origin', async ({ page }) => {
  const source = wrap('<rect x="100" y="60" width="60" height="40" fill="red" style="transform: rotate(30deg); transform-origin: 130px 80px"/>')
  await setSvgSource(page, source)
  expect(countChanged(await render(page, source), await render(page, await save(page)))).toBeLessThan(10)
})
