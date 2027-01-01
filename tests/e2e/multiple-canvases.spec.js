import { test, expect } from './fixtures.js'

test.beforeEach(async ({ page }) => {
  await page.route('**/canvas-test.html', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><div id="a"></div><div id="b"></div>'
  }))
  await page.route('**/svgcanvas.js', route => route.fulfill({
    contentType: 'text/javascript',
    path: 'packages/svgcanvas/dist/svgcanvas.js'
  }))
  await page.goto('/canvas-test.html')
  await page.evaluate(async () => {
    const SvgCanvas = (await import('./svgcanvas.js')).default
    window.makeCanvas = (id, dimensions, baseUnit = 'px') => new SvgCanvas(document.getElementById(id), {
      dimensions,
      baseUnit,
      initOpacity: 1,
      initFill: { color: 'ffffff', opacity: 1 },
      initStroke: { color: '000000', width: 1, opacity: 1 }
    })
  })
})

test('standalone SVG canvases can export without a canvas element on the page', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const canvas = window.makeCanvas('a', [40, 20])
    const png = await canvas.rasterExport('PNG')
    URL.revokeObjectURL(png.bloburl)
    const pdf = await canvas.exportPDF('', 'arraybuffer')
    return [png.datauri.startsWith('data:image/png'), new TextDecoder().decode(pdf.output.slice(0, 5))]
  })
  expect(result).toEqual([true, '%PDF-'])
})

test('PNG and PDF exports use the requested drawing and notify its listeners', async ({ page }) => {
  const result = await page.evaluate(async () => {
    document.body.append(document.createElement('canvas'))
    const events = []
    const make = (id, width, color) => {
      const canvas = window.makeCanvas(id, [width, 20])
      canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20">
        <title>Drawing ${id}</title><rect width="20" height="20" fill="${color}"/>
      </svg>`)
      canvas.bind('exported', () => events.push(id + ' PNG'))
      canvas.bind('exportedPDF', () => events.push(id + ' PDF'))
      return canvas
    }
    const a = make('a', 60, 'red')
    const b = make('b', 30, 'blue')
    const other = b.getSvgContent().querySelector('rect')
    b.selectOnly([other])
    const png = await a.rasterExport('PNG')
    URL.revokeObjectURL(png.bloburl)
    const image = new Image()
    image.src = png.datauri
    await image.decode()
    const ctx = new OffscreenCanvas(1, 1).getContext('2d')
    ctx.drawImage(image, 0, 0)
    const pdf = await a.exportPDF('', 'arraybuffer')
    return {
      events,
      width: image.width,
      color: [...ctx.getImageData(0, 0, 1, 1).data],
      title: new TextDecoder().decode(pdf.output).includes('Drawing a'),
      stillSelected: b.getSelectedElements()[0] === other
    }
  })
  expect(result).toEqual({
    events: ['a PNG', 'a PDF'],
    width: 60,
    color: [255, 0, 0, 255],
    title: true,
    stillSelected: true
  })
})

test('two canvases keep their own size, background and update callbacks', async ({ page }) => {
  const result = await page.evaluate(() => {
    const updates = []
    const make = (id, dimensions) => {
      const canvas = window.makeCanvas(id, dimensions)
      canvas.getExtensions().probe = { canvasUpdated: () => updates.push(id) }
      return canvas
    }
    const a = make('a', [160, 100])
    const b = make('b', [90, 60])
    const background = canvas => canvas.getSvgRoot().querySelector(':scope > #canvasBackground')
    const read = canvas => {
      const root = canvas.getSvgRoot()
      const content = canvas.getSvgContent()
      const viewBox = content.viewBox.baseVal
      const matrix = root.querySelector(':scope > #selectorParentGroup').getCTM()
      const bg = background(canvas)
      const box = el => ['x', 'y', 'width', 'height'].map(key => Number(el.getAttribute(key)))
      return {
        size: [root.width.baseVal.value, root.height.baseVal.value],
        content: box(content),
        viewBox: [viewBox.x, viewBox.y, viewBox.width, viewBox.height],
        selectorTransform: [matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f],
        background: bg && box(bg),
        color: bg?.querySelector('rect').getAttribute('fill'),
        resolution: canvas.getResolution()
      }
    }
    const layers = canvas => {
      const bg = background(canvas)
      return {
        images: bg?.querySelectorAll('image').length,
        patterns: bg?.querySelectorAll('foreignObject').length
      }
    }
    const image = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>'
    b.setBackground('chessboard', image)
    a.setBackground('chessboard', image)
    const both = [layers(a), layers(b)]
    const firstImage = background(a)?.querySelector('image')
    const secondImage = background(b)?.querySelector('image')
    firstImage?.setAttribute('width', '50%')
    secondImage?.setAttribute('width', '75%')
    a.setZoom(1.5)
    a.updateCanvas(300, 200)
    const imageWidths = [firstImage, secondImage].map(img => img?.getAttribute('width'))
    a.setBackground('red')
    const clearedFirst = [layers(a), layers(b)]
    b.updateCanvas(130, 80)
    b.setBackground('blue')
    return { both, imageWidths, clearedFirst, first: read(a), second: read(b), updates }
  })
  expect(result).toEqual({
    both: [{ images: 1, patterns: 1 }, { images: 1, patterns: 1 }],
    imageWidths: ['100%', '75%'],
    clearedFirst: [{ images: 0, patterns: 0 }, { images: 1, patterns: 1 }],
    first: {
      size: [300, 200],
      content: [30, 25, 240, 150],
      viewBox: [0, 0, 160, 100],
      selectorTransform: [1, 0, 0, 1, 30, 25],
      background: [30, 25, 240, 150],
      color: 'red',
      resolution: { w: 160, h: 100, zoom: 1.5 }
    },
    second: {
      size: [130, 80],
      content: [20, 10, 90, 60],
      viewBox: [0, 0, 90, 60],
      selectorTransform: [1, 0, 0, 1, 20, 10],
      background: [20, 10, 90, 60],
      color: 'blue',
      resolution: { w: 90, h: 60, zoom: 1 }
    },
    updates: ['a', 'b']
  })
})

test('editing titles and percentage dimensions uses the requested drawing and history', async ({ page }) => {
  const result = await page.evaluate(() => {
    const make = (id, width, height) => {
      const canvas = window.makeCanvas(id, [width, height])
      canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
        <title>${id}</title><g id="group"><title>Group ${id}</title><rect width="20" height="10"/></g>
      </svg>`)
      canvas.undoMgr.resetUndoStack()
      canvas.selectOnly([canvas.getSvgContent().querySelector('#group')])
      return canvas
    }
    const a = make('a', 160, 100)
    const b = make('b', 90, 60)
    const read = canvas => {
      const { w, h } = canvas.getResolution()
      const group = canvas.getSvgContent().querySelector('#group')
      return [canvas.getDocumentTitle(), canvas.getTitle(group), w, h, canvas.undoMgr.getUndoStackSize()]
    }
    const selected = a.getTitle()
    a.setGroupTitle('New group')
    a.setDocumentTitle('New title')
    a.setResolution('50%', '50%')
    const edited = read(a)
    for (let i = 0; i < 3; i++) a.undoMgr.undo()
    const undone = read(a)
    for (let i = 0; i < 3; i++) a.undoMgr.redo()
    return { selected, edited, undone, redone: read(a), other: read(b) }
  })
  expect(result.selected).toBe('Group a')
  expect(result.edited).toEqual(['New title', 'New group', 80, 50, 3])
  expect(result.undone).toEqual(['a', 'Group a', 160, 100, 0])
  expect(result.redone).toEqual(result.edited)
  expect(result.other).toEqual(['b', 'Group b', 90, 60, 0])
})

test('fitting an empty drawing leaves the other drawing and selection alone', async ({ page }) => {
  const result = await page.evaluate(() => {
    const a = window.makeCanvas('a', [160, 100])
    const b = window.makeCanvas('b', [90, 60])
    b.setSvgString('<svg xmlns="http://www.w3.org/2000/svg" width="90" height="60"><rect x="8" width="40" height="20"/></svg>')
    const rect = b.getSvgContent().querySelector('rect')
    b.selectOnly([rect])
    b.undoMgr.resetUndoStack()
    const ok = a.setResolution('fit')
    return [ok, a.undoMgr.getUndoStackSize(), b.undoMgr.getUndoStackSize(), b.getSelectedElements()[0] === rect]
  })
  expect(result).toEqual([false, 0, 0, true])
})

test('fitting at a different zoom keeps the drawing size through undo and redo', async ({ page }) => {
  const result = await page.evaluate(() => {
    const a = window.makeCanvas('a', [160, 100])
    a.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100" viewBox="-30 -50 160 100">
      <rect x="15" y="20" width="40" height="20"/>
    </svg>`)
    a.undoMgr.resetUndoStack()
    const b = window.makeCanvas('b', [90, 60])
    const read = () => {
      const { w, h } = a.getResolution()
      const root = a.getSvgContent()
      const rect = root.querySelector('rect')
      return [w, h, root.getAttribute('viewBox'), rect.getAttribute('x'), rect.getAttribute('y')]
    }
    a.setZoom(2)
    a.updateCanvas(480, 300)
    a.setResolution('fit')
    const fitted = read()
    a.setZoom(0.5)
    a.updateCanvas(480, 300)
    a.undoMgr.undo()
    const undone = read()
    a.undoMgr.redo()
    return { fitted, undone, redone: read(), other: b.undoMgr.getUndoStackSize() }
  })
  expect(result.fitted).toEqual([40, 20, '-30 -50 40 20', '-30', '-50'])
  expect(result.undone).toEqual([160, 100, '-30 -50 160 100', '15', '20'])
  expect(result.redone).toEqual(result.fitted)
  expect(result.other).toBe(0)
})

test('fit to content is undoable even if only the position changes', async ({ page }) => {
  const result = await page.evaluate(() => {
    const canvas = window.makeCanvas('a', [160, 100])
    canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100">
      <rect x="15" y="20" width="160" height="100"/>
    </svg>`)
    canvas.undoMgr.resetUndoStack()
    const rect = canvas.getSvgContent().querySelector('rect')
    const read = () => [rect.getAttribute('x'), rect.getAttribute('y'), canvas.undoMgr.getUndoStackSize()]
    canvas.setResolution('fit')
    const fitted = read()
    canvas.setResolution('fit')
    const repeated = read()
    canvas.undoMgr.undo()
    const undone = read()
    canvas.undoMgr.redo()
    return { fitted, repeated, undone, redone: read() }
  })
  expect(result.fitted).toEqual(['0', '0', 1])
  expect(result.repeated).toEqual(result.fitted)
  expect(result.undone).toEqual(['15', '20', 0])
  expect(result.redone).toEqual(result.fitted)
})

test('another page can use symbols from both saved sprites', async ({ page }) => {
  const sprites = await page.evaluate(() => {
    const make = (id, width) => {
      const canvas = window.makeCanvas(id, [100, 100])
      canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg">
        <defs><symbol id="bar"><rect width="${width}" height="10"/></symbol></defs>
      </svg>`)
      return canvas
    }
    const a = make('a', 20)
    const b = make('b', 40)
    a.removeUnusedDefElems()
    return [a.getSvgString(), b.getSvgString()]
  })
  await page.route('**/a.svg', route => route.fulfill({ contentType: 'image/svg+xml', body: sprites[0] }))
  await page.route('**/b.svg', route => route.fulfill({ contentType: 'image/svg+xml', body: sprites[1] }))
  await page.setContent('<svg><use href="/a.svg#bar"/><use href="/b.svg#bar"/></svg>')
  await expect.poll(() => page.locator('use').evaluateAll(uses => uses.map(use => use.getBBox().width))).toEqual([20, 40])
})

test('saving one canvas uses its drawing and precision without ending a path edit on the other', async ({ page }) => {
  const result = await page.evaluate(() => {
    const make = (id, width, digits, unit) => {
      const canvas = window.makeCanvas(id, [width, 100], unit)
      const loaded = canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="100">
        <defs><linearGradient id="${id}-paint"/><linearGradient id="${id}-unused"/></defs>
        <rect id="${id}-box" x="1.23" width="40" height="20" fill="url(#${id}-paint)"/>
        <path d="M1.23,4 L11.23,4 A12.34,24.56 37.4567 0 1 31.23,24"/>
      </svg>`)
      if (!loaded) throw new Error('Could not load ' + id)
      canvas.setSvgOption('round_digits', digits)
      return canvas
    }
    const read = xml => {
      const svg = new DOMParser().parseFromString(xml, 'image/svg+xml').documentElement
      const box = svg.querySelector('rect')
      return {
        width: svg.getAttribute('width'),
        box: [box.id, box.getAttribute('x'), box.getAttribute('fill')],
        gradients: [...svg.querySelectorAll('linearGradient')].map(el => el.id),
        path: svg.querySelector('path').getAttribute('d')
      }
    }
    const a = make('a', 160, 3, 'in')
    const b = make('b', 90, 1)
    b.pathActions.toEditMode(b.getSvgContent().querySelector('path'))
    const first = read(a.getSvgString())
    const live = a.getSvgContent().querySelector('path').pathSegList.getItem(2).angle
    const mode = b.getCurrentMode()
    const unused = [a, b].map(canvas => !!canvas.getSvgContent().querySelector('[id$="-unused"]'))
    const second = read(b.getSvgString())
    return { first, live, mode, unused, second, again: read(a.svgCanvasToString()) }
  })
  const first = { width: '1.667in', box: ['a-box', '1.23', 'url(#a-paint)'], gradients: ['a-paint'], path: 'm1.23,4l10,0a12.34,24.56 37.457 0 1 20,20' }
  expect(result).toEqual({
    first,
    live: 37.4567,
    mode: 'pathedit',
    unused: [true, true],
    second: { width: '90', box: ['b-box', '1.2', 'url(#b-paint)'], gradients: ['b-paint'], path: 'm1.2,4l10,0a12.3,24.6 37.5 0 1 20,20' },
    again: first
  })
})

test('saving an earlier canvas omits an unfinished path and temporary group dimming', async ({ page }) => {
  const result = await page.evaluate(() => {
    const a = window.makeCanvas('a', [160, 100])
    a.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100">
      <g class="layer"><title>Artwork</title>
        <g id="group"><rect width="20" height="20"/></g>
        <circle cx="90" cy="50" r="5"/>
        <rect id="neighbor" x="40" width="30" height="30" opacity="0.8"/>
      </g>
    </svg>`)
    const root = a.getSvgContent()
    const group = root.querySelector('#group')
    const circle = root.querySelector('circle')
    circle.style.setProperty('opacity', '0.6', 'important')
    a.setContext(group)
    a.setCurrentMode('path')
    a.pathActions.mouseDown({ target: group }, group, 10, 10)
    const draft = a.getDrawnPath()
    const neighbor = root.querySelector('#neighbor')
    const dimmed = neighbor.getAttribute('opacity')
    window.makeCanvas('b', [90, 60])
    const saved = new DOMParser().parseFromString(a.getSvgString(), 'image/svg+xml')
    return {
      opacity: saved.querySelector('#neighbor')?.getAttribute('opacity'),
      circleOpacity: saved.querySelector('circle')?.getAttribute('opacity'),
      savedStyle: saved.querySelector('circle').style.opacity,
      liveOpacity: Number(getComputedStyle(circle).opacity),
      pointerEvents: saved.querySelector('#neighbor').style.pointerEvents,
      paths: saved.querySelectorAll('path').length,
      editing: a.getCurrentGroup() === group && root.contains(draft) && a.getDrawnPath() === draft,
      dimmed: Number(dimmed) < 0.8 && neighbor.getAttribute('opacity') === dimmed
    }
  })
  expect(result).toEqual({ opacity: '0.8', circleOpacity: null, savedStyle: '0.6', liveOpacity: 0.198, pointerEvents: '', paths: 0, editing: true, dimmed: true })
})

test('saving a newer canvas keeps the selected path point on the first one', async ({ page }) => {
  const result = await page.evaluate(() => {
    const a = window.makeCanvas('a', [160, 100])
    a.setSvgString('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100"><path d="M10,10 L30,10"/></svg>')
    const path = a.getSvgContent().querySelector('path')
    a.pathActions.toEditMode(path)
    const edit = a.getPath_(path)
    edit.selectPt(1)
    const b = window.makeCanvas('b', [90, 60])
    const before = edit.selected_pts.slice()
    edit.selectPt(1)
    b.getSvgString()
    const attached = edit.selected_pts.slice()
    a.getSvgRoot().remove()
    const other = b.getSvgRoot().outerHTML
    b.getSvgString()
    return { before, attached, detached: edit.selected_pts, unchanged: b.getSvgRoot().outerHTML === other }
  })
  expect(result).toEqual({ before: [1], attached: [1], detached: [1], unchanged: true })
})

test('loading an earlier canvas keeps its references and history separate', async ({ page }) => {
  const result = await page.evaluate(() => {
    const drawing = (width, color) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="80">
      <defs><rect id="tile" width="30" height="30" fill="${color}"/></defs>
      <use href="#tile"/>
    </svg>`
    const a = window.makeCanvas('a', [160, 80])
    a.setSvgString(drawing(160, 'red'))
    a.selectOnly([a.getSvgContent().querySelector('use')], true)
    const b = window.makeCanvas('b', [90, 80])
    b.setSvgString(drawing(90, 'blue'))
    const tile = b.getSvgContent().querySelector('use')
    b.selectOnly([tile], true)
    const other = b.getSvgRoot().outerHTML
    const events = []
    a.bind('sourcechanged', () => events.push('a'))
    b.bind('sourcechanged', () => events.push('b'))
    const read = () => {
      const content = a.getSvgContent()
      const ref = a.getDataStorage().get(content.querySelector('use'), 'ref')
      return [
        a.getResolution().w, ref?.getAttribute('fill'), content.contains(ref) && a.getElement('tile') === ref,
        a.undoMgr.getUndoStackSize(), b.undoMgr.getUndoStackSize(),
        !a.getSelectedElements().length && b.getSelectedElements()[0] === tile && b.getSvgRoot().outerHTML === other
      ]
    }
    const loaded = a.setSvgString(drawing(230, 'green'))
    const changed = read()
    a.undoMgr.undo()
    const undone = read()
    a.undoMgr.redo()
    return { loaded, events, changed, undone, redone: read() }
  })
  const changed = [230, 'green', true, 2, 1, true]
  expect(result).toEqual({
    loaded: true, events: ['a'], changed, undone: [160, 'red', true, 1, 1, true], redone: changed
  })
})

test('linked gradients inherit stops only from their own drawing', async ({ page }) => {
  const result = await page.evaluate(() => {
    const a = window.makeCanvas('a', [160, 100])
    const b = window.makeCanvas('b', [160, 100])
    const draw = (canvas, color) => {
      canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100">
        <defs>
          <linearGradient id="base"><stop stop-color="${color}"/></linearGradient>
          <linearGradient id="middle" href="#base"/>
          <radialGradient id="paint" href="#middle"/>
        </defs>
        <rect width="100" height="50" fill="url(#paint)"/>
      </svg>`)
    }
    draw(a, '#ff0000')
    draw(b, '#0000ff')
    const read = canvas => {
      const radialGradient = canvas.getSvgContent().querySelector('radialGradient')
      const paint = new canvas.constructor.Paint({ radialGradient })
      return paint.radialGradient.querySelector('stop')?.getAttribute('stop-color') ?? null
    }
    const colors = [read(a), read(b)]
    const nested = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    nested.id = 'svgcontent'
    b.getSvgContent().querySelector('defs').append(nested)
    nested.append(b.getSvgContent().querySelector('radialGradient'))
    colors.push(read(b))
    b.getSvgContent().querySelector('#base').remove()
    return [...colors, read(b)]
  })
  expect(result).toEqual(['#ff0000', '#0000ff', '#0000ff', null])
})

test('opening a new document only resets the requested canvas', async ({ page }) => {
  const result = await page.evaluate(() => {
    const drawing = id => `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80">
      <path id="${id}" d="M10,10 L30,10"/>
    </svg>`
    const a = window.makeCanvas('a', [160, 80])
    a.setSvgString(drawing('old'))
    a.pathActions.toEditMode(a.getSvgContent().querySelector('path'))
    const b = window.makeCanvas('b', [90, 80])
    b.setSvgString(drawing('other'))
    b.pathActions.toEditMode(b.getSvgContent().querySelector('path'))
    const other = b.getSvgRoot().outerHTML
    const original = a.getSvgContent()
    const open = () => a.setSvgString(drawing('new'), { resetDocument: true })
    const convert = a.convertGradients
    a.convertGradients = () => { throw new Error('Failed to process the new drawing') }
    const failed = [open(), a.getSvgContent() === original, a.undoMgr.getUndoStackSize(), a.getCurrentMode()]
    a.convertGradients = convert
    const loaded = open()
    const cleared = a.getCurrentMode() === 'select' && !a.getSvgRoot().querySelector('#pathpointgrip_container')
    const read = () => [
      a.getSvgContent().querySelector('path')?.id || null,
      b.getCurrentMode(), b.getSvgRoot().outerHTML === other
    ]
    const changed = read()
    a.undoMgr.undo()
    const undone = read()
    a.undoMgr.redo()
    return { failed, loaded, cleared, changed, undone, redone: read() }
  })
  const changed = ['new', 'pathedit', true]
  expect(result).toEqual({
    failed: [false, true, 1, 'pathedit'],
    loaded: true,
    cleared: true,
    changed,
    undone: [null, 'pathedit', true],
    redone: changed
  })
})

test('percentage dimensions use the loading canvas’s precision without adding paths to the other canvas', async ({ page }) => {
  const result = await page.evaluate(() => {
    const a = window.makeCanvas('a', [160, 80])
    a.setSvgOption('round_digits', 3)
    const b = window.makeCanvas('b', [90, 80])
    b.setSvgOption('round_digits', 0)
    const other = b.getSvgRoot().outerHTML
    const loaded = a.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
      <rect width="20.375" height="10.5" transform="rotate(90 20 20)"/>
    </svg>`)
    return [loaded, a.getResolution(), b.getSvgRoot().outerHTML === other]
  })
  expect(result).toEqual([true, { w: 40, h: 20.375, zoom: 1 }, true])
})

test('import and its history belong to the requested canvas', async ({ page }) => {
  const result = await page.evaluate(() => {
    const a = window.makeCanvas('a', [160, 100])
    const b = window.makeCanvas('b', [90, 80])
    const other = b.getSvgRoot().outerHTML
    const read = () => [!!a.getSvgContent().querySelector('use'), !!a.getSvgContent().querySelector('symbol'),
      a.undoMgr.getUndoStackSize(), b.undoMgr.getUndoStackSize(), b.getSvgRoot().outerHTML === other]
    const xml = '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%"><rect width="40" height="20"/></svg>'
    const use = a.importSvgString(xml, false, false, true)
    const scale = Number(a.getImportIds(xml).xform.match(/scale\(([^)]+)\)/)[1])
    const selected = a.getSelectedElements()[0] === use && !b.getSelectedElements().length
    const imported = read()
    a.undoMgr.undo()
    const undone = read()
    a.undoMgr.redo()
    return [scale, selected, imported, undone, read()]
  })
  const imported = [true, true, 1, 0, true]
  expect(result).toEqual([100 / 3 / 160, true, imported, [false, false, 0, 0, true], imported])
})

for (const event of ['beforeClear', 'sourcechanged', 'afterClear']) {
  test('Open stays consistent when ' + event + ' throws', async ({ page }) => {
    const state = await page.evaluate(event => {
      const canvas = window.makeCanvas('a', [160, 100])
      const drawing = id => `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect id="${id}" width="40" height="20"/></svg>`
      canvas.setSvgString(drawing('old'))
      canvas.selectOnly([canvas.getSvgContent().querySelector('rect')])
      let destination = 'old'
      canvas.bind('afterClear', () => {
        destination = 'new'
        if (event === 'afterClear') throw new Error(event)
      })
      if (event !== 'afterClear') canvas.bind(event, () => { throw new Error(event) })
      const loaded = canvas.setSvgString(drawing('new'), { resetDocument: true })
      return [loaded, canvas.getSvgContent().querySelector('rect').id,
        canvas.getSelectedElements().map(el => el.id), destination]
    }, event)
    expect(state).toEqual(event === 'beforeClear' ? [false, 'old', ['old'], 'old'] : [true, 'new', [], 'new'])
  })
}

test('cycling forward and backward only changes the requested canvas', async ({ page }) => {
  const result = await page.evaluate(() => {
    const a = window.makeCanvas('a', [160, 100])
    const b = window.makeCanvas('b', [160, 100])
    const add = (canvas, id) => canvas.addSVGElementsFromJson({
      element: 'rect', attr: { id, width: 20, height: 10 }
    })
    const first = add(a, 'first')
    const second = add(a, 'second')
    const other = add(b, 'first')
    add(b, 'second')
    b.selectOnly([other], true)
    const events = []
    a.bind('selected', () => events.push('a'))
    b.bind('selected', () => events.push('b'))
    const steps = [true, true, true, false].map(next => {
      a.cycleElement(next)
      const selected = a.getSelectedElements()[0]
      return [selected === first, selected === second, b.getSelectedElements()[0] === other]
    })
    return { steps, events }
  })
  expect(result.steps).toEqual([[true, false, true], [false, true, true], [true, false, true], [false, true, true]])
  expect(result.events).toContain('a')
  expect(result.events).not.toContain('b')
})

test('selection and cut history stay with the owner of each shape', async ({ page }) => {
  const result = await page.evaluate(() => {
    const a = window.makeCanvas('a', [160, 100])
    const b = window.makeCanvas('b', [160, 100])
    const shape = (canvas, fill) => canvas.addSVGElementsFromJson({
      element: 'rect', attr: { id: 'same', width: 20, height: 10, fill }
    })
    const red = shape(a, 'red')
    const blue = shape(b, 'blue')
    b.selectOnly([blue], true)
    const other = b.getSvgRoot().outerHTML
    a.selectOnly([red], true)
    const selected = a.getSelectedElements()[0] === red && b.getSelectedElements()[0] === blue
    const read = () => [red.isConnected, b.getSvgRoot().outerHTML === other,
      b.getSelectedElements()[0] === blue, a.undoMgr.getUndoStackSize(), b.undoMgr.getUndoStackSize()]
    a.cutSelectedElements()
    const cut = read()
    a.undoMgr.undo()
    const undone = read()
    a.undoMgr.redo()
    return [selected, cut, undone, read()]
  })
  const cut = [false, true, true, 1, 0]
  expect(result).toEqual([true, cut, [true, true, true, 0, 0], cut])
})

test('paste targets the requested drawing and preserves the other selection', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const a = window.makeCanvas('a', [160, 100])
    const b = window.makeCanvas('b', [160, 100])
    const shape = (canvas, fill) => canvas.addSVGElementsFromJson({
      element: 'rect', attr: { id: 'same', width: 20, height: 10, fill }
    })
    const blue = shape(b, 'blue')
    const red = shape(a, 'red')
    b.selectOnly([blue], true)
    b.copySelectedElements()
    const other = b.getSvgRoot().outerHTML
    await a.pasteElements('point', 40, 30)
    const copy = a.getSelectedElements()[0]
    const read = () => [red.isConnected, copy?.isConnected, copy?.getAttribute('fill'),
      copy?.getAttribute('x'), copy?.getAttribute('y'), b.getSvgRoot().outerHTML === other,
      b.getSelectedElements()[0] === blue, a.undoMgr.getUndoStackSize(), b.undoMgr.getUndoStackSize()]
    const pasted = read()
    a.undoMgr.undo()
    const undone = !copy?.isConnected && red.isConnected && b.getSvgRoot().outerHTML === other
    a.undoMgr.redo()
    return [pasted, undone, read()]
  })
  const pasted = [true, true, 'blue', '30', '25', true, true, 1, 0]
  expect(result).toEqual([pasted, true, pasted])
})

for (const second of [false, true]) {
  test('the outline follows a moved clone ' + (second ? 'with a second canvas' : 'on a single canvas'), async ({ page }) => {
    const result = await page.evaluate(second => {
      const a = window.makeCanvas('a', [160, 100])
      const rect = a.addSVGElementsFromJson({ element: 'rect', attr: { id: 'same', width: 20, height: 10 } })
      a.selectOnly([rect], true)
      const b = second && window.makeCanvas('b', [160, 100])
      if (b) {
        const other = b.addSVGElementsFromJson({ element: 'rect', attr: { id: 'same', width: 30, height: 10 } })
        b.selectOnly([other], true)
      }
      const before = b && b.getSvgRoot().outerHTML
      a.cloneSelectedElements(20, 20)
      const copy = a.getSelectedElements()[0]
      const outline = a.selectorManager.selectorMap[copy.id].selectorRect
      const pos = () => [copy.getBoundingClientRect().x, outline.getBoundingClientRect().x]
      const [x, left] = pos()
      a.moveSelectedElements(15, 0)
      const [moved, resized] = pos()
      return [copy !== rect, x - rect.getBoundingClientRect().x, moved - x, resized - left,
        !b || b.getSvgRoot().outerHTML === before, a.undoMgr.getUndoStackSize()]
    }, second)
    expect(result).toEqual([true, 20, 15, 15, true, 2])
  })
}

for (const id of ['paint', 'paint(1)']) {
  test(`a shared clipboard keeps conflicting gradients in the destination drawing (${id})`, async ({ page }) => {
    const result = await page.evaluate(async id => {
      const a = window.makeCanvas('a', [160, 100])
      const b = window.makeCanvas('b', [160, 100])
      const paint = id === 'paint' ? 'url(#paint)' : 'url("#paint(1)")'
      const drawing = color => `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100">
        <defs><linearGradient id="${id}"><stop stop-color="${color}"/></linearGradient></defs>
        <rect id="same" width="20" height="10" fill='${paint}'/></svg>`
      a.setSvgString(drawing('red'))
      b.setSvgString(drawing('blue'))
      a.getElement('same').setAttribute('aria-label', paint)
      a.selectOnly([a.getElement('same')], true)
      a.copySelectedElements()
      const source = a.getSvgRoot().outerHTML
      await b.pasteElements('in_place')
      const copy = b.getSelectedElements()[0]
      const fill = copy?.getAttribute('fill')
      const gradient = b.getElement(fill?.match(/^url\("?#([^"]+?)"?\)$/)?.[1])
      const colors = () => [...b.getSvgContent().querySelectorAll('stop')].map(stop => stop.getAttribute('stop-color')).sort()
      const pasted = colors()
      b.undoMgr.undo()
      const undone = colors()
      b.undoMgr.redo()
      return [pasted, undone, colors(), gradient?.querySelector('stop').getAttribute('stop-color'),
        copy.getAttribute('aria-label') === paint, b.getElement('same').getAttribute('fill') === paint,
        a.getSvgRoot().outerHTML === source]
    }, id)
    expect(result).toEqual([['blue', 'red'], ['blue'], ['blue', 'red'], 'red', true, true, true])
  })
}

test('an offset paste moves the pattern in the destination drawing only', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const a = window.makeCanvas('a', [160, 100])
    const b = window.makeCanvas('b', [160, 100])
    const drawing = color => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="160" height="100">
      <defs><pattern id="tiles" patternUnits="${color === 'red' ? 'userSpaceOnUse' : 'objectBoundingBox'}" width="10" height="10"><rect width="5" height="5" fill="${color}"/></pattern>
      <pattern id="paint" xlink:href="#tiles"/></defs>
      <rect id="same" width="20" height="10" fill="url(#paint)"/></svg>`
    a.setSvgString(drawing('red'))
    b.setSvgString(drawing('blue'))
    const before = b.getSvgRoot().outerHTML
    a.selectOnly([a.getElement('same')], true)
    a.copySelectedElements()
    await a.pasteElements('point', 40, 30)
    const patterns = () => a.getSvgContent().querySelectorAll('pattern').length
    const pasted = patterns()
    a.undoMgr.undo()
    const undone = patterns()
    a.undoMgr.redo()
    return [pasted, undone, patterns(), b.getSvgRoot().outerHTML === before]
  })
  expect(result).toEqual([3, 2, 3, true])
})

test('rotation reads and updates only the requested selection and its grips', async ({ page }) => {
  const result = await page.evaluate(() => {
    const a = window.makeCanvas('a', [160, 100])
    const b = window.makeCanvas('b', [160, 100])
    const shape = canvas => canvas.addSVGElementsFromJson({
      element: 'rect', attr: { id: 'tile', x: 10, y: 10, width: 20, height: 10 }
    })
    const first = shape(a)
    const other = shape(b)
    other.setAttribute('transform', 'rotate(30 20 15)')
    b.selectOnly([other], true)
    const empty = a.getRotationAngle()
    a.selectOnly([first], true)
    const before = b.getSvgRoot().outerHTML
    const events = []
    a.bind('changed', () => events.push('a'))
    b.bind('changed', () => events.push('b'))
    const topCursor = canvas => canvas.getSvgRoot().querySelector('#selectorGrip_resize_n').style.cursor
    const cursors = [topCursor(a), topCursor(b)]
    a.setRotationAngle(90)
    cursors.push(topCursor(a), topCursor(b))
    const angles = [a.getRotationAngle(), a.getRotationAngle(first), b.getRotationAngle()]
    const radians = a.getRotationAngle(undefined, true)
    const history = [a.undoMgr.getUndoStackSize(), b.undoMgr.getUndoStackSize()]
    a.undoMgr.undo()
    const undone = a.getRotationAngle(first)
    a.undoMgr.redo()
    const unchanged = b.getSvgRoot().outerHTML === before
    return { empty, angles, cursors, radians, history, unchanged, events, undone, redone: a.getRotationAngle(first) }
  })
  expect(result.empty).toBe(0)
  expect(result.angles).toEqual([90, 90, 30])
  expect(result.cursors).toEqual(['n-resize', 'ne-resize', 'e-resize', 'ne-resize'])
  expect(result.radians).toBeCloseTo(Math.PI / 2)
  expect(result.history).toEqual([1, 0])
  expect(result.unchanged).toBe(true)
  expect(result.events).toEqual(['a', 'a', 'a'])
  expect([result.undone, result.redone]).toEqual([0, 90])
})

test('a move keeps percentage geometry relative to the canvas being edited', async ({ page }) => {
  const result = await page.evaluate(() => {
    const a = window.makeCanvas('a', [200, 100])
    const tile = a.addSVGElementsFromJson({
      element: 'rect', attr: { id: 'tile', x: '10%', y: '20%', width: '25%', height: '50%' }
    })
    const box = () => {
      const { x, y, width, height } = tile.getBBox()
      return [x, y, width, height].map(Math.round)
    }
    const before = box()
    const b = window.makeCanvas('b', [800, 300])
    a.selectOnly([tile], true)
    a.moveSelectedElements(10, 5)
    const moved = box()
    a.undoMgr.undo()
    const undone = box()
    a.undoMgr.redo()
    return [before, moved, undone, box(), b.undoMgr.getUndoStackSize()]
  })
  expect(result).toEqual([[20, 20, 50, 50], [30, 25, 50, 50], [20, 20, 50, 50], [30, 25, 50, 50], 0])
})

test('instance length helpers default to their own size, unit and precision', async ({ page }) => {
  const values = await page.evaluate(() => {
    const a = window.makeCanvas('a', [200, 100], 'in')
    a.setSvgOption('round_digits', 2)
    const b = window.makeCanvas('b', [800, 300])
    b.setSvgOption('round_digits', 0)
    const read = canvas => [canvas.convertToNum('x', '25%'), canvas.convertToNum('y', '50%'), canvas.convertUnit(120)]
    return [read(a), read(b), a.convertUnit(120, 'px'), a.convertUnit(120, 'in', 1), a.convertToNum('x', '25%', b)]
  })
  expect(values).toEqual([[50, 50, 1.25], [200, 150, 120], 120, 1.3, 200])
})

test('remapping positioned text converts span offsets in the same viewport as the parent', async ({ page }) => {
  const result = await page.evaluate(() => {
    const a = window.makeCanvas('a', [200, 100])
    a.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">
      <text x="10%" y="20%" font-size="10">A<tspan x="25%" y="50%">B<tspan x="40% 60%" y="70%">CD</tspan></tspan>
        <tspan font-size="8px">E</tspan><tspan font-size="150%">F</tspan>
      </text>
    </svg>`)
    const text = a.getSvgContent().querySelector('text')
    const [span, nested, fixed, relative] = text.querySelectorAll('tspan')
    window.makeCanvas('b', [800, 300])
    const matrix = a.getSvgRoot().createSVGMatrix().translate(10, 5).scale(2)
    a.remapElement(text, { x: 20, y: 20 }, matrix)
    const values = list => Array.from(list.baseVal, length => length.value)
    return [text, span, nested, fixed, relative].map(node => [values(node.x), values(node.y), getComputedStyle(node).fontSize])
  })
  expect(result).toEqual([
    [[50], [45], '20px'], [[110], [105], '20px'], [[170, 250], [145], '20px'],
    [[], [], '16px'], [[], [], '30px']
  ])
})

test('recalculating a selection writes the geometry and undo step to its own canvas', async ({ page }) => {
  const result = await page.evaluate(() => {
    const a = window.makeCanvas('a', [160, 100])
    const b = window.makeCanvas('b', [160, 100])
    const start = canvas => {
      const rect = canvas.addSVGElementsFromJson({
        element: 'rect', attr: { id: 'tile', x: 10, y: 10, width: 20, height: 10 }
      })
      canvas.selectOnly([rect], true)
      rect.setAttribute('transform', 'translate(15,0)')
      return rect
    }
    const first = start(a)
    start(b)
    const before = b.getSvgRoot().outerHTML
    const x = () => first.getAttribute('x')
    a.recalculateAllSelectedDimensions()
    const moved = x()
    const history = [a.undoMgr.getUndoStackSize(), b.undoMgr.getUndoStackSize()]
    a.undoMgr.undo()
    const undone = x()
    a.undoMgr.redo()
    return [moved, undone, x(), history, b.getSvgRoot().outerHTML === before]
  })
  expect(result).toEqual(['25', '10', '25', [1, 0], true])
})

test('ungrouping a selection changes only its own canvas, linked copies and undo history', async ({ page }) => {
  const state = await page.evaluate(() => {
    const start = (id, x) => {
      const canvas = window.makeCanvas(id, [300, 180])
      canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="180">
        <g class="layer"><title>Layer 1</title>
          <g id="target" transform="translate(${x} 0)"><rect id="shape" width="20" height="10"/></g>
          <use href="#shape" id="copy" x="100" y="10"/>
        </g></svg>`)
      canvas.undoMgr.resetUndoStack()
      canvas.selectOnly([canvas.getElement('target')], true)
      return canvas
    }
    const a = start('a', 15)
    const b = start('b', 35)
    const other = b.getSvgRoot().outerHTML
    const snapshot = () => {
      const root = a.getSvgContent()
      return [Boolean(root.querySelector('#target')), root.querySelector('#shape').x.baseVal.value,
        root.querySelector('#copy').x.baseVal.value, a.getSelectedElements()[0]?.id]
    }
    a.ungroupSelectedElement()
    const after = snapshot()
    const history = [a.undoMgr.getUndoStackSize(), b.undoMgr.getUndoStackSize()]
    a.undoMgr.undo()
    const undo = snapshot().slice(0, 3)
    a.undoMgr.redo()
    return { after, history, undo, redo: snapshot().slice(0, 3), other: b.getSvgRoot().outerHTML === other }
  })
  expect(state).toEqual({
    after: [false, 15, 85, 'shape'],
    history: [1, 0],
    undo: [true, 0, 100],
    redo: [false, 15, 85],
    other: true
  })
})

test('ungrouping an explicit group takes the filter from the right drawing', async ({ page }) => {
  const result = await page.evaluate(() => {
    const start = (id, blur) => {
      const canvas = window.makeCanvas(id, [160, 100])
      canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100">
        <defs><filter id="soft"><feGaussianBlur stdDeviation="${blur}"/></filter></defs>
        <g class="layer"><title>Layer 1</title>
          <g id="target" filter="url(#soft)"><rect id="shape" width="40" height="20"/></g>
        </g></svg>`)
      canvas.undoMgr.resetUndoStack()
      return canvas
    }
    const a = start('a', 3)
    const b = start('b', 7)
    const other = b.getSvgRoot().outerHTML
    const filters = () => [...a.getSvgContent().querySelectorAll('feGaussianBlur')].map(
      node => node.getAttribute('stdDeviation')
    )
    a.ungroupSelectedElement(a.getElement('target'))
    const after = filters()
    a.undoMgr.undo()
    const undo = filters()
    a.undoMgr.redo()
    return [after, undo, filters(), b.getSvgRoot().outerHTML === other, b.undoMgr.getUndoStackSize()]
  })
  expect(result).toEqual([['3', '3'], ['3'], ['3', '3'], true, 0])
})

test('flip, resize and path editing follow the drawing even with identical IDs', async ({ page }) => {
  const state = await page.evaluate(() => {
    const a = window.makeCanvas('a', [160, 100])
    const b = window.makeCanvas('b', [160, 100])
    const add = (canvas, w) => canvas.addSVGElementsFromJson({ element: 'rect', attr: { id: 'tile', width: w, height: 10 } })
    const red = add(a, 20)
    const blue = add(b, 15)
    b.selectOnly([blue], true)
    a.selectOnly([red], true)
    a.setSelectedElementSize(50, 25)
    const sizes = [red.getAttribute('width'), blue.getAttribute('width')]
    const triangle = (owner, length) => owner.addSVGElementsFromJson({ element: 'path', attr: { id: 'shared', d: `M0 0L${length} 0L0 20Z` } })
    const first = triangle(a, 30)
    const second = triangle(b, 10)
    b.selectOnly([second], true)
    a.selectOnly([first], true)
    const before = second.getAttribute('d')
    const other = b.getPath_(second)
    const path = a.getPath_(first)
    a.flipSelectedElements(-1, 1)
    const flipped = first.getAttribute('d') !== 'M0 0L30 0L0 20Z' || !!first.getAttribute('transform')
    a.cutSelectedElements()
    return [sizes, flipped, second.getAttribute('d') === before, path !== other,
      b.getPath_(second) === other, a.getPath_(first) !== path, b.undoMgr.getUndoStackSize()]
  })
  expect(state).toEqual([['50', '15'], true, true, true, true, true, 0])
})

for (const type of ['g', 'a']) {
  test(`grouping into <${type}> uses the requested canvas and its history`, async ({ page }) => {
    const result = await page.evaluate(type => {
      const a = window.makeCanvas('a', [160, 100])
      const b = window.makeCanvas('b', [160, 100])
      const shape = (canvas, id) => canvas.addSVGElementsFromJson({
        element: 'rect', attr: { id, width: 20, height: 10 }
      })
      const first = shape(a, 'same')
      const second = shape(a, 'second')
      const other = shape(b, 'same')
      const layer = first.parentNode
      a.selectOnly([first, second], true)
      b.selectOnly([other], true)
      const before = b.getSvgRoot().outerHTML
      if (type === 'a') a.makeHyperlink('https://example.org/')
      else a.groupSelectedElements()
      const group = a.getSelectedElements()[0]
      const read = () => [first.parentNode === group && second.parentNode === group && group.parentNode === layer,
        b.getSvgRoot().outerHTML === before, b.getSelectedElements()[0] === other,
        a.undoMgr.getUndoStackSize(), b.undoMgr.getUndoStackSize()]
      const grouped = read()
      a.undoMgr.undo()
      const undone = [first.parentNode === layer, second.parentNode === layer, ...read()]
      a.undoMgr.redo()
      return [group.localName, grouped, undone, read()]
    }, type)
    const grouped = [true, true, true, 1, 0]
    expect(result).toEqual([type, grouped, [true, true, false, true, true, 0, 0], grouped])
  })
}

test('stacking overlapping shapes stays in the requested drawing', async ({ page }) => {
  const result = await page.evaluate(() => {
    const a = window.makeCanvas('a', [160, 100])
    const b = window.makeCanvas('b', [160, 100])
    const setup = canvas => {
      const shapes = ['first', 'middle', 'last'].map(id => canvas.addSVGElementsFromJson({
        element: 'rect', attr: { id, width: 20, height: 10 }
      }))
      canvas.selectOnly([shapes[1]], true)
    }
    setup(a)
    setup(b)
    const before = b.getSvgRoot().outerHTML
    const order = () => [...a.getSvgContent().querySelectorAll('rect')].map(el => el.id)
    a.moveUpDownSelected('Up')
    const raised = order()
    a.moveToBottomSelectedElement()
    const bottom = order()
    a.moveToTopSelectedElement()
    const top = order()
    a.moveUpDownSelected('Down')
    const lowered = order()
    const history = [a.undoMgr.getUndoStackSize(), b.undoMgr.getUndoStackSize()]
    a.undoMgr.undo()
    return [raised, bottom, top, lowered, history, order(), b.getSvgRoot().outerHTML === before]
  })
  const top = ['first', 'last', 'middle']
  expect(result).toEqual([top, ['middle', 'first', 'last'], top, ['first', 'middle', 'last'], [4, 0], top, true])
})

test('stacking finds shapes crossing a line even with zero width or height', async ({ page }) => {
  const orders = await page.evaluate(() => {
    const a = window.makeCanvas('a', [160, 100])
    window.makeCanvas('b', [160, 100])
    return [[10, 20], [20, 10]].map(([x2, y2]) => {
      a.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100">
        <line id="line" x1="10" y1="10" x2="${x2}" y2="${y2}" stroke="none"/>
        <rect id="inside" width="30" height="30"/>
        <rect id="outside" x="40" width="30" height="30"/></svg>`)
      const order = () => [...a.getSvgContent().querySelectorAll('line, rect')].map(el => el.id)
      a.selectOnly([a.getElement('line')], true)
      a.moveUpDownSelected('Up')
      const raised = order()
      a.moveUpDownSelected('Down')
      return [raised, order()]
    })
  })
  for (const [raised, lowered] of orders) {
    expect(raised).toEqual(['inside', 'line', 'outside'])
    expect(lowered).toEqual(['line', 'inside', 'outside'])
  }
})

test('reading and editing a label only changes its own drawing and history', async ({ page }) => {
  const result = await page.evaluate(() => {
    const make = (id) => {
      const canvas = window.makeCanvas(id, [160, 80])
      canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80">
        <text id="label" x="10" y="20">${id}</text>
      </svg>`)
      canvas.selectOnly([canvas.getSvgContent().querySelector('#label')])
      canvas.undoMgr.resetUndoStack()
      return canvas
    }
    const a = make('a')
    const b = make('b')
    const before = [a.getText(), b.getText()]
    a.setTextContent('New\nlabel')
    const edited = [a.getText(), b.getText(), a.undoMgr.getUndoStackSize(), b.undoMgr.getUndoStackSize()]
    a.undoMgr.undo()
    const undone = a.getSvgContent().querySelector('#label').textContent
    a.undoMgr.redo()
    const reopened = [a, b].map(canvas => {
      canvas.setSvgString(canvas.getSvgString(), { resetDocument: true })
      canvas.selectOnly([canvas.getSvgContent().querySelector('#label')])
      return canvas.getText()
    })
    return { before, edited, undone, reopened }
  })
  expect(result).toEqual({
    before: ['a', 'b'],
    edited: ['New\nlabel', 'b', 1, 0],
    undone: 'a',
    reopened: ['New\nlabel', 'b']
  })
})

test('attribute changes and local references stay on the requested canvas', async ({ page }) => {
  const result = await page.evaluate(() => {
    const make = (id) => {
      const canvas = window.makeCanvas(id, [160, 80])
      canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80">
        <rect id="box" width="20" height="20" fill="red"/>
        <use href="#box" x="40"/>
      </svg>`)
      canvas.selectOnly([canvas.getSvgContent().querySelector('rect')])
      canvas.undoMgr.resetUndoStack()
      return canvas
    }
    const a = make('a')
    const b = make('b')
    const read = canvas => {
      const content = canvas.getSvgContent()
      const box = content.querySelector('rect')
      return [box.id, box.getAttribute('fill'), canvas.getHref(content.querySelector('use')), canvas.undoMgr.getUndoStackSize()]
    }
    a.changeSelectedAttributeNoUndo('fill', 'blue')
    a.changeSelectedAttribute('id', 'renamed')
    const edited = [read(a), read(b)]
    a.undoMgr.undo()
    const undone = [read(a), read(b)]
    a.undoMgr.redo()
    return { edited, undone, redone: [read(a), read(b)] }
  })
  const other = ['box', 'red', '#box', 0]
  const edited = [['renamed', 'blue', '#renamed', 1], other]
  expect(result).toEqual({ edited, undone: [['box', 'blue', '#box', 0], other], redone: edited })
})

test('text formatting only updates the requested canvas and its history', async ({ page }) => {
  const result = await page.evaluate(() => {
    const make = id => {
      const canvas = window.makeCanvas(id, [160, 80])
      canvas.setSvgString('<svg xmlns="http://www.w3.org/2000/svg"><text x="10" y="20" font-size="12">abc</text></svg>')
      canvas.selectOnly([canvas.getSvgContent().querySelector('text')])
      canvas.undoMgr.resetUndoStack()
      return canvas
    }
    const a = make('a')
    const b = make('b')
    const read = canvas => {
      const label = canvas.getSvgContent().querySelector('text')
      return [label.getAttribute('font-size'), canvas.getBold(), canvas.hasTextDecoration('underline'), canvas.undoMgr.getUndoStackSize()]
    }
    const initialSizeB = b.getFontSize()
    a.setFontSize(24)
    a.setBold(true)
    a.addTextDecoration('underline')
    const styled = [read(a), read(b)]
    const sizes = [a.getFontSize(), b.getFontSize() === initialSizeB]
    for (let i = 0; i < 3; i++) a.undoMgr.undo()
    return { styled, sizes, restored: [a, b].map(canvas => canvas.getSvgContent().querySelector('text').getAttribute('font-size')) }
  })
  expect(result).toEqual({
    styled: [['24', true, true, 3], ['12', false, false, 0]],
    sizes: [24, true],
    restored: ['12', '12']
  })
})

test('creating another canvas mid-edit keeps the cursor and typing history in the first one', async ({ page }) => {
  const result = await page.evaluate(() => {
    const a = window.makeCanvas('a', [160, 80])
    a.setSvgString('<svg xmlns="http://www.w3.org/2000/svg"><text x="10" y="20">a</text></svg>')
    const label = a.getSvgContent().querySelector('text')
    a.selectOnly([label])
    a.undoMgr.resetUndoStack()
    const input = document.createElement('textarea')
    document.body.append(input)
    input.value = 'a'
    a.textActions.setInputElem(input)
    a.textActions.select(label, 10, 20)
    const b = window.makeCanvas('b', [160, 80])
    b.textActions.setInputElem(document.createElement('textarea'))
    const history = () => [a.undoMgr.getUndoStackSize(), b.undoMgr.getUndoStackSize()]
    const cursor = canvas => canvas.getSvgRoot().querySelector('#text_cursor')
    const x = cursor(a).getAttribute('x1')
    for (const value of ['ab', 'abc']) {
      input.value = value
      a.setTextContent(value)
    }
    const typing = [a.getText(), a.getCurrentMode(), ...history()]
    const moved = cursor(a).getAttribute('x1') !== x && !cursor(b)
    a.textActions.toSelectMode()
    const done = [a.getCurrentMode(), ...history()]
    a.undoMgr.undo()
    return { typing, moved, done, undone: label.textContent }
  })
  expect(result).toEqual({ typing: ['abc', 'textedit', 0, 0], moved: true, done: ['select', 1, 0], undone: 'a' })
})

test('segment type, blur and gradient edits keep resource IDs and path edits on the requested canvas', async ({ page }) => {
  const result = await page.evaluate(() => {
    const a = window.makeCanvas('a', [160, 80])
    const b = window.makeCanvas('b', [160, 80])
    a.setSvgString('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80"><path id="p-a" d="M10,10 L30,10 L30,30"/><rect id="same" x="10" y="40" width="20" height="20"/></svg>')
    b.setSvgString('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80"><path id="p-b" d="M10,10 L30,10 L30,30"/><rect id="same" x="10" y="40" width="20" height="20"/></svg>')
    a.undoMgr.resetUndoStack()
    b.undoMgr.resetUndoStack()

    const pathA = a.getSvgContent().querySelector('path')
    const pathB = b.getSvgContent().querySelector('path')
    b.pathActions.toEditMode(pathB)
    b.getPath_(pathB).selectPt(1)
    a.setSegType(6)
    const afterWrongCanvas = [
      pathB.pathSegList.getItem(1).pathSegType,
      pathA.pathSegList.getItem(1).pathSegType,
      a.undoMgr.getUndoStackSize(),
      b.undoMgr.getUndoStackSize()
    ]
    b.setSegType(6)
    const afterRightCanvas = [
      pathB.pathSegList.getItem(1).pathSegType,
      pathA.pathSegList.getItem(1).pathSegType,
      b.undoMgr.getUndoStackSize()
    ]
    b.undoMgr.undo()
    const afterUndoPath = pathB.pathSegList.getItem(1).pathSegType

    a.pathActions.toEditMode(pathA)
    a.getPath_(pathA).selectPt(1)
    a.setSegType(6)
    const afterFirstCanvasSeg = [
      pathA.pathSegList.getItem(1).pathSegType,
      pathB.pathSegList.getItem(1).pathSegType,
      a.undoMgr.getUndoStackSize(),
      b.undoMgr.getUndoStackSize()
    ]
    a.undoMgr.undo()
    const afterUndoFirstCanvas = [
      pathA.pathSegList.getItem(1).pathSegType,
      a.undoMgr.getUndoStackSize(),
      b.undoMgr.getUndoStackSize()
    ]

    const rectA = a.getSvgContent().querySelector('rect')
    const rectB = b.getSvgContent().querySelector('rect')
    a.selectOnly([rectA], true)
    b.selectOnly([rectB], true)
    a.setBlur(4, true)
    b.setBlur(1, true)
    const filterA = a.getRefElem(rectA.getAttribute('filter'))
    const filterB = b.getRefElem(rectB.getAttribute('filter'))

    const makeGrad = (canvas, color) => {
      const grad = document.createElementNS(canvas.NS.SVG, 'linearGradient')
      const stop = document.createElementNS(canvas.NS.SVG, 'stop')
      stop.setAttribute('offset', '0')
      stop.setAttribute('stop-color', color)
      grad.append(stop)
      return grad
    }
    a.setPaint('fill', { type: 'linearGradient', linearGradient: makeGrad(a, '#123456'), alpha: 100 })
    b.setPaint('fill', { type: 'linearGradient', linearGradient: makeGrad(b, '#654321'), alpha: 100 })
    const gradA = a.getSvgContent().querySelector('defs linearGradient')
    const gradB = b.getSvgContent().querySelector('defs linearGradient')

    return {
      afterWrongCanvas,
      afterRightCanvas,
      afterUndoPath,
      afterFirstCanvasSeg,
      afterUndoFirstCanvas,
      distinctFilters: Boolean(filterA && filterB && filterA.id !== filterB.id),
      blurValues: [a.getBlur(rectA), b.getBlur(rectB)],
      distinctGradients: Boolean(gradA && gradB && gradA.id !== gradB.id),
      fills: [rectA.getAttribute('fill'), rectB.getAttribute('fill')],
      gradRefs: [`url(#${gradA.id})`, `url(#${gradB.id})`]
    }
  })
  expect(result.afterWrongCanvas).toEqual([4, 4, 0, 0])
  expect(result.afterRightCanvas).toEqual([6, 4, 1])
  expect(result.afterUndoPath).toBe(4)
  expect(result.afterFirstCanvasSeg).toEqual([6, 4, 1, 0])
  expect(result.afterUndoFirstCanvas).toEqual([4, 0, 0])
  expect(result.distinctFilters).toBe(true)
  expect(result.blurValues).toEqual(['4', '1'])
  expect(result.distinctGradients).toBe(true)
  expect(result.fills).toEqual(result.gradRefs)
})

test('dragging in either canvas draws in that canvas and records its own undo step', async ({ page }) => {
  const origins = await page.evaluate(() => {
    window.drawings = ['a', 'b'].map(id => {
      const canvas = window.makeCanvas(id, [200, 160])
      canvas.updateCanvas(200, 160)
      Object.assign(canvas.getCurConfig(), { gridSnapping: true, snappingStep: id === 'a' ? 10 : 5 })
      canvas.setMode('rect')
      return canvas
    })
    return window.drawings.map(canvas => {
      const { e, f } = canvas.getSvgContent().querySelector('g').getScreenCTM()
      return [e, f]
    })
  })
  const shapes = () => page.evaluate(() => window.drawings.map(canvas =>
    [...canvas.getSvgContent().querySelectorAll('rect')].map(rect =>
      ['x', 'y', 'width', 'height'].map(name => Number(rect.getAttribute(name))))
  ))
  const drag = async (index, x, y, dx, dy) => {
    const [left, top] = origins[index]
    await page.mouse.move(left + x, top + y)
    await page.mouse.down()
    await page.mouse.move(left + x + dx, top + y + dy, { steps: 3 })
    await page.mouse.up()
  }
  await drag(0, 24, 34, 50, 40)
  expect(await shapes()).toEqual([[[20, 30, 50, 40]], []])
  await drag(1, 64, 34, 54, 44)
  expect(await shapes()).toEqual([[[20, 30, 50, 40]], [[65, 35, 55, 45]]])
  await page.evaluate(() => window.drawings[0].setMode('select'))
  await drag(0, 40, 50, 54, 44)
  expect(await shapes()).toEqual([[[70, 70, 50, 40]], [[65, 35, 55, 45]]])
  await page.evaluate(() => window.drawings[0].undoMgr.undo())
  expect(await shapes()).toEqual([[[20, 30, 50, 40]], [[65, 35, 55, 45]]])
  await page.evaluate(() => window.drawings[0].undoMgr.undo())
  expect(await shapes()).toEqual([[], [[65, 35, 55, 45]]])
})

for (const order of [['a', 'b'], ['b', 'a']]) {
  test(`root ID styles stay in their own canvas when ${order[0]} loads first`, async ({ page }) => {
    const { colors, saved } = await page.evaluate(order => {
      const drawings = { a: ['south', 'green'], b: ['north', 'blue'] }
      const canvases = {}
      for (const id of ['a', 'b']) canvases[id] = window.makeCanvas(id, [160, 100])
      for (const id of order) {
        const [rootId, color] = drawings[id]
        canvases[id].setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" id="${rootId}" width="160" height="100">
          <style>#${rootId} .edge { stroke: ${color} }</style>
          <path class="edge" d="M10 20H90"/>
        </svg>`)
      }
      const stroke = canvas => getComputedStyle(canvas.getSvgContent().querySelector('.edge')).stroke
      return {
        colors: [stroke(canvases.a), stroke(canvases.b)],
        saved: [canvases.a.getSvgString(), canvases.b.getSvgString()]
      }
    }, order)
    const expected = ['rgb(0, 128, 0)', 'rgb(0, 0, 255)']
    expect(colors).toEqual(expected)

    for (const [i, rootId] of ['south', 'north'].entries()) {
      expect(saved[i]).toContain(`<style>#${rootId} .edge {`)
      expect(saved[i]).not.toContain('svgcontent')
      await page.setContent(saved[i])
      await expect(page.locator(`svg#${rootId} .edge`)).toHaveCSS('stroke', expected[i])
    }
  })
}

test('canvases with the same root ID keep their own styles and copy, export and save the original ones', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const css = color => `#chart .edge { stroke: ${color} } .unused:not(#chart) { fill: red }
      :is(#chart, .print) .dot { fill: ${color} }
      [id="chart"] .node { fill: red } .${color} .node { fill: ${color} }
      #chart { .label { fill: ${color} } }`
    const open = (canvas, color) => canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" id="chart" width="160" height="100">
      <g class="${color}"><style>${css(color)}</style>
        <path class="edge" d="M10 20H90"/><circle class="dot" r="5"/><rect class="node" width="9" height="9"/><text class="label">A</text>
      </g>
    </svg>`)
    const a = window.makeCanvas('a', [160, 100])
    const b = window.makeCanvas('b', [160, 100])
    const paint = () => [a, b].map(canvas => {
      const style = name => getComputedStyle([...canvas.getSvgContent().querySelectorAll(name)].pop())
      return [...new Set([style('.edge').stroke, ...['.dot', '.node', '.label'].map(name => style(name).fill)])]
    })
    open(a, 'green')
    open(b, 'blue')
    const opened = paint()
    open(a, 'teal')
    const replaced = paint()
    a.undoMgr.undo()
    const undone = paint()
    a.undoMgr.redo()
    const redone = paint()

    const art = a.getSvgContent().querySelector('.teal')
    a.selectOnly([art])
    a.copySelectedElements()
    const png = await a.rasterExport('PNG')
    URL.revokeObjectURL(png.bloburl)
    const outputs = [a.getClipboardData(), png.svg, a.getSvgFragment([art]), a.getSvgString()]
    await a.pasteElements('in_place')
    const pasted = paint()
    const source = a.getSvgString()
    const styles = [...new DOMParser().parseFromString(source, 'image/svg+xml').querySelectorAll('style')]
    a.clear()
    return {
      opened,
      replaced,
      undone,
      redone,
      pasted,
      internal: [...outputs, source].map(text => /svgcontent|root-scope/.test(text)),
      styles: styles.map(style => style.textContent === css('teal')),
      cleared: a.getSvgString().includes('chart'),
      other: getComputedStyle(b.getSvgContent().querySelector('.edge')).stroke
    }
  })
  const [green, teal, blue] = [['rgb(0, 128, 0)'], ['rgb(0, 128, 128)'], ['rgb(0, 0, 255)']]
  expect(result).toEqual({
    opened: [green, blue],
    replaced: [teal, blue],
    undone: [green, blue],
    redone: [teal, blue],
    pasted: [teal, blue],
    internal: [false, false, false, false, false],
    styles: [true, true],
    cleared: false,
    other: blue[0]
  })
})
