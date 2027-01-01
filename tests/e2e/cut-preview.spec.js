import { test, expect } from './fixtures.js'
import { openMainMenu, setSvgSource } from './helpers.js'

async function open (page) {
  await openMainMenu(page)
  await page.locator('#tool_cut_preview').click()
  await expect(page.getByRole('dialog', { name: 'Check for cutting' })).toBeVisible()
}

test.beforeEach(async ({ page }) => {
  await page.goto('/index.html?extensions=ext-cut-preview&lang=en&storagePrompt=false')
  await page.locator('#tool_cut_preview').waitFor({ state: 'attached' })
})

test('locate open ends and reversed edges across layers without changing the drawing', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="20 10 192 96">
    <g class="layer"><title>Body</title>
      <rect id="plate" x="30" y="30" width="80" height="30"/>
      <path id="wing" d="M40 70l20 0v5z M70 70q10 10 20 0"/>
    </g>
    <g class="layer"><title>Detail</title>
      <g transform="translate(30 30) scale(2)"><line id="edge" x1="40" y1="0" x2="0" y2="0"/></g>
    </g>
  </svg>`)
  const state = () => page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    return [canvas.getSvgContent().outerHTML, canvas.getSelectedElements().filter(Boolean).map(el => el.id), canvas.undoMgr.getUndoStackSize()]
  })
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly([canvas.getElement('edge')], true)
  })
  const before = await state()
  await open(page)
  const dialog = page.locator('dialog[open]')
  await expect(dialog.locator('output')).toHaveText('50.8 × 25.4 mm')
  await dialog.getByRole('spinbutton').fill('100')
  await expect(dialog.locator('output')).toHaveText('100 × 50 mm')
  await expect(dialog.locator('path')).toHaveCount(3)
  const duplicate = dialog.getByText('Repeated straight segment · Body / plate')
  await duplicate.click()
  await expect(dialog.locator('circle')).toHaveCount(2)
  await dialog.getByLabel('Detail').uncheck()
  await expect(dialog.locator('path')).toHaveCount(2)
  await expect(duplicate).toHaveCount(0)
  await expect(dialog.locator('#warnings button')).toHaveCount(1)
  await dialog.getByText('Open contour · Body / wing').click()
  await expect(dialog.locator('circle').first()).toHaveAttribute('cx', '70')
  await expect(dialog.locator('circle').last()).toHaveAttribute('cx', '90')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  expect(await state()).toEqual(before)
})

test('rechecks the current shapes when reopened and flags invalid paint and unsupported text', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <g class="layer"><title>Cut</title><path id="arc" d="M10 10a10 10 0 0 1 20 0Z"/><text x="15" y="50">A</text></g>
  </svg>`)
  await page.locator('#arc').evaluate(el => el.setAttribute('opacity', 'NaN'))
  await open(page)
  const dialog = page.locator('dialog[open]')
  await expect(dialog.getByText(/Invalid geometry/)).toBeVisible()
  await expect(dialog.getByText(/Convert to paths/)).toBeVisible()
  await dialog.locator('#close').click()
  await expect(dialog).toHaveCount(0)
  await page.locator('#arc').evaluate(el => {
    el.removeAttribute('opacity')
    el.parentNode.querySelector('text').remove()
  })
  // Exercise the same command again after the first dialog has been disposed.
  await page.locator('#tool_cut_preview').evaluate(item => item.click())
  await expect(dialog.locator('#warnings')).toHaveText('No warnings for the checked contours.')
})

test('round shapes and compound curves stay closed, hidden layers stay excluded', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="120">
    <g class="layer"><title>Parts</title>
      <rect x="5" y="5" width="45" height="30" rx="8"/>
      <circle cx="100" cy="30" r="12"/><ellipse cx="120" cy="80" rx="25" ry="10"/>
      <polygon points="10,80 20,50 30,80"/>
      <path d="M160 10 c20 0 20 20 0 20s-20 -20 0 -20 M160 60h20v20h-20z"/>
    </g>
    <g class="layer" display="none"><title>Notes</title><line x2="90" y2="100"/></g>
  </svg>`)
  await page.evaluate(() => { window.svgEditor.configObj.curConfig.dynamicOutput = true })
  await open(page)
  const dialog = page.locator('dialog[open]')
  await expect(dialog.getByLabel('Notes')).toBeDisabled()
  await expect(dialog.locator('path')).toHaveCount(5)
  await expect(dialog.locator('#warnings button')).toHaveCount(0)
  await expect(dialog.locator('output')).toHaveText('Set a reference width to check the scale.')
  await dialog.getByRole('spinbutton').fill('110')
  await expect(dialog.locator('output')).toHaveText('110 × 60 mm')
  await dialog.getByLabel('Parts').uncheck()
  await expect(dialog.locator('path')).toHaveCount(0)
  await expect(dialog.locator('#warnings')).toHaveText('Choose a visible layer with supported shapes.')
})

test('checks each contour at drawing scale and retires the preview on document replacement', async ({ page }) => {
  await setSvgSource(page, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="20 10 192 96"><rect id="part" x="25" y="20" width="40" height="10"/></svg>')
  await page.evaluate(() => {
    const editor = window.svgEditor
    editor.svgCanvas.setZoom(2)
    editor.updateCanvas(true)
    editor.svgCanvas.getSvgContent().setAttribute('viewBox', '20 10 384 192')
    const rect = editor.svgCanvas.getElement('part')
    rect.style.transform = 'translate(12px, 15px)'
    const malformed = document.createElementNS(rect.namespaceURI, 'path')
    malformed.id = 'broken'
    malformed.setAttribute('d', 'M10 10 L')
    rect.after(malformed)
  })
  await page.locator('#tool_cut_preview').evaluate(item => {
    item.click()
    item.click()
  })
  const dialog = page.locator('dialog[open]')
  await expect(dialog).toHaveCount(1)
  await expect(dialog.locator('output')).toHaveText('50.8 × 25.4 mm')
  await expect(dialog.locator('svg > rect')).toHaveAttribute('width', '384')
  await expect(dialog.locator('path')).toHaveCount(1)
  expect(await dialog.locator('path').evaluate(el => el.transform.baseVal.getItem(0).matrix.e)).toBe(12)
  await expect(dialog.locator('#warnings')).toContainText('broken')
  await page.evaluate(() => window.svgEditor.svgCanvas.setSvgString('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"/>'))
  await expect(dialog).toHaveCount(0)
})

test('an editor with no optional tools leaves the cutting check out of the menu', async ({ page }) => {
  await page.goto('/index.html?storagePrompt=false')
  await page.waitForFunction(() => window.svgEditor?.isReady)
  await expect(page.locator('#tool_cut_preview')).toHaveCount(0)
})

for (const [name, transform, x = 80, y = 20] of [
  ['fill-box', 'class="turn"'],
  ['content-box', 'class="turn content"'],
  ['stroke-box', 'class="turn stroke" stroke="black" stroke-width="4"'],
  ['border-box', 'class="turn border" stroke="black" stroke-width="4"'],
  // The stroke starts at (58, 38). Rotating about that corner moves the left edge to y = 40.
  ['stroke-box at top left', 'class="turn stroke corner" stroke="black" stroke-width="4"', 16, 40],
  ['SVG rotation', 'transform="rotate(90 100 60)"']
]) {
  test(`preview finds the shared edge of an offset rectangle with ${name}`, async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
      <style>
        .turn { transform-box: fill-box; transform-origin: center; transform: rotate(90deg) }
        .content { transform-box: content-box }
        .stroke { transform-box: stroke-box }
        .border { transform-box: border-box }
        .corner { transform-origin: 0 0 }
      </style>
      <g class="layer"><title>Plate</title>
        <rect ${transform} x="60" y="40" width="80" height="40"/>
        <line id="edge" x1="${x}" y1="${y}" x2="${x + 40}" y2="${y}" stroke="black"/>
      </g>
    </svg>`)
    await open(page)
    const dialog = page.locator('dialog[open]')
    const duplicate = dialog.getByText('Repeated straight segment · Plate / edge')
    await expect(duplicate).toBeVisible()
    await duplicate.click()
    const points = await dialog.locator('circle').evaluateAll(nodes => nodes.map(node => [node.cx.baseVal.value, node.cy.baseVal.value]))
    expect(points).toEqual([[x, y], [x + 40, y]])
  })
}

for (const [name, rules, start, end, zoom = 2] of [
  ['rotation on a shape', '#part { rotate: 90deg; translate: 100px 0 }', [80, 10], [80, 50]],
  ['scale on a group', '#parts { scale: 2 1; transform: translate(5px, 0) }', [30, 20], [110, 20]],
  ['translation on a layer', '#plate { translate: 30px 10px }', [40, 30], [80, 30]],
  ['translation on a layer at 110%', '#plate { translate: 30px 10px }', [40, 30], [80, 30], 1.1],
  ['translation on a layer at 133.33%', '#plate { translate: 30px 10px }', [40, 30], [80, 30], 1.3333],
  ['percentage translation on a shape', '#part { transform-box: fill-box; translate: 50% 0 }', [30, 20], [70, 20]],
  ['nested transforms', '#plate { translate: 20px 10px } #parts { transform: translate(5px,10px) } #part { scale: 2 1 }', [45, 40], [125, 40]]
]) {
  test(`cut preview uses individual CSS transforms with ${name}`, async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200" viewBox="-10 5 300 200">
      <style>${rules}</style>
      <g class="layer" id="plate"><title>Plate</title>
        <g id="parts"><rect id="part" x="10" y="20" width="40" height="15"/></g>
      </g>
      <g class="layer"><title>Lines</title>
        <line id="old" x1="10" y1="20" x2="50" y2="20" stroke="red"/>
        <line id="edge" x1="${start[0]}" y1="${start[1]}" x2="${end[0]}" y2="${end[1]}" stroke="black"/>
      </g>
    </svg>`)
    await page.evaluate(zoom => {
      const editor = window.svgEditor
      editor.svgCanvas.setZoom(zoom)
      editor.updateCanvas(true)
    }, zoom)
    await open(page)
    const warnings = page.locator('dialog[open] #warnings button').filter({ hasText: 'Repeated straight segment' })
    expect(await warnings.allTextContents()).toEqual(['Repeated straight segment · Plate / part'])
    await warnings.click()
    const points = await page.locator('dialog[open] circle').evaluateAll(nodes => nodes.map(node => [node.cx.baseVal.value, node.cy.baseVal.value]))
    expect(points).toEqual([start, end])
  })
}

test('cut preview follows the path drawn by CSS', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <style>#edge { d: path("\\4d 20 30 L120 30 L120 80") } #hidden { d: none }</style>
    <path id="edge" d="M1 2L4 6"/><path id="hidden" d="M10 20H40"/>
  </svg>`)
  const sample = path => path.evaluate(el => {
    const length = el.getTotalLength()
    const { x, y } = el.getPointAtLength(length)
    return [length, x, y]
  })
  const drawn = await sample(page.locator('#svgcontent #edge'))
  expect(drawn).toEqual([150, 120, 80])
  await open(page)
  expect(await sample(page.locator('dialog[open] path'))).toEqual(drawn)
  await expect(page.locator('dialog[open] #warnings')).not.toContainText('hidden')
})

test('a CSS path can replace an incomplete attribute and invalid CSS falls back to the attribute', async ({ page }) => {
  await setSvgSource(page, '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><path id="first" d="M0 0H10"/><path id="second" d="M0 20H50"/></svg>')
  await page.locator('#svgcontent #first').evaluate(el => {
    el.setAttribute('d', 'M10 10 L')
    el.style.setProperty('d', 'path("M20 30H120")')
  })
  await page.locator('#svgcontent #second').evaluate(el => el.style.setProperty('d', 'path("M0 20H200 L")'))
  await open(page)
  const lengths = await page.locator('dialog[open] path').evaluateAll(paths => paths.map(path => path.getTotalLength()))
  expect(lengths).toEqual([100, 50])
})

test('cut preview matches the rendered ellipse when CSS sets its radii', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <style>#oval { rx: 40px; ry: 20px }</style>
    <ellipse id="oval" cx="100" cy="80" rx="10" ry="5"/>
  </svg>`)
  const bounds = shape => shape.evaluate(el => {
    const { x, y, width, height } = el.getBBox()
    return [x, y, width, height]
  })
  const expected = await bounds(page.locator('#svgcontent #oval'))
  expect(expected).toEqual([60, 60, 80, 40])
  await open(page)
  const outline = page.locator('dialog[open] path')
  expect(await bounds(outline)).toEqual(expected)
  // A rectangle can have the same bounds. Sample between the extrema too.
  const radii = await outline.evaluate(path => {
    const length = path.getTotalLength()
    return Array.from({ length: 16 }, (_, i) => {
      const { x, y } = path.getPointAtLength(length * i / 16)
      return Math.hypot((x - 100) / 40, (y - 80) / 20)
    })
  })
  for (const radius of radii) expect(radius).toBeCloseTo(1, 2)
})

test('cut preview follows the size, position and rounded corners of a CSS rectangle', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <style>#panel { x: 40px; y: 30px; width: 120px; height: 80px; rx: calc(5% + 5px) }</style>
    <rect id="panel" x="10" y="10" width="20" height="10"/>
  </svg>`)
  const measure = shape => shape.evaluate(el => {
    const { x, y, width, height } = el.getBBox()
    // A 20-unit corner meets its diagonal at about 5.86 units from the edge.
    const corner = [5, 7].map(d => el.isPointInFill(new DOMPoint(x + d, y + d)))
    return { box: [x, y, width, height], corner }
  })
  const source = await measure(page.locator('#svgcontent #panel'))
  expect(source.box).toEqual([40, 30, 120, 80])
  expect(source.corner).toEqual([false, true])
  await open(page)
  const cut = await measure(page.locator('dialog[open] path'))
  expect(cut).toEqual(source)
})
