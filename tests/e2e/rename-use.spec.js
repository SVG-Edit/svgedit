import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('renaming a shape keeps its local instances through undo, redo and reopening', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer"><title>Layer 1</title>
      <rect id="original" x="20" y="20" width="40" height="40" fill="red"/>
      <use id="instance" href="#original" x="100"/>
      <circle id="other" cx="220" cy="40" r="15"/>
      <use id="unrelated" href="#other" x="80"/>
    </g>
  </svg>`)

  const check = async (id) => {
    await expect(page.locator(`#svgcontent rect[id="${id}"]`)).toHaveCount(1)
    await expect(page.locator('#instance')).toHaveAttribute('href', `#${id}`)
    expect(await page.locator('#instance').evaluate(use => use.getBBox().width)).toBe(40)
    await expect(page.locator('#unrelated')).toHaveAttribute('href', '#other')
  }
  await check('original')
  await page.locator('#original').click()
  const input = page.locator('#elem_id input')
  await input.fill('renamed')
  await input.press('Enter')
  await check('renamed')
  await page.locator('#tool_undo').click()
  await check('original')
  await page.locator('#tool_redo').click()
  await check('renamed')

  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await visitAndApproveStorage(page)
  await setSvgSource(page, saved)
  await check('renamed')
})

test('renaming percent-escaped uses keeps each undo and redo notification coherent', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer"><title>Layer 1</title>
      <rect id="original" x="20" y="20" width="40" height="40" fill="red"/>
      <use id="encoded" href="#%6Friginal" x="100"/>
      <use id="plain" href="#original" x="180"/>
    </g>
  </svg>`)

  const read = () => page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const uses = ['encoded', 'plain'].map(id => canvas.getElement(id))
    return {
      hrefs: uses.map(use => canvas.getHref(use)),
      widths: uses.map(use => use.getBBox().width)
    }
  })
  expect(await read()).toEqual({ hrefs: ['#%6Friginal', '#original'], widths: [40, 40] })
  await page.locator('#original').click()
  const input = page.locator('#elem_id input')
  await input.fill('renamed')
  await input.press('Enter')
  expect(await read()).toEqual({ hrefs: ['#renamed', '#renamed'], widths: [40, 40] })

  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    window.renameChanges = []
    const listener = canvas.bind('changed', (win, elems) => {
      const uses = ['encoded', 'plain'].map(id => canvas.getElement(id))
      const shape = canvas.getElement('original') || canvas.getElement('renamed')
      window.renameChanges.push({
        id: shape.id,
        hrefs: uses.map(use => canvas.getHref(use)),
        widths: uses.map(use => use.getBBox().width),
        cached: uses.every(use => canvas.getDataStorage().get(use, 'ref') === shape),
        affected: elems.map(elem => elem.id).sort()
      })
      return listener?.(win, elems)
    })
  })
  const clearUseRefs = () => page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    for (const id of ['encoded', 'plain']) canvas.getDataStorage().remove(canvas.getElement(id), 'ref')
  })
  await clearUseRefs()
  await page.locator('#tool_undo').click()
  expect(await page.evaluate(() => window.renameChanges.splice(0))).toEqual([{
    id: 'original',
    hrefs: ['#%6Friginal', '#original'],
    widths: [40, 40],
    cached: true,
    affected: ['encoded', 'original', 'plain']
  }])
  await clearUseRefs()
  await page.locator('#tool_redo').click()
  expect(await page.evaluate(() => window.renameChanges)).toEqual([{
    id: 'renamed',
    hrefs: ['#renamed', '#renamed'],
    widths: [40, 40],
    cached: true,
    affected: ['encoded', 'plain', 'renamed']
  }])
})

test('renaming a path keeps text on it through undo, redo and reopening', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer"><title>Layer 1</title>
      <path id="track" d="M20 60 L360 80" stroke="black" stroke-width="6"/>
      <text id="trackLabel" font-size="18"><textPath href="#track">Station</textPath></text>
      <use id="trackCopy" href="#track" y="40"/>
      <path id="other" d="M20 150 H360"/>
      <text id="below"><textPath href="#other">Other</textPath></text>
    </g>
  </svg>`)

  const check = async (id) => {
    await expect(page.locator('#trackLabel textPath')).toHaveAttribute('href', `#${id}`)
    expect(await page.locator('#trackLabel').evaluate(text => text.getBBox().width)).toBeGreaterThan(0)
    await expect(page.locator('#trackCopy')).toHaveAttribute('href', `#${id}`)
    await expect(page.locator('#below textPath')).toHaveAttribute('href', '#other')
  }
  await check('track')
  await page.locator('#track').click()
  const input = page.locator('#elem_id input')
  await input.fill('route')
  await input.press('Enter')
  await expect(page.locator('#route')).toHaveCount(1)
  await check('route')
  await page.locator('#tool_undo').click()
  await check('track')
  await page.locator('#tool_redo').click()
  await check('route')

  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await visitAndApproveStorage(page)
  await setSvgSource(page, saved)
  await check('route')
})
