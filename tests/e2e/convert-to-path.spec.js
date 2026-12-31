import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('Convert to path', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  test('converting a polygon keeps its three middle markers after saving', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
      <defs><marker id="pin" markerWidth="12" markerHeight="12" refX="6" refY="6">
        <circle cx="6" cy="6" r="5" fill="red"/>
      </marker></defs>
      <g class="layer"><title>Layer 1</title>
        <polygon id="shape" points="70,55 270,55 270,195 70,195" fill="green" marker-mid="url(#pin)"/>
      </g>
    </svg>`)
    const markers = () => page.evaluate(async () => {
      const image = new Image()
      image.src = `data:image/svg+xml,${encodeURIComponent(window.svgEditor.svgCanvas.getSvgString())}`
      await image.decode()
      const ctx = new OffscreenCanvas(400, 300).getContext('2d')
      ctx.drawImage(image, 0, 0)
      return [[70, 55], [270, 55], [270, 195], [70, 195]].map(([x, y]) => ctx.getImageData(x, y, 1, 1).data[0] > 200)
    })
    const expected = [false, true, true, true]
    expect(await markers()).toEqual(expected)
    await page.locator('#shape').click()
    await page.locator('#tool_topath').click()
    await expect(page.locator('path#shape')).toHaveCount(1)
    expect(await markers()).toEqual(expected)
    await page.locator('#tool_undo').click()
    await expect(page.locator('polygon#shape')).toHaveCount(1)
    expect(await markers()).toEqual(expected)
    await page.locator('#tool_redo').click()
    await expect(page.locator('path#shape')).toHaveCount(1)
    expect(await markers()).toEqual(expected)
  })

  test('keeps the look and the title of the shape', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
      <g class="layer"><title>Layer 1</title>
        <ellipse id="shape" class="badge" cx="150" cy="120" rx="50" ry="30" fill="green" stroke="#111" stroke-width="6"
          opacity="0.6" stroke-dasharray="9,4" stroke-dashoffset="3"><title>Badge</title></ellipse>
      </g>
    </svg>`)
    await page.locator('#shape').click()
    await page.locator('#tool_topath').click()

    const path = page.locator('path#shape')
    await expect(path).toHaveCount(1)
    for (const [name, value] of Object.entries({
      class: 'badge',
      fill: 'green',
      stroke: '#111',
      'stroke-width': '6',
      opacity: '0.6',
      'stroke-dasharray': '9,4',
      'stroke-dashoffset': '3'
    })) {
      await expect(path).toHaveAttribute(name, value)
    }
    await expect(path.locator('title')).toHaveText('Badge')

    await page.locator('#tool_undo').click()
    await expect(page.locator('ellipse#shape > title')).toHaveText('Badge')
  })

  for (const [name, shape] of Object.entries({
    'circle in cm': '<circle id="shape" cx="5cm" cy="4cm" r="1cm"',
    'circle in percent': '<circle id="shape" cx="50%" cy="50%" r="10%"',
    'circle with an rx that it ignores': '<circle id="shape" cx="150" cy="120" r="40" rx="5mm"',
    'ellipse in mm': '<ellipse id="shape" cx="50mm" cy="40mm" rx="20mm" ry="10mm"',
    'ellipse with only one radius': '<ellipse id="shape" cx="150" cy="120" rx="50"',
    'rounded rectangle in cm': '<rect id="shape" x="1cm" y="1cm" width="4cm" height="3cm" rx="1cm"',
    'line in cm': '<line id="shape" x1="1cm" y1="1cm" x2="5cm" y2="3cm"',
    'line from the origin': '<line id="shape" x2="100" y2="80"'
  })) {
    test(`keeps the outline of a ${name}`, async ({ page }) => {
      await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
        <g class="layer"><title>Layer 1</title>
          ${shape} fill="green" stroke="#111" stroke-width="6"/>
        </g>
      </svg>`)
      const outline = () => page.locator('#shape').evaluate(elem => {
        const length = elem.getTotalLength()
        return Array.from({ length: 10 }, (_, i) => elem.getPointAtLength(length * i / 10)).flatMap(({ x, y }) => [x, y])
      })
      const before = await outline()
      await page.locator('#shape').click()
      await page.locator('#tool_topath').click()
      await expect(page.locator('path#shape')).toHaveCount(1)
      const after = await outline()
      after.forEach((value, i) => expect(Math.abs(value - before[i])).toBeLessThan(1))
    })
  }

  for (const [name, shape] of Object.entries({
    circle: '<circle id="shape" cx="150" cy="120" r="40"',
    ellipse: '<ellipse id="shape" cx="150" cy="120" rx="50" ry="30"',
    'rounded rectangle': '<rect id="shape" x="100" y="80" width="90" height="60" rx="20" ry="10"',
    'rectangle with one radius of 0': '<rect id="shape" x="100" y="80" width="90" height="60" rx="20" ry="0"',
    'rectangle with a large rx and an ry of 0': '<rect id="shape" x="100" y="80" width="90" height="60" rx="500" ry="0"',
    'rectangle with an rx of 0': '<rect id="shape" x="100" y="80" width="90" height="60" rx="0" ry="20"'
  })) {
    test(`keeps the dashes of a ${name} in place`, async ({ page }) => {
      await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
        <g class="layer"><title>Layer 1</title>
          ${shape} fill="green" stroke="#111" stroke-width="6" stroke-dasharray="20,9"/>
        </g>
      </svg>`)
      // Where the outline is a tenth, a fifth, … of the way along it
      const outline = () => page.locator('#shape').evaluate(elem => {
        const length = elem.getTotalLength()
        return Array.from({ length: 10 }, (_, i) => elem.getPointAtLength(length * i / 10)).map(({ x, y }) => [x, y])
      })
      const before = await outline()
      await page.locator('#shape').click()
      await page.locator('#tool_topath').click()
      await expect(page.locator('path#shape')).toHaveAttribute('stroke-dasharray', '20,9')

      const after = await outline()
      before.forEach(([x, y], i) => {
        expect(Math.hypot(after[i][0] - x, after[i][1] - y)).toBeLessThan(0.5)
      })
    })
  }

  test('keeps an outline turned off inside a group with an outline', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
      <g class="layer"><title>Layer 1</title>
        <g id="group" stroke="blue"><rect id="shape" x="100" y="80" width="80" height="50" fill="teal" stroke="none"/></g>
      </g>
    </svg>`)
    await page.locator('#shape').dblclick()
    await page.locator('#shape').click()
    await page.locator('#tool_topath').click()
    await expect(page.locator('path#shape')).toHaveCSS('stroke', 'none')
  })

  test('keeps the text color and does not show a hidden shape', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
      <g class="layer"><title>Layer 1</title>
        <rect id="colored" x="10" y="10" width="80" height="50" color="teal" fill="currentColor"/>
        <rect id="hidden" x="100" y="80" width="80" height="50" display="none"/>
      </g>
    </svg>`)
    await page.evaluate(() => {
      for (const id of ['colored', 'hidden']) {
        window.svgEditor.svgCanvas.convertToPath(document.getElementById(id))
      }
    })
    await expect(page.locator('path#colored')).toHaveCSS('fill', 'rgb(0, 128, 128)')
    await expect(page.locator('path#hidden')).toHaveCSS('display', 'none')
  })

  for (const [name, radii, inside, outside] of [
    ['only rx is set', 'rx="20"', [107, 87], [103, 83]],
    ['only ry is set', 'ry="20"', [107, 87], [103, 83]],
    ['the radius is larger than the shape', 'rx="500"', [115, 90], [105, 85]]
  ]) {
    test(`keeps the rounded corners when ${name}`, async ({ page }) => {
      await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
        <g class="layer"><title>Layer 1</title>
          <rect id="shape" x="100" y="80" width="100" height="60" ${radii} fill="green"/>
        </g>
      </svg>`)
      const fills = () => page.locator('#shape').evaluate((shape, points) =>
        points.map(([x, y]) => shape.isPointInFill(new DOMPoint(x, y))), [inside, outside])

      expect(await fills()).toEqual([true, false])
      await page.locator('#shape').click()
      await page.locator('#tool_topath').click()
      await expect(page.locator('path#shape')).toHaveCount(1)
      expect(await fills()).toEqual([true, false])
    })
  }
})

test('converted paths keep accessible names, descriptions and visibility after reopening', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="180">
    <rect id="sign" width="60" height="40" role="img" lang="fr" xml:lang="fr"
      aria-labelledby="name" aria-describedby="description">
      <title id="name">Sortie</title><desc id="description">Porte verte</desc>
    </rect>
    <circle id="dot" cx="90" cy="60" r="20" aria-label="Stop"/>
    <rect id="guide" width="20" height="10" visibility="hidden" aria-hidden="true"/>
  </svg>`)
  const read = () => page.evaluate(() => {
    const sign = document.getElementById('sign')
    const guide = document.getElementById('guide')
    return [
      sign.getAttribute('role'), sign.getAttribute('lang'), sign.getAttributeNS('http://www.w3.org/XML/1998/namespace', 'lang'),
      sign.getAttribute('aria-labelledby'), sign.getAttribute('aria-describedby'),
      document.getElementById('dot').getAttribute('aria-label'), guide.getAttribute('aria-hidden'), getComputedStyle(guide).visibility
    ]
  })
  const before = await read()
  expect(before).toEqual(['img', 'fr', 'fr', 'name', 'description', 'Stop', 'true', 'hidden'])
  await page.evaluate(() => {
    for (const id of ['sign', 'dot', 'guide']) window.svgEditor.svgCanvas.convertToPath(document.getElementById(id))
  })
  await expect(page.locator('#svgcontent path')).toHaveCount(3)
  expect(await read()).toEqual(before)
  await page.locator('#tool_undo').click()
  await expect(page.locator('rect#guide')).toHaveCount(1)
  await page.locator('#tool_redo').click()
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await expect(page.locator('path#sign > #description')).toHaveText('Porte verte')
  expect(await read()).toEqual(before)
})

for (const competingRule of ['', 'path.badge {fill: blue !important; stroke: none}']) {
  const wireframe = Boolean(competingRule)
  test(`conversion retains paint from element selectors in ${wireframe ? 'wireframe' : 'normal'} view`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
      <style>
        rect.badge {fill: teal; stroke: red; stroke-width: 6; stroke-dasharray: 8 2; opacity: .6}
        ${competingRule}
      </style>
      <rect id="shape" class="badge" x="20" y="30" width="100" height="80"/>
    </svg>`)
    const shape = page.locator('#shape')
    const read = () => shape.evaluate(el => {
      const s = getComputedStyle(el)
      return [s.fill, s.stroke, s.strokeWidth, s.strokeDasharray, s.opacity]
    })
    const before = await read()
    expect(before[0]).toBe('rgb(0, 128, 128)')
    await shape.click()
    if (wireframe) await page.locator('#workarea').evaluate(el => el.classList.add('wireframe'))
    await page.locator('#tool_topath').click()
    if (wireframe) {
      await expect(page.locator('#workarea')).toHaveClass(/wireframe/)
      await page.locator('#workarea').evaluate(el => el.classList.remove('wireframe'))
    }
    await expect(page.locator('path#shape')).toHaveCount(1)
    expect(await read()).toEqual(before)
    await page.locator('#tool_undo').click()
    await expect(page.locator('rect#shape')).toHaveCount(1)
    expect(await read()).toEqual(before)
    await page.locator('#tool_redo').click()
    expect(await read()).toEqual(before)
    // Reopening competing inline and sheet rules is handled separately by the SVG reader.
    if (!competingRule) {
      await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
      expect(await read()).toEqual(before)
    }
  })
}

test('the palette can recolor paint retained from a rectangle selector', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
    <style>rect.badge { fill: teal; stroke: navy }</style>
    <rect id="shape" class="badge" x="20" y="30" width="100" height="80"/>
  </svg>`)
  await page.locator('#shape').click()
  await page.locator('#tool_topath').click()
  const path = page.locator('path#shape')
  await expect(path).toHaveCSS('fill', 'rgb(0, 128, 128)')
  await expect(path).toHaveCSS('stroke', 'rgb(0, 0, 128)')
  await page.locator('#palette #js-se-palette [data-rgb="#ff0000"]').click()
  await expect(path).toHaveCSS('fill', 'rgb(255, 0, 0)')
  await page.locator('#tool_undo').click()
  await expect(path).toHaveCSS('fill', 'rgb(0, 128, 128)')
  await page.locator('#tool_redo').click()
  await expect(path).toHaveCSS('fill', 'rgb(255, 0, 0)')
})

test('converted stroke width remains editable through undo, redo and reopening', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
    <style>rect.badge { fill: teal; stroke-width: 6 }</style>
    <rect id="shape" class="badge" stroke="navy" x="40" y="36" width="100" height="80"/>
  </svg>`)
  await page.locator('#shape').click()
  await page.locator('#tool_topath').click()
  const path = page.locator('path#shape')
  await expect(path).toHaveCSS('stroke-width', '6px')
  const width = page.locator('#stroke_width input')
  await width.fill('12')
  await width.press('Tab')
  await expect(path).toHaveCSS('stroke-width', '12px')
  await page.locator('#tool_undo').click()
  await expect(path).toHaveCSS('stroke-width', '6px')
  await page.locator('#tool_redo').click()
  await expect(path).toHaveCSS('stroke-width', '12px')
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await expect(path).toHaveCSS('stroke-width', '12px')
})
