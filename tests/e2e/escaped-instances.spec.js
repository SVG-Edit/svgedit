import { test, expect } from './fixtures.js'
import { clickDrawing, setSvgSource, visitAndApproveStorage } from './helpers.js'

test('unlinking a copy finds the shape the browser draws for an escaped fragment', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer"><title>Layer 1</title>
      <rect id="original" x="20" y="20" width="40" height="40" fill="red"/>
      <circle id="%6Friginal" cx="30" cy="100" r="8"/>
      <use id="instance" href="#%6Friginal" x="100"/>
    </g>
  </svg>`)
  const instance = page.locator('#instance')
  expect(await instance.evaluate(use => use.getBBox().width)).toBe(40)
  await clickDrawing(page, 140, 40)
  await page.locator('#tool_unlink_use').click()
  const check = async () => {
    await expect(instance).toHaveCount(0)
    await expect(page.locator('#svgcontent .layer > rect')).toHaveCount(2)
    await expect(page.locator('#svgcontent .layer > rect:not(#original)')).toHaveAttribute('x', '120')
    await expect(page.locator('#svgcontent .layer > circle')).toHaveCount(1)
  }
  await check()
  await page.locator('#tool_undo').click()
  await expect(instance).toHaveAttribute('href', '#%6Friginal')
  await page.locator('#tool_redo').click()
  await check()
})

test('saving keeps a symbol referenced only by an escaped fragment', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <defs><symbol id="icon" viewBox="0 0 20 20"><rect width="20" height="20"/></symbol></defs>
    <g class="layer"><title>Layer 1</title>
      <use id="instance" href="#%69con" x="30" width="20" height="20"/>
    </g>
  </svg>`)
  const width = () => page.locator('#instance').evaluate(use => use.getBBox().width)
  expect(await width()).toBe(20)
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  expect(await width()).toBe(20)
  await setSvgSource(page, saved)
  await expect(page.locator('#svgcontent symbol#icon')).toHaveCount(1)
  expect(await width()).toBe(20)
})

test('definition cleanup checks literal UTF-8 IDs without searching the drawing for each link', async ({ page }) => {
  await visitAndApproveStorage(page)
  const result = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">
      <defs><svg id="π" width="10" height="10"><rect width="10" height="10"/></svg>
        <svg id="%CF%80" width="16" height="16"><circle cx="8" cy="8" r="8"/></svg>
        <svg id="café" width="5" height="5"><rect width="5" height="5"/></svg>
        <symbol id="sprite-icon"><rect width="10" height="10"/></symbol>
      </defs>
      <g class="layer"><title>Layer 1</title><use href="#%CF%80"/><use id="other" href="#café"/></g>
    </svg>`)
    const root = canvas.getSvgContent()
    // A caller can also set an escaped URL after the drawing has loaded.
    canvas.setHref(root.querySelector('#other'), '#caf%C3%A9')
    // Catch encoded and decoded lookups, including searches on the outer SVG
    // or document. Track their scans separately from the drawing scan.
    const scopes = [root, canvas.getSvgRoot(), root.ownerDocument]
    const searches = []
    const scans = scopes.map(() => [])
    for (const [index, scope] of scopes.entries()) {
      const query = scope.querySelector
      const queryAll = scope.querySelectorAll
      scope.querySelector = function (selector) {
        searches.push(selector)
        return query.call(this, selector)
      }
      scope.querySelectorAll = function (selector) {
        scans[index].push(selector)
        return queryAll.call(this, selector)
      }
    }
    try {
      canvas.removeUnusedDefElems()
    } finally {
      for (const scope of scopes) {
        delete scope.querySelector
        delete scope.querySelectorAll
      }
    }
    // Imported sprite symbols survive cleanup even without local references.
    // Nested SVG definitions still exercise reference-based pruning.
    return {
      searches,
      scans,
      ids: Array.from(root.querySelectorAll('defs > svg'), svg => svg.id),
      symbols: Array.from(root.querySelectorAll('symbol'), symbol => symbol.id)
    }
  })
  expect(result.searches).toEqual([])
  expect(result.scans[0]).toEqual(['*'])
  expect(result.scans[1].length + result.scans[2].length).toBeLessThanOrEqual(1)
  expect(result.ids).toEqual(['%CF%80', 'café'])
  expect(result.symbols).toEqual(['sprite-icon'])
})
