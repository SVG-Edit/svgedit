import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('Fit to all content includes both visible layers and skips hidden layers and defs', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="300">
    <defs><rect id="unused" x="900" width="1500" height="200"/></defs>
    <g class="layer"><title>Left</title><rect x="10" y="20" width="40" height="40"/></g>
    <g class="layer" display="none"><title>Hidden</title><rect x="700" y="20" width="40" height="40"/></g>
    <g class="layer"><title>Right</title><rect x="310" y="20" width="40" height="40"/></g>
  </svg>`)
  const result = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const fit = target => {
      const { bbox } = canvas.setBBoxZoom(target, 400, 200)
      return [canvas.getZoom(), bbox.x, bbox.width]
    }
    return [fit('layer'), fit('content')]
  })
  expect(result).toEqual([[4.25, 310, 40], [1, 10, 340]])
})

test('Fit to all content preserves layer transforms and ignores empty layers', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="300">
    <g class="layer" transform="translate(100 20)"><title>First</title><rect x="10" y="20" width="40" height="40"/></g>
    <g class="layer"><title>Last</title><rect x="410" y="40" width="40" height="40"/></g>
    <g class="layer"><title>Empty</title></g>
  </svg>`)
  const result = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const layer = canvas.getCurrentDrawing().getCurrentLayer()
    const { bbox } = canvas.setBBoxZoom('content', 400, 200)
    return [canvas.getZoom(), bbox.x, bbox.y, bbox.width, bbox.height, canvas.getCurrentDrawing().getCurrentLayer() === layer]
  })
  expect(result).toEqual([1, 110, 40, 340, 40, true])
})

test('resizing to artwork moves both layers together and leaves definitions untouched', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="300">
    <defs><rect id="unused" x="900" width="1500" height="200"/></defs>
    <g class="layer"><title>Left</title><rect id="first" x="10" y="20" width="40" height="40"/></g>
    <g class="layer"><title>Right</title><rect id="last" x="310" y="20" width="40" height="40"/></g>
  </svg>`)
  const states = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const read = () => {
      const { w, h } = canvas.getResolution()
      return [w, h, ...['first', 'last', 'unused'].map(id => Number(document.getElementById(id).getAttribute('x')))]
    }
    const before = read()
    canvas.setResolution('fit')
    const after = read()
    canvas.undoMgr.undo()
    const undone = read()
    canvas.undoMgr.redo()
    return [before, after, undone, read()]
  })
  const before = [800, 300, 10, 310, 900]
  const after = [340, 40, 0, 300, 900]
  expect(states).toEqual([before, after, before, after])
})

test('resizing to artwork leaves a page with only definitions and empty layers alone', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="300">
    <defs><rect id="unused" x="900" width="1500" height="200"/></defs>
    <g class="layer"><title>Empty</title></g>
  </svg>`)
  const state = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const changed = canvas.setResolution('fit')
    const { w, h } = canvas.getResolution()
    return [changed, w, h, document.getElementById('unused').getAttribute('x')]
  })
  expect(state).toEqual([false, 800, 300, '900'])
})

test('fitting measures visible descendants in translated layers and ignores empty groups', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="300">
    <g class="layer" style="transform: translate(100px, 20px)"><title>Left</title>
      <rect x="10" y="20" width="40" height="40"/>
      <rect visibility="hidden" x="900" width="40" height="40"/>
    </g>
    <g class="layer" visibility="hidden"><title>Right</title>
      <g><rect visibility="visible" x="410" y="40" width="40" height="40"/></g>
    </g>
    <g class="layer"><title>Empty</title><g><g/></g></g>
  </svg>`)
  const result = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const { bbox } = canvas.setBBoxZoom('content', 400, 200)
    return [canvas.getZoom(), bbox.x, bbox.y, bbox.width, bbox.height]
  })
  expect(result).toEqual([1, 110, 40, 340, 40])
})

test('fit includes the rendered switch branch', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="300">
    <g class="layer"><title>Map</title><switch>
      <rect x="20" y="10" width="60" height="50"/>
      <rect x="300" y="10" width="1500" height="50"/>
    </switch></g>
  </svg>`)
  const bounds = await page.evaluate(() => {
    const { bbox } = window.svgEditor.svgCanvas.setBBoxZoom('content', 400, 200)
    return [bbox.x, bbox.width]
  })
  expect(bounds).toEqual([20, 60])
})

test('resizing includes the clip with the layer when the artwork moves', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="300">
    <defs><clipPath id="frame" clipPathUnits="userSpaceOnUse"><rect x="110" y="20" width="40" height="40"/></clipPath></defs>
    <g class="layer" clip-path="url(#frame)"><title>Clipped</title>
      <rect id="photo" x="110" y="20" width="40" height="40"/>
    </g>
  </svg>`)
  const state = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const photo = document.getElementById('photo')
    const layer = photo.parentNode
    const targets = canvas.getVisibleElements()
    canvas.setResolution('fit')
    const { w, h } = canvas.getResolution()
    const visible = () => {
      const box = photo.getBoundingClientRect()
      return document.elementsFromPoint(box.x + box.width / 2, box.y + box.height / 2).includes(photo)
    }
    const after = visible()
    canvas.undoMgr.undo()
    return [targets.includes(layer), w, h, after, visible()]
  })
  expect(state).toEqual([true, 40, 40, true, true])
})

for (const [layout, artwork, expected, sameLayer] of [
  ['on one layer', '<use href="#tile" x="140"/>', [180, 40, [0, 140]], true],
  ['across layers', '<use href="#tile" x="140"/>', [180, 40, [0, 140]]],
  ['inside a group', '<g><use href="#tile" x="140"/><rect x="310" y="20" width="40" height="40"/></g>', [250, 40, [0, 140, 210]]],
  ['inside nested groups', '<g><g><use href="#tile" x="20" transform="scale(2 1)"/></g><rect x="340" y="20" width="40" height="40"/></g>', [280, 40, [0, 140, 240]]]
]) {
  test(`fitting moves a shared source and instance once ${layout}`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="200">
      <g class="layer"><title>A</title><rect id="tile" x="100" y="20" width="40" height="40"/>
      ${sameLayer ? '' : '</g><g class="layer"><title>B</title>'}
      ${artwork}</g>
    </svg>`)
    const read = (row = 0) => page.evaluate(async row => {
      const canvas = window.svgEditor.svgCanvas
      const image = new Image()
      image.src = 'data:image/svg+xml,' + encodeURIComponent(canvas.getSvgString())
      await image.decode()
      const bitmap = document.createElement('canvas')
      bitmap.width = image.width
      bitmap.height = image.height
      const ctx = bitmap.getContext('2d')
      ctx.drawImage(image, 0, 0)
      const pixels = ctx.getImageData(0, row, image.width, 1).data
      const starts = []
      for (let x = 0; x < image.width; x++) {
        if (pixels[4 * x + 3] && (!x || !pixels[4 * x - 1])) starts.push(x)
      }
      return [image.width, image.height, starts]
    }, row)
    const before = await read(20)
    await page.evaluate(() => window.svgEditor.svgCanvas.setResolution('fit'))
    expect(await read()).toEqual(expected)
    expect(await read(39)).toEqual(expected)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
    expect(await read(20)).toEqual(before)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.redo())
    await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
    expect(await read()).toEqual(expected)
  })
}

for (const [layout, grouped, styled] of [
  ['plain', false, false],
  ['mixed', false, false],
  ['nested mixed', false, false],
  ['scaled mixed', true, false],
  ['self-contained mixed', false, false],
  ['relative mixed', false, false],
  ['grouped mixed', true, false],
  ['translated mixed', false, false],
  ['grouped', true, false],
  ['linked', false, false],
  ['separately grouped', false, false],
  ['styled', false, true],
  ['grouped and styled', true, true],
  ['group-scaled', true, false]
]) {
  test(`fitting keeps a ${layout} label on its path across layers`, async ({ page }) => {
    await visitAndApproveStorage(page)
    const mixed = layout.endsWith('mixed')
    const groupedRoad = layout === 'separately grouped'
    const road = '<path id="road" d="M80 120H320" stroke="blue" stroke-width="4"/>'
    const position = layout === 'relative mixed' ? 'x="40%" y="7.5em"' : 'x="180" y="180"'
    const word = layout === 'nested mixed' ? '<tspan font-weight="bold">Open</tspan>' : 'Open'
    const span = mixed ? `<tspan ${position} fill="lime">${word}</tspan>` : ''
    const guide = layout === 'self-contained mixed' ? 'path="M80 120H320" href="#fixed"' : 'href="#road"'
    const run = `<textPath ${guide} startOffset="12">Bus stop</textPath>` + span
    const places = `<text id="station" fill="red" font-family="Verdana, Helvetica, Arial" font-size="24"><title>Station</title>
      ${layout === 'linked' ? `<a href="#road">${run}</a>` : run}
    </text><rect x="338" y="102" width="36" height="24" fill="${mixed ? 'black' : 'lime'}"/>`
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="490" height="240">
      ${layout === 'self-contained mixed' ? '<defs><path id="fixed" d="M80 120H320"/></defs>' : ''}
      ${styled ? '<style>#station { transform: scaleX(1.15) }</style>' : ''}
      ${['translated mixed', 'self-contained mixed'].includes(layout) ? '<style>#station { transform: translateY(-20px) }</style>' : ''}
      ${['group-scaled', 'scaled mixed'].includes(layout) ? '<style>#places { transform: scaleY(.85) }</style>' : ''}
      <g class="layer"><title>Roads</title>${groupedRoad ? `<g>${road}</g>` : road}</g>
      <g class="layer"><title>Places</title>${grouped ? `<g id="places">${places}</g>` : places}</g>
    </svg>`)
    const artwork = () => page.evaluate(async mixed => {
      const image = new Image()
      image.src = 'data:image/svg+xml,' + encodeURIComponent(window.svgEditor.svgCanvas.getSvgString())
      await image.decode()
      const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d')
      ctx.drawImage(image, 0, 0)
      const pixels = ctx.getImageData(0, 0, image.width, image.height).data
      const counts = [0, 0, 0]
      const left = [image.width, image.width, image.width]
      const top = [image.height, image.height, image.height]
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i + 3] < 128) continue
        for (let c = 0; c < 3; c++) {
          if (pixels[i + c] <= 200) continue
          counts[c]++
          left[c] = Math.min(left[c], (i / 4) % image.width)
          top[c] = Math.min(top[c], Math.floor(i / 4 / image.width))
        }
      }
      // Green marks “Open” only in mixed labels. Otherwise it's a rectangle
      // whose edge can round to a different pixel when the group is scaled.
      const words = mixed ? [0, 1] : [0]
      return { width: image.width, colors: counts.map(count => count > 50), offset: words.map(i => [left[i] - left[2], top[i] - top[2]]) }
    }, mixed)
    const original = await artwork()
    expect(original.colors).toEqual([true, true, true])
    const fitted = { ...original, width: groupedRoad ? 294 : 296 }
    await page.evaluate(() => window.svgEditor.svgCanvas.setResolution('fit'))
    expect(await artwork()).toEqual(fitted)
    await page.locator('#tool_undo').click()
    expect(await artwork()).toEqual(original)
    await page.locator('#tool_redo').click()
    expect(await artwork()).toEqual(fitted)
    const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    if (layout === 'relative mixed') {
      expect(saved).toMatch(/<tspan [^>]*x="[^"]+%"/)
      expect(saved).toMatch(/<tspan [^>]*y="[^"]+em"/)
    }
    await setSvgSource(page, saved)
    expect(await artwork()).toEqual(fitted)
  })
}

test('fitting moves preserved leading spaces with the label', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="490" height="240">
    <path id="road" d="M80 120H320" stroke="blue"/>
    <text id="label" xml:space="preserve" text-decoration="underline" x="150" y="90">    <textPath href="#road">Bus stop</textPath>   <tspan x="180" y="180">Open</tspan></text>
  </svg>`)
  const offset = () => page.evaluate(() => {
    const label = document.getElementById('label')
    const road = document.getElementById('road')
    const guide = road.getPointAtLength(0).matrixTransform(road.getCTM())
    // Check the first underlined space, the B on the path and the O in Open.
    return [0, 4, label.getNumberOfChars() - 4].map(index => {
      const start = label.getStartPositionOfChar(index).matrixTransform(label.getCTM())
      return [start.x - guide.x, start.y - guide.y]
    })
  })
  const before = await offset()
  await page.evaluate(() => window.svgEditor.svgCanvas.setResolution('fit'))
  expect(await offset()).toEqual(before.map(point => point.map(value => expect.closeTo(value, 3))))
})

const photo = '<rect x="40" y="30" width="30" height="20"/>'
for (const [name, drawing] of [
  ['layer', `<g class="layer photo"><title>Photo</title>${photo}</g>`],
  ['group', `<g class="layer"><title>Photo</title><g class="photo">${photo}</g></g>`]
]) {
  test(`fitting keeps artwork on the page in a ${name} scaled by a style sheet`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="300">
      <style>.photo { transform: scale(2) }</style>
      ${drawing}
    </svg>`)
    const read = () => page.evaluate(async () => {
      const image = new Image()
      image.src = 'data:image/svg+xml,' + encodeURIComponent(window.svgEditor.svgCanvas.getSvgString())
      await image.decode()
      const bitmap = document.createElement('canvas')
      bitmap.width = image.width
      bitmap.height = image.height
      const ctx = bitmap.getContext('2d')
      ctx.drawImage(image, 0, 0)
      const alpha = (x, y) => ctx.getImageData(x, y, 1, 1).data[3]
      return [image.width, image.height, alpha(0, 0), alpha(59, 39), alpha(80, 60)]
    })
    const before = [800, 300, 0, 0, 255]
    const fitted = [60, 40, 255, 255, 0]
    expect(await read()).toEqual(before)
    await page.evaluate(() => window.svgEditor.svgCanvas.setResolution('fit'))
    expect(await read()).toEqual(fitted)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
    expect(await read()).toEqual(before)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.redo())
    await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
    expect(await read()).toEqual(fitted)
  })
}
