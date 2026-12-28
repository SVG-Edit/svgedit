import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const appearance = page => page.locator('#low, #high, #third').evaluateAll(shapes => shapes.map(shape => {
  const matrix = shape.ownerSVGElement.getScreenCTM().inverse().multiply(shape.getScreenCTM())
  let opacity = 1
  for (let node = shape; node !== shape.ownerSVGElement; node = node.parentNode) {
    opacity *= Number(getComputedStyle(node).opacity)
  }
  return {
    id: shape.id,
    transform: ['a', 'b', 'c', 'd', 'e', 'f'].map(key => Math.round(matrix[key] * 1000)),
    fill: getComputedStyle(shape).fill,
    opacity
  }
}))

for (const [action, lower, upper] of [
  ['mergeLayer', '', 'transform="translate(120 40)" opacity="0.5"'],
  ['mergeLayer', 'transform="scale(2)" fill="blue"', ''],
  ['mergeAllLayers', 'opacity="0.3" transform="translate(25 5)"', 'transform="rotate(15)" fill="red"']
]) {
  test(`${action} keeps the appearance of layers with ${lower} and ${upper}`, async ({ page }) => {
    await visitAndApproveStorage(page)
    const third = action === 'mergeLayer' ? '' : '<g class="layer"><title>Top</title><circle id="third" cx="390" cy="50" r="15"/></g>'
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer" ${lower}><title>Bottom</title><rect id="low" x="15" y="30" width="25" height="20"/></g>
      <g class="layer" ${upper}><title>Middle</title><rect id="high" transform="translate(5 10)" x="160" y="50" width="50" height="30"/></g>
      ${third}
    </svg>`)
    const before = await appearance(page)
    const layers = page.locator('#svgcontent g.layer')
    const count = await layers.count()
    const layerCount = () => page.evaluate(() => window.svgEditor.svgCanvas.getCurrentDrawing().getNumLayers())
    await page.evaluate(action => window.svgEditor.svgCanvas[action](), action)
    await expect(layers).toHaveCount(1)
    expect(await layerCount()).toBe(1)
    expect(await appearance(page)).toEqual(before)
    await page.locator('#high').click({ trial: true, timeout: 5000 })
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
    await expect(layers).toHaveCount(count)
    expect(await layerCount()).toBe(count)
    expect(await appearance(page)).toEqual(before)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.redo())
    await expect(layers).toHaveCount(1)
    expect(await layerCount()).toBe(1)
    expect(await appearance(page)).toEqual(before)
    const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    await setSvgSource(page, saved)
    await expect(layers).toHaveCount(1)
    expect(await layerCount()).toBe(1)
    expect(await appearance(page)).toEqual(before)
  })
}

for (const lower of [false, true]) {
  test(`a copy of the ${lower ? 'lower' : 'upper'} layer still shows only its source after merging`, async ({ page }) => {
    await visitAndApproveStorage(page)
    const original = '<g class="layer" id="icon"><title>Icon</title><rect id="tile" width="40" height="40"/></g>'
    const other = `<g class="layer"><title>Copy</title>
      <use id="copy" href="#icon" x="160"/><rect id="other" x="230" width="40" height="40"/>
    </g>`
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
      ${lower ? original + other : other + original}
    </svg>`)
    const width = () => page.locator('#copy').evaluate(el => el.getBBox().width)
    expect(await width()).toBe(40)
    await page.evaluate(() => window.svgEditor.svgCanvas.mergeLayer())
    await expect(page.locator('#svgcontent g.layer')).toHaveCount(1)
    expect(await width()).toBe(40)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
    await expect(page.locator('#svgcontent g.layer')).toHaveCount(2)
    expect(await width()).toBe(40)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.redo())
    expect(await width()).toBe(40)
    await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
    expect(await width()).toBe(40)
  })
}

test('merging keeps ID selectors scoped to the original artwork', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <style>#land {fill:green} #sea rect {fill:blue}</style>
    <g class="layer" id="land"><title>Land</title><rect id="park" width="40" height="40"/></g>
    <g class="layer" id="sea"><title>Sea</title><rect id="lake" x="80" width="40" height="40"/></g>
  </svg>`)
  const colors = () => page.locator('#park, #lake').evaluateAll(nodes => nodes.map(node => getComputedStyle(node).fill))
  const before = await colors()
  expect(before).toEqual(['rgb(0, 128, 0)', 'rgb(0, 0, 255)'])
  await page.evaluate(() => window.svgEditor.svgCanvas.mergeAllLayers())
  expect(await colors()).toEqual(before)
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  expect(await colors()).toEqual(before)
})
