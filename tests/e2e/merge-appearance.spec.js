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

for (const lower of [false, true]) {
  test(`a link to the ${lower ? 'lower' : 'upper'} layer still targets only its artwork after a merge`, async ({ page }) => {
    await visitAndApproveStorage(page)
    const station = '<g class="layer" id="station"><title>Station</title><rect id="tile" width="40" height="40"/></g>'
    const link = `<g class="layer"><title>Map</title>
      <a id="jump" href="#st%61tion"><rect x="80" width="40" height="40"/></a>
    </g>`
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
      ${lower ? station + link : link + station}
    </svg>`)
    const destination = lower ? 'Station' : 'Map'
    await page.locator('div#sidepanel_handle').first().click()
    const check = async count => {
      await expect(page.locator('#svgcontent g.layer')).toHaveCount(count)
      // Redo must not turn the destination into a duplicate such as "Station (2)".
      if (count === 1) await expect(page.locator('#layerlist td.layername')).toHaveText([destination])
      const id = await page.locator('#jump').evaluate(el => decodeURIComponent(el.getAttribute('href').slice(1)))
      const target = page.locator('#svgcontent #' + id)
      expect(await target.locator('#tile').count()).toBe(1)
      expect(await target.locator('#jump').count()).toBe(0)
    }
    await check(2)
    await page.evaluate(() => window.svgEditor.svgCanvas.mergeLayer())
    await check(1)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
    await check(2)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.redo())
    await check(1)
    await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
    await check(1)
  })
}

test('Merge All keeps a layer title used in an accessible name', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer"><title>Map</title>
      <g id="marker" role="img" aria-labelledby="prefix stop"><title id="prefix">Bus</title><circle r="10"/></g>
    </g>
    <g class="layer"><title id="stop">Station</title><rect width="40" height="40"/></g>
    <g class="layer"><title>Road</title><path d="M0 50h200" stroke="black"/></g>
  </svg>`)
  const marker = page.locator('#marker')
  await expect(marker).toHaveAccessibleName('Bus Station')
  await page.evaluate(() => window.svgEditor.svgCanvas.mergeAllLayers())
  await expect(page.locator('#svgcontent g.layer')).toHaveCount(1)
  expect(await page.locator('#stop').count()).toBe(1)
  await expect(marker).toHaveAccessibleName('Bus Station')
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await expect(marker).toHaveAccessibleName('Bus Station')
})

for (const [href, id] of [[' #st%61tion ', 'station'], ['#caf%C3%A9%', 'café%']]) {
  test(`a link to "${href}" still works in the exported drawing`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
      <g class="layer"><title>Map</title>
        <a id="jump" href="${href}"><rect x="80" width="40" height="40"/></a>
      </g>
      <g class="layer" id="${id}"><title>Station</title><rect id="tile" width="40" height="40"/></g>
    </svg>`)
    const body = await page.evaluate(() => {
      const canvas = window.svgEditor.svgCanvas
      canvas.mergeLayer()
      return canvas.getSvgString()
    })
    await page.route('**/map.svg', route => route.fulfill({ contentType: 'image/svg+xml', body }))
    await page.goto('/map.svg')
    await page.locator('#jump rect').click()
    await expect(page.locator(':target #tile')).toHaveCount(1)
  })
}

for (const [fragment, decoded] of [['st%61tion', 'station'], ['caf%C3%A9', 'café']]) {
  test(`Merge All keeps both possible targets of #${fragment}`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="240">
      <g class="layer"><title>Map</title>
        <a id="jump" href="#${fragment}"><rect x="120" width="50" height="40"/></a>
        <use id="instance" href="#${fragment}" y="100"/>
      </g>
      <g class="layer" id="${decoded}"><title>Blue</title><circle cx="235" cy="65" r="12" fill="blue"/></g>
      <g class="layer" id="${fragment}"><title>Red</title><rect width="40" height="40" fill="red"/></g>
    </svg>`)
    const width = () => page.locator('#instance').evaluate(use => use.getBBox().width)
    const before = await width()
    expect([24, 40]).toContain(before)
    const save = () => page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    const original = await save()
    await page.evaluate(() => window.svgEditor.svgCanvas.mergeAllLayers())
    await expect(page.locator('#svgcontent g.layer')).toHaveCount(1)
    expect(await width()).toBe(before)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
    expect(await width()).toBe(before)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.redo())
    expect(await width()).toBe(before)
    const merged = await save()

    // Firefox and Chromium can navigate to different targets for the same fragment.
    const destination = async (name, body) => {
      await page.route('**/' + name, route => route.fulfill({ contentType: 'image/svg+xml', body }))
      await page.goto('/' + name)
      await page.locator('#jump rect').click()
      return page.locator(':target').getAttribute('id')
    }
    expect(await destination('after.svg', merged)).toBe(await destination('before.svg', original))
  })
}

for (const action of ['mergeLayer', 'mergeAllLayers']) {
  test(`${action} keeps layer descriptions with the artwork they describe`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
      <g class="layer"><title>Map</title><desc>Roads</desc><rect id="road" width="50" height="5"/></g>
      <g class="layer"><title>Stops</title><desc>Bus stops</desc><circle id="stop" r="12"/></g>
    </svg>`)
    const check = async count => {
      await expect(page.locator('#svgcontent g.layer')).toHaveCount(count)
      for (const [id, description] of [['road', 'Roads'], ['stop', 'Bus stops']]) {
        const parent = page.locator('#' + id).locator('..')
        expect(await parent.locator(':scope > desc').allTextContents()).toEqual([description])
      }
    }
    await check(2)
    await page.evaluate(action => window.svgEditor.svgCanvas[action](), action)
    await check(1)
    await page.locator('#tool_undo').click()
    await check(2)
    await page.locator('#tool_redo').click()
    await check(1)
    await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
    await check(1)
  })
}
