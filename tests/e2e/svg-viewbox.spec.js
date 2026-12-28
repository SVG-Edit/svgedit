import { expect, test } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('whitespace in a viewBox keeps the right edge on the saved page', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" viewBox=" 0 0 180&#9;100 ">
    <rect x="136" y="56" width="38" height="36" fill="purple"/>
  </svg>`)
  const saved = await page.evaluate(async () => {
    const image = new Image()
    image.src = 'data:image/svg+xml,' + encodeURIComponent(window.svgEditor.svgCanvas.getSvgString())
    await image.decode()
    const context = document.createElement('canvas').getContext('2d')
    context.drawImage(image, 0, 0)
    return { size: [image.width, image.height], pixel: Array.from(context.getImageData(160, 80, 1, 1).data) }
  })
  expect(saved).toEqual({ size: [180, 100], pixel: [128, 0, 128, 255] })
})

test('a viewBox that starts away from 0,0 keeps the drawing on the saved page', async ({ page }) => {
  const original = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="-50 -960 200 100">
    <style>.right { transform: translate(100px, 0) }</style>
    <defs><clipPath id="left"><rect x="0" y="-910" width="50" height="50"/></clipPath></defs>
    <rect id="tile" x="-50" y="-960" width="40" height="40" fill="red"/>
    <use href="#tile" x="50" y="50"/>
    <rect x="0" y="-910" width="100" height="50" fill="blue" clip-path="url(#left)" transform="translate(50 0)"/>
    <circle class="right" cx="20" cy="-940" r="15" fill="lime"/>
  </svg>`
  await visitAndApproveStorage(page)
  const save = () => page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  const colors = svg => page.evaluate(async svg => {
    const image = new Image()
    image.src = 'data:image/svg+xml,' + encodeURIComponent(svg)
    await image.decode()
    const context = document.createElement('canvas').getContext('2d')
    context.drawImage(image, 0, 0, 200, 100)
    // The tile, its copy, both halves of the clipped bar and the circle
    return [[20, 20], [70, 70], [120, 80], [170, 80], [170, 20]]
      .map(([x, y]) => Array.from(context.getImageData(x, y, 1, 1).data))
  }, svg)

  const blank = await save()
  await setSvgSource(page, original)
  const saved = await save()
  const [red, blue, lime, none] = [[255, 0, 0, 255], [0, 0, 255, 255], [0, 255, 0, 255], [0, 0, 0, 0]]
  expect(await colors(original)).toEqual([red, red, blue, none, lime])
  expect(await colors(saved)).toEqual([red, red, blue, none, lime])

  // Opening what was saved changes nothing, and Undo returns to a page at 0,0.
  await setSvgSource(page, saved)
  expect(await save()).toBe(saved)
  await page.evaluate(() => {
    const { undoMgr } = window.svgEditor.svgCanvas
    undoMgr.undo()
    undoMgr.undo()
  })
  expect(await save()).toBe(blank)
})

test('only a valid viewBox can move the page origin', async ({ page }) => {
  await visitAndApproveStorage(page)
  const saved = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    return ['.1, -2.5e1, 100, 100', '0 0 100 100', '500 500', '500 500 100 100 1',
      '500,,500 100 100', '500 500 0 100', '500 500 100 -1', '500 500 100 1e999'].map(box => {
      canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}"><circle r="1"/></svg>`)
      window.svgEditor.updateCanvas()
      const svg = new DOMParser().parseFromString(canvas.getSvgString(), 'image/svg+xml')
      return svg.querySelector('svg').getAttribute('viewBox')
    })
  })
  expect(saved).toEqual(['0.1 -25 100 100', null, null, null, null, null, null, null])
})

test('the selection follows the page through alignment, zoom and fit', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-300 -200 600 400">
    <rect id="box" x="-200" y="-150" width="100" height="50" fill="red"/>
  </svg>`)
  // Measure from the paper itself, excluding the background stroke in Firefox.
  const centers = () => page.evaluate(() => {
    const paper = document.querySelector('#canvasBackground > rect')
    const { x, y } = paper.getBBox()
    const corner = new DOMPoint(x, y).matrixTransform(paper.getScreenCTM())
    return ['box', 'selectedBox0'].map(id => {
      const r = document.getElementById(id).getBoundingClientRect()
      return [r.x + r.width / 2 - corner.x, r.y + r.height / 2 - corner.y].map(Math.round)
    })
  })
  await page.locator('#box').click()
  expect(await centers()).toEqual([[150, 75], [150, 75]])
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.alignSelectedElements('c', 'page')
    canvas.alignSelectedElements('b', 'page')
    window.svgEditor.zoomImage(2)
  })
  expect(await centers()).toEqual([[600, 750], [600, 750]])
  const centered = await page.evaluate(() => {
    window.svgEditor.zoomChanged(window, 'canvas')
    const paper = document.querySelector('#canvasBackground > rect').getBoundingClientRect()
    const view = document.getElementById('workarea').getBoundingClientRect()
    return Math.hypot(paper.x + paper.width / 2 - view.x - view.width / 2,
      paper.y + paper.height / 2 - view.y - view.height / 2)
  })
  expect(centered).toBeLessThan(20)
  const fitted = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setResolution('fit')
    window.svgEditor.updateCanvas()
    const box = document.getElementById('box')
    return [canvas.getSvgContent().getAttribute('viewBox'), box.getAttribute('x'), box.getAttribute('y')]
  })
  expect(fitted).toEqual(['-300 -200 100 50', '-300', '-200'])
})

test('shapes are spread evenly over a page that starts away from 0,0', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-300 -200 600 450">
    <rect x="-280" y="-180" width="100" height="50"/>
    <rect x="-200" y="-150" width="100" height="50"/>
    <rect x="150" y="100" width="100" height="50"/>
  </svg>`)
  const boxes = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const rects = [...document.querySelectorAll('#svgcontent rect')]
    canvas.selectOnly(rects)
    canvas.alignSelectedElements('dh', 'page')
    canvas.alignSelectedElements('dv', 'page')
    return rects.map(rect => ['x', 'y'].map(name => Number(rect.getAttribute(name))))
  })
  expect(boxes).toEqual([[-225, -125], [-50, 0], [125, 125]])
})

for (const viewBox of ['0 -960 960 960', '0 0 24 24']) {
  test(`pasting and the grid follow the page at ${viewBox}`, async ({ page }) => {
    await visitAndApproveStorage(page)
    const [x, y, size] = viewBox.split(' ').map(Number)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">
      <rect id="box" x="${x}" y="${y}" width="${size / 4}" height="${size / 4}" fill="red"/>
    </svg>`)
    await page.locator('#box').click()
    await page.keyboard.press('ControlOrMeta+c')
    await page.keyboard.press('ControlOrMeta+v')
    await expect(page.locator('#svgcontent rect')).toHaveCount(2)
    const { copy, view } = await page.evaluate(() => {
      const middle = elem => {
        const { x, y, width, height } = elem.getBoundingClientRect()
        return { x: x + width / 2, y: y + height / 2 }
      }
      return { copy: middle([...document.querySelectorAll('#svgcontent rect')].pop()), view: middle(document.getElementById('workarea')) }
    })
    // The scroll bars take up a little of the work area.
    expect(Math.abs(copy.x - view.x)).toBeLessThan(20)
    expect(Math.abs(copy.y - view.y)).toBeLessThan(20)

    // A grid line runs through 0,0 in the drawing.
    await page.locator('#view_grid').click()
    const line = await page.evaluate(() => {
      const pattern = document.getElementById('gridpattern')
      const zoom = window.svgEditor.svgCanvas.getZoom()
      return ['x', 'y'].map(name => Number(pattern.getAttribute(name)) / zoom)
    })
    expect(line[0]).toBeCloseTo(-x)
    expect(line[1]).toBeCloseTo(-y)
  })
}

test('equivalent viewBox separators give imports the same size', async ({ page }) => {
  await visitAndApproveStorage(page)
  const [plain, commas, spaces, tab] = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    return ['0 0 100 180', '0,0,100,180', ' 0 0 100 180 ', '0 0 100&#9;180'].map(viewBox => {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="50" height="90" viewBox="${viewBox}">
        <rect width="100" height="180"/>
      </svg>`
      const imported = canvas.importSvgString(svg, false, false, true)
      const { width, height } = imported.getBoundingClientRect()
      return { width, height }
    })
  })
  expect(plain.width).toBeGreaterThan(0)
  expect(plain.height).toBeGreaterThan(0)
  expect([commas, spaces, tab]).toEqual([plain, plain, plain])
})

test('breaking the link to an imported SVG keeps its viewBox origin', async ({ page }) => {
  await visitAndApproveStorage(page)
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const imported = canvas.importSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="80" viewBox=" 20 10 100 80 ">
      <rect x="20" y="10" width="100" height="80" fill="blue"/>
    </svg>`, true, false, true)
    canvas.selectOnly([imported])
  })
  const instance = page.locator('#svgcontent .layer > use')
  await expect(instance).toBeVisible()
  // The rectangle fills the viewport. Use its placement rather than the
  // browser's bounding box for a <use> with a nonzero viewBox origin.
  const before = await instance.evaluate(el => {
    const { x, y } = new DOMPoint(el.x.baseVal.value, el.y.baseVal.value).matrixTransform(el.getScreenCTM())
    return { x, y, width: 100, height: 80 }
  })
  await page.locator('#tool_unlink_use').click()
  const artwork = page.locator('#svgcontent .layer > rect')
  await expect(artwork).toBeVisible()
  expect(await artwork.boundingBox()).toEqual(before)
})

const distanceFromCenter = element => element.evaluate(copy => {
  const view = document.getElementById('workarea')
  const box = copy.getBoundingClientRect()
  const area = view.getBoundingClientRect()
  return Math.hypot(box.x + box.width / 2 - area.x - view.clientWidth / 2,
    box.y + box.height / 2 - area.y - view.clientHeight / 2)
})

test('paste uses the current centre after a clipboard conflict', async ({ page }) => {
  await visitAndApproveStorage(page)
  const source = size => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-200 -100 800 600">
    <defs><rect id="tile" width="${size}" height="40"/></defs>
    <use id="copy" href="#tile" x="100" y="100"/>
  </svg>`
  await setSvgSource(page, source(40))
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly([document.getElementById('copy')])
    canvas.copySelectedElements()
  })
  await setSvgSource(page, source(80))
  await page.evaluate(() => { window.svgEditor.pasteInCenter() })
  const keep = page.getByText('Keep both', { exact: true })
  await expect(keep).toBeVisible()
  await page.evaluate(() => {
    window.svgEditor.zoomImage(2)
    document.getElementById('workarea').scrollLeft += 200
  })
  await keep.click()
  const copies = page.locator('#svgcontent use')
  await expect(copies).toHaveCount(2)
  const error = await distanceFromCenter(copies.last())
  expect(error).toBeLessThan(2)
})

const photo = '<rect id="photo" x="40" y="50" width="60" height="40"/>'
for (const [name, content] of [
  ['scaled layer', `<g class="layer" transform="translate(50 30) scale(1.5)"><title>Photo</title>${photo}</g>`],
  ['rotated group', `<g class="layer"><title>Photo</title><g id="edit" style="transform: rotate(30deg)">${photo}</g></g>`]
]) {
  test(`keyboard paste centres the copy in a ${name} after zooming`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-200 -100 800 600">
      ${content}
    </svg>`)
    await page.evaluate(() => {
      const { svgCanvas } = window.svgEditor
      if (document.getElementById('edit')) svgCanvas.setContext('edit')
      window.svgEditor.zoomImage(2)
      window.svgEditor.workarea.scrollLeft += 100
      svgCanvas.selectOnly([document.getElementById('photo')], true)
      document.activeElement.blur()
    })
    await page.keyboard.press('ControlOrMeta+c')
    await page.keyboard.press('ControlOrMeta+v')
    const copies = page.locator('#svgcontent rect')
    await expect(copies).toHaveCount(2)
    expect(await distanceFromCenter(copies.last())).toBeLessThan(2)
    await page.locator('#tool_undo').click()
    await expect(copies).toHaveCount(1)
    await page.locator('#tool_redo').click()
    expect(await distanceFromCenter(copies.last())).toBeLessThan(2)
  })
}
