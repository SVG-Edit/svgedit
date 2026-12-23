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
      pointerEvents: saved.querySelector('#neighbor').style.pointerEvents,
      paths: saved.querySelectorAll('path').length,
      editing: a.getCurrentGroup() === group && root.contains(draft) && a.getDrawnPath() === draft,
      dimmed: Number(dimmed) < 0.8 && neighbor.getAttribute('opacity') === dimmed
    }
  })
  expect(result).toEqual({ opacity: '0.8', circleOpacity: null, pointerEvents: '', paths: 0, editing: true, dimmed: true })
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
