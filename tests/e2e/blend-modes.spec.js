import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const wrap = content => `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120">${content}</svg>`
const layer = content => `<g class="layer"><title>Layer 1</title>${content}</g>`
const save = page => page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
// The color where the two shapes overlap
const overlap = (page, svg) => page.evaluate(async svg => {
  const image = new Image()
  image.src = 'data:image/svg+xml,' + encodeURIComponent(svg)
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = 200
  canvas.height = 120
  const context = canvas.getContext('2d')
  context.drawImage(image, 0, 0)
  return [...context.getImageData(75, 50, 1, 1).data]
}, svg)

const back = '<rect width="100" height="100" fill="yellow"/>'
const front = '<rect id="shape" x="50" width="100" height="100" fill="cyan"/>'
const blended = front.replace('/>', ' style="mix-blend-mode: multiply"/>')

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
})

for (const [name, content, color] of [
  ['a shape', layer(back + blended), [0, 255, 0, 255]],
  ['a group', layer(`${back}<g style="mix-blend-mode: multiply">${front}</g>`), [0, 255, 0, 255]],
  ['a layer', `${layer(back)}<g class="layer" style="mix-blend-mode: multiply"><title>Layer 2</title>${front}</g>`, [0, 255, 0, 255]],
  ['a drawing without layers', back + blended, [0, 255, 0, 255]],
  ['an isolated group', layer(`${back}<g style="isolation: isolate">${blended}</g>`), [0, 255, 255, 255]]
]) {
  test(`opening and saving keeps the blending of ${name}`, async ({ page }) => {
    const source = wrap(content)
    expect(await overlap(page, source)).toEqual(color)
    await setSvgSource(page, source)
    const saved = await save(page)
    expect(await overlap(page, saved)).toEqual(color)

    await setSvgSource(page, saved)
    const reopened = await save(page)
    expect(await overlap(page, reopened)).toEqual(color)
    // Firefox can reorder attributes and move indentation between elements.
    const sameDrawing = await page.evaluate(([first, second]) => {
      const parser = new DOMParser()
      const parse = svg => parser.parseFromString(svg.replace(/>\s+</g, '><'), 'image/svg+xml').documentElement
      return parse(first).isEqualNode(parse(second))
    }, [saved, reopened])
    expect(sameDrawing).toBe(true)
  })
}

test('a shape keeps its blend mode when it is edited, cloned or converted to a path', async ({ page }) => {
  await setSvgSource(page, wrap(layer(back + blended)))
  const modes = await page.evaluate(() => {
    const { svgCanvas } = window.svgEditor
    const getMode = () => getComputedStyle(svgCanvas.getSelectedElements()[0]).mixBlendMode
    svgCanvas.selectOnly([document.getElementById('shape')], true)
    svgCanvas.setColor('fill', '#ff00ff')
    svgCanvas.changeSelectedAttribute('width', 80)
    const edited = getMode()
    svgCanvas.cloneSelectedElements(5, 5)
    const clone = svgCanvas.getSelectedElements()[0]
    const cloned = getMode()
    svgCanvas.convertToPath()
    const path = svgCanvas.getSelectedElements()[0]
    return [edited, clone.id !== 'shape', cloned, path.tagName, getMode()]
  })
  expect(modes).toEqual(['multiply', true, 'multiply', 'path', 'multiply'])
})

for (const operation of ['duplicating', 'pasting', 'converting to a path']) {
  test(`saving after ${operation} keeps blending without the editor's pointer events`, async ({ page }) => {
    await setSvgSource(page, wrap(layer(blended)))
    await page.evaluate(async operation => {
      const { svgCanvas } = window.svgEditor
      svgCanvas.selectOnly([document.getElementById('shape')], true)
      if (operation === 'duplicating') {
        svgCanvas.cloneSelectedElements(5, 5)
      } else if (operation === 'pasting') {
        svgCanvas.copySelectedElements()
        await svgCanvas.pasteElements('in_place')
      } else {
        svgCanvas.convertToPath()
      }
    }, operation)

    const saved = await save(page)
    expect(saved).not.toContain('pointer-events')
    await setSvgSource(page, saved)
    const converted = operation === 'converting to a path'
    const shapes = page.locator(converted ? '#svgcontent path' : '#svgcontent rect')
    await expect(shapes).toHaveCount(converted ? 1 : 2)
    for (const shape of await shapes.all()) await expect(shape).toHaveCSS('mix-blend-mode', 'multiply')
  })
}

test('a shape keeps its blend mode when it is clicked and moved', async ({ page }) => {
  await setSvgSource(page, wrap(layer(back + blended)))
  const source = await save(page)
  const shape = page.locator('#shape')
  await shape.click()
  await expect(page.locator('#selectorGrip_resize_se')).toBeVisible()
  expect(await save(page)).toBe(source)

  const { x, y } = await shape.boundingBox()
  await page.mouse.move(x + 30, y + 30)
  await page.mouse.down()
  await page.mouse.move(x + 50, y + 40, { steps: 4 })
  await page.mouse.up()
  expect(await save(page)).not.toBe(source)
  await expect(shape).toHaveCSS('mix-blend-mode', 'multiply')
})

test('shapes keep their blend mode when another group is edited', async ({ page }) => {
  await setSvgSource(page, wrap(layer(`${back}${blended}<g id="group"><circle cx="20" cy="90" r="10"/></g>`)))
  const source = await save(page)
  await page.evaluate(() => window.svgEditor.svgCanvas.setContext(document.getElementById('group')))
  const shape = page.locator('#shape')
  await expect(shape).toHaveCSS('pointer-events', 'none')
  await expect(shape).toHaveCSS('mix-blend-mode', 'multiply')
  await page.evaluate(() => window.svgEditor.svgCanvas.leaveContext())
  expect(await save(page)).toBe(source)
})

test('opening a drawing still removes other inline styles', async ({ page }) => {
  await setSvgSource(page, wrap(layer(back + front.replace('/>', ' style="mix-blend-mode: nonsense; isolation: isolate; cursor: help; fill: red"/>'))))
  const shape = page.locator('#shape')
  await expect(shape).toHaveCSS('mix-blend-mode', 'normal')
  await expect(shape).toHaveAttribute('fill', 'red')
  // Without the styles that the editor uses itself
  expect(await save(page)).toMatch(/<rect [^>]*style="isolation: isolate;"/)
  expect(await save(page)).not.toContain('pointer-events')
})

test('embedded HTML keeps blending when the drawing is saved and reopened', async ({ page }) => {
  await setSvgSource(page, wrap(layer(`<foreignObject width="180" height="80">
    <div xmlns="http://www.w3.org/1999/xhtml" style="isolation: isolate">
      <p style="mix-blend-mode: multiply; position: fixed">Label</p>
    </div>
  </foreignObject>`)))
  const check = async () => {
    const container = page.locator('#svgcontent foreignObject div')
    await expect(container).toHaveCSS('isolation', 'isolate')
    await expect(container.locator('p')).toHaveCSS('mix-blend-mode', 'multiply')
    await expect(container.locator('p')).toHaveCSS('position', 'static')
  }
  await check()
  const saved = await save(page)
  await page.reload()
  await setSvgSource(page, saved)
  await check()
})
