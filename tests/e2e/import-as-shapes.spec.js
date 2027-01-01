import { expect, test } from './fixtures.js'
import { openMainMenu, visitAndApproveStorage } from './helpers.js'

const artwork = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40" fill="red">
  <!-- Drawing credit -->
  <rect width="40" height="40"/>
  <g transform="translate(50 0)"><circle cx="20" cy="20" r="15" fill="blue"/></g>
</svg>`

test('import as shapes selects independent artwork and undoes the entire import', async ({ page }) => {
  await visitAndApproveStorage(page)
  await openMainMenu(page)
  const chooser = page.waitForEvent('filechooser')
  await page.locator('#tool_import_shapes').click({ modifiers: ['Shift'] })
  await (await chooser).setFiles({
    name: 'shapes.svg',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(artwork)
  })
  const rect = page.locator('#svgcontent .layer > rect')
  const circle = page.locator('#svgcontent .layer > g > circle')
  await expect(rect).toHaveCSS('fill', 'rgb(255, 0, 0)')
  await expect(circle).toHaveCSS('fill', 'rgb(0, 0, 255)')
  await expect(page.locator('#svgcontent use, #svgcontent symbol')).toHaveCount(0)
  expect(await rect.evaluate(r => r.getBBox().width)).toBeCloseTo(40)
  const selected = await page.evaluate(() => window.svgEditor.svgCanvas.getSelectedElements().map(el => el.localName))
  expect(selected.sort()).toEqual(['g', 'rect'])

  await page.locator('#tool_undo').click()
  await expect(page.locator('#svgcontent rect, #svgcontent circle, #svgcontent use, #svgcontent symbol')).toHaveCount(0)
  await page.locator('#tool_redo').click()
  await expect(circle).toBeVisible()
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())).toContain('<!-- Drawing credit -->')
  await rect.click()
  await page.locator('#palette #js-se-palette [data-rgb="#0000ff"]').click()
  await expect(rect).toHaveCSS('fill', 'rgb(0, 0, 255)')
})

test('editable import leaves a linked copy of the same file intact', async ({ page }) => {
  await visitAndApproveStorage(page)
  const result = await page.evaluate(svg => {
    const canvas = window.svgEditor.svgCanvas
    const linked = canvas.importSvgString(svg)
    const shapes = canvas.importSvgAsShapes(svg, { centerOnPage: true })
    const root = canvas.getSvgContent()
    const bounds = canvas.getStrokedBBox(shapes)
    const offset = bounds.x + bounds.width / 2 - canvas.getContentW() / 2
    const vertical = bounds.y + bounds.height / 2 - canvas.getContentH() / 2
    canvas.undoMgr.undo()
    const stillLinked = linked.isConnected && root.querySelector('symbol')?.id === canvas.getHref(linked).slice(1)
    canvas.undoMgr.redo()
    return { offset, vertical, stillLinked, restored: shapes.every(el => el.isConnected), links: root.querySelectorAll('use').length }
  }, artwork)
  expect(result.offset).toBeCloseTo(0)
  expect(result.vertical).toBeCloseTo(0)
  expect(result).toMatchObject({ stillLinked: true, restored: true, links: 1 })
})

test('edited gradient artwork survives save and reopen', async ({ page }) => {
  await visitAndApproveStorage(page)
  const pixels = await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40">
      <defs><linearGradient id="shade">
        <stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/>
      </linearGradient></defs>
      <rect width="100" height="40" fill="url(#shade)"/>
    </svg>`
    const [rect] = canvas.importSvgAsShapes(svg, { preserveDimension: true })
    rect.setAttribute('x', '10')
    const saved = canvas.getSvgString()
    canvas.clear()
    if (!canvas.setSvgString(saved)) throw new Error('Cannot reopen the saved artwork')
    const image = new Image()
    image.src = 'data:image/svg+xml,' + encodeURIComponent(canvas.getSvgString())
    await image.decode()
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.drawImage(image, 0, 0)
    return [5, 20, 100].map(x => [...ctx.getImageData(x, 20, 1, 1).data])
  })
  expect(pixels[0][3]).toBe(0)
  expect(pixels[1][0]).toBeGreaterThan(200)
  expect(pixels[2][2]).toBeGreaterThan(200)
})

test('empty import adds no artwork or undo step', async ({ page }) => {
  await visitAndApproveStorage(page)
  const result = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const before = canvas.undoMgr.getUndoStackSize()
    const shapes = canvas.importSvgAsShapes('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40"/>')
    return { shapes, delta: canvas.undoMgr.getUndoStackSize() - before }
  })
  expect(result).toEqual({ shapes: null, delta: 0 })
  await expect(page.locator('#svgcontent symbol, #svgcontent use')).toHaveCount(0)
})

test('importing inside a link preserves the link and its existing children', async ({ page }) => {
  await visitAndApproveStorage(page)
  const result = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120">
      <a id="link" href="drawing.svg"><rect id="old" width="40" height="40"/><circle id="dot" cx="65" cy="20" r="10"/></a>
    </svg>`)
    canvas.setContext('link')
    const link = canvas.getCurrentGroup()
    const shapes = canvas.importSvgAsShapes('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="red"/></svg>')
    const selected = canvas.getSelectedElements()
    const onlyNew = selected.length === 1 && shapes.length === 1 && selected[0] === shapes[0] && !['old', 'dot'].includes(selected[0].id)
    const snapshot = () => [link.isConnected, link.querySelectorAll(':scope > #old, :scope > #dot').length, shapes[0].parentNode === link]
    const added = snapshot()
    canvas.undoMgr.undo()
    const undone = snapshot()
    canvas.undoMgr.redo()
    return { onlyNew, added, undone, redone: snapshot() }
  })
  expect(result).toEqual({ onlyNew: true, added: [true, 2, true], undone: [true, 2, false], redone: [true, 2, true] })
})

test('skips resources and metadata and keeps unrelated symbols out of the import', async ({ page }) => {
  await visitAndApproveStorage(page)
  const result = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const wrap = body => `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80">${body}</svg>`
    const linked = canvas.importSvgString(wrap('<circle r="7"/>'))
    const before = canvas.undoMgr.getUndoStackSize()
    const empty = canvas.importSvgAsShapes(wrap('<style>.art{fill:red}</style><metadata>Info</metadata><defs><rect id="box" width="20" height="20"/></defs>'))
    const delta = canvas.undoMgr.getUndoStackSize() - before
    const shapes = canvas.importSvgAsShapes(wrap('<desc>Info</desc><style>.piece{fill:red}</style><rect class="piece" width="20" height="20"/>'))
    return {
      empty,
      delta,
      names: shapes.map(shape => shape.localName),
      linked: linked.isConnected,
      symbols: canvas.getSvgContent().querySelectorAll('symbol').length
    }
  })
  expect(result).toEqual({ empty: null, delta: 0, names: ['rect'], linked: true, symbols: 1 })
})

test('keeps the root transform and the scope of style selectors after save', async ({ page }) => {
  await visitAndApproveStorage(page)
  const pixels = await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    canvas.importSvgAsShapes(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" id="logo" class="graphic" transform="translate(40 0)">
      <style>#logo.graphic .accent {fill:red}</style><rect class="accent" width="20" height="20"/>
    </svg>`, { preserveDimension: true })
    const image = new Image()
    image.src = 'data:image/svg+xml,' + encodeURIComponent(canvas.getSvgString())
    await image.decode()
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.drawImage(image, 0, 0)
    return [10, 50].map(x => [...ctx.getImageData(x, 10, 1, 1).data])
  })
  expect(pixels).toEqual([[0, 0, 0, 0], [255, 0, 0, 255]])
})

test('keeps artwork clipped to its original viewport when imported as shapes', async ({ page }) => {
  await visitAndApproveStorage(page)
  const pixels = await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    canvas.importSvgAsShapes(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40" viewBox="10 0 40 20">
      <rect x="10" width="60" height="20" fill="red"/>
    </svg>`, { preserveDimension: true })
    const image = new Image()
    image.src = 'data:image/svg+xml,' + encodeURIComponent(canvas.getSvgString())
    await image.decode()
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.drawImage(image, 0, 0)
    return [10, 70, 90].map(x => ctx.getImageData(x, 10, 1, 1).data[3])
  })
  expect(pixels).toEqual([255, 255, 0])
})

test('a clipped import adds one undo step for both the artwork and its viewport', async ({ page }) => {
  await visitAndApproveStorage(page)
  const result = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const before = canvas.undoMgr.getUndoStackSize()
    const [shape] = canvas.importSvgAsShapes(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40">
      <rect width="120" height="20" fill="red"/>
    </svg>`, { preserveDimension: true })
    const clip = canvas.getSvgContent().querySelector('clipPath')
    const state = () => [shape.isConnected, clip.isConnected, canvas.undoMgr.getUndoStackSize() - before]
    const added = state()
    canvas.undoMgr.undo()
    const undone = state()
    canvas.undoMgr.redo()
    return [added, undone, state()]
  })
  expect(result).toEqual([[true, true, 1], [false, false, 0], [true, true, 1]])
})

test('strokes crossing the import viewport respect overflow after reopening', async ({ page }) => {
  await visitAndApproveStorage(page)
  const samples = await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    const sample = async overflow => {
      canvas.clear()
      canvas.importSvgAsShapes(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40" ${overflow}>
        <rect x="10" y="10" width="70" height="20" fill="red" stroke="blue" stroke-width="12"/>
      </svg>`, { preserveDimension: true })
      const saved = canvas.getSvgString()
      canvas.clear()
      if (!canvas.setSvgString(saved)) throw new Error('Cannot reopen the stroked rectangle')
      const image = new Image()
      image.src = 'data:image/svg+xml,' + encodeURIComponent(canvas.getSvgString())
      await image.decode()
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.drawImage(image, 0, 0)
      return [77, 83].map(x => [...ctx.getImageData(x, 20, 1, 1).data])
    }
    return [await sample(''), await sample('overflow="visible"')]
  })
  const blue = [0, 0, 255, 255]
  expect(samples).toEqual([[blue, [0, 0, 0, 0]], [blue, blue]])
})

for (const effect of ['', 'mask', 'clip-path']) {
  test('root-qualified colors survive an editable import with ' + (effect || 'no effect'), async ({ page }) => {
    await visitAndApproveStorage(page)
    const pixels = await page.evaluate(async effect => {
      const canvas = window.svgEditor.svgCanvas
      const attr = effect ? effect + '="url(#window)"' : ''
      const tag = effect === 'mask' ? 'mask' : 'clipPath'
      const defs = effect ? `<defs><${tag} id="window"><rect width="40" height="40" fill="white"/></${tag}></defs>` : ''
      const source = `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40" id="logo" class="graphic 标志" ${attr}>
        ${defs}
        <style>
          svg#logo.graphic .accent { fill-opacity: 1 }
          svg.标志#logo .accent { fill: red }
          svg.graphic#logo .accent { opacity: 1 }
          #logo.graphic .accent { fill: blue; opacity: .5; fill-opacity: .5 }
        </style>
        <rect class="accent" width="80" height="40"/>
      </svg>`
      canvas.importSvgAsShapes(source, { preserveDimension: true })
      const saved = canvas.getSvgString()
      canvas.clear()
      if (!canvas.setSvgString(saved)) throw new Error('Cannot reopen the styled import')
      const image = new Image()
      image.src = 'data:image/svg+xml,' + encodeURIComponent(canvas.getSvgString())
      await image.decode()
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.drawImage(image, 0, 0)
      return [20, 60].map(x => [...ctx.getImageData(x, 20, 1, 1).data])
    }, effect)
    const red = [255, 0, 0, 255]
    expect(pixels).toEqual([red, effect ? [0, 0, 0, 0] : red])
  })
}

const sharedClip = '<clipPath id="window" clipPathUnits="objectBoundingBox"><rect x=".25" width=".5" height="1"/></clipPath>'
for (const [effect, attributes, definition] of [
  ['clip-path', 'clip-path="url(#window)"', sharedClip],
  ['inline clip', 'id="badge" style="clip-path:url(#window) !important"', sharedClip + '<style>#badge {clip-path:none}</style>'],
  ['mask', 'mask="url(#window)"', '<mask id="window" maskContentUnits="objectBoundingBox"><rect x=".25" width=".5" height="1" fill="white"/></mask>']
]) {
  test(`editable import keeps the root ${effect} shared by two shapes`, async ({ page }) => {
    await visitAndApproveStorage(page)
    const source = `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40" ${attributes}>
      <defs>${definition}</defs>
      <rect width="40" height="40" fill="red"/>
      <rect x="40" width="40" height="40" fill="blue"/>
    </svg>`
    const result = await page.evaluate(async source => {
      const canvas = window.svgEditor.svgCanvas
      const sample = async svg => {
        const image = new Image()
        image.src = 'data:image/svg+xml,' + encodeURIComponent(svg)
        await image.decode()
        const ctx = document.createElement('canvas').getContext('2d')
        ctx.drawImage(image, 0, 0)
        return [10, 30, 50, 70].map(x => [...ctx.getImageData(x, 20, 1, 1).data])
      }
      const original = await sample(source)
      const before = canvas.undoMgr.getUndoStackSize()
      canvas.importSvgAsShapes(source, { preserveDimension: true })
      canvas.undoMgr.undo()
      const undone = canvas.undoMgr.getUndoStackSize() === before && !canvas.getSvgContent().querySelector('rect')
      canvas.undoMgr.redo()
      const saved = canvas.getSvgString()
      canvas.clear()
      if (!canvas.setSvgString(saved)) throw new Error('Could not reopen import')
      return { original, undone, reopened: await sample(canvas.getSvgString()) }
    }, source)
    expect(result.undone).toBe(true)
    expect(result.original.map(pixel => pixel[3])).toEqual([0, 255, 255, 0])
    expect(result.reopened).toEqual(result.original)
  })
}
