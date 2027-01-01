import { test, expect } from '../fixtures.js'

test.describe('SVG core utilities', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/tests/unit-harness.html')
    await page.waitForFunction(() => Boolean(window.svgHarness))
  })

  test('layer bounds exclude SVG and CSS transforms on the nested viewport', async ({ page }) => {
    const boxes = await page.evaluate(() => {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      document.body.append(svg)
      svg.innerHTML = `
        <svg x="10" y="20" width="200" height="100" viewBox="0 0 100 50" transform="translate(60 30) scale(1.25)">
          <g class="layer" transform="scale(2)"><rect x="10" y="5" width="20" height="10"/></g>
        </svg>`
      const layer = svg.querySelector('g')
      const { getPageBounds, screenToPage } = window.svgHarness.utilities
      const measure = () => getPageBounds(layer, 1, screenToPage(layer))
      const transformed = measure()
      layer.ownerSVGElement.style.transform = 'translate(30px, 60px) scale(1.5)'
      return [transformed, measure()]
    })
    for (const box of boxes) {
      expect(box.x).toBeCloseTo(20)
      expect(box.y).toBeCloseTo(10)
      expect(box.width).toBeCloseTo(40)
      expect(box.height).toBeCloseTo(20)
    }
  })

  test('translated bounds include the translation before or after rotation', async ({ page }) => {
    const boxes = await page.evaluate(() => {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      const rect = document.createElementNS(svg.namespaceURI, 'rect')
      document.body.append(svg)
      svg.append(rect)
      rect.setAttribute('width', 30)
      rect.setAttribute('height', 40)
      return ['translate(0 100)', 'translate(0 100) rotate(90)', 'rotate(90) translate(0 100)'].map(transform => {
        rect.setAttribute('transform', transform)
        const { x, y, width, height } = window.svgHarness.utilities.getBBoxWithTransform(rect)
        return [x, y, width, height]
      })
    })
    const expected = [[0, 100, 30, 40], [-40, 100, 40, 30], [-140, 0, 40, 30]]
    expect(boxes).toEqual(expected.map(box => box.map(value => expect.closeTo(value, 5))))
  })

  test('connector bounds measure normal and fixed strokes in the connector layer', async ({ page }) => {
    const boxes = await page.evaluate(() => {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      document.body.append(svg)
      svg.innerHTML = `
        <g transform="translate(4 6) scale(2)"/>
        <g transform="translate(8 14) scale(4)">
          <rect x="2" y="3" width="10" height="4" stroke="black" stroke-width="4"/>
        </g>`
      const layer = svg.firstElementChild
      const target = svg.querySelector('rect')
      const measure = () => window.svgHarness.utilities.getStrokedBBoxIn(target, layer)
      const normal = measure()
      target.setAttribute('vector-effect', 'non-scaling-stroke')
      const fixed = measure()
      // Firefox can return the identity for scale(0). Supply the singular matrix directly.
      const collapsed = { getScreenCTM: () => new DOMMatrix().scale(0) }
      return [normal, fixed, window.svgHarness.utilities.getStrokedBBoxIn(target, collapsed)]
    })
    // The stroke adds 4 units on each side, or 1 for a fixed 4px stroke.
    expect(boxes).toEqual([
      { x: 2, y: 6, width: 28, height: 16 },
      { x: 5, y: 9, width: 22, height: 10 },
      null
    ])
  })

  test('a connector follows the visible ellipse until the entire group is hidden', async ({ page }) => {
    const boxes = await page.evaluate(() => {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      document.body.append(svg)
      svg.innerHTML = `
        <g transform="translate(15 25)">
          <ellipse rx="7" ry="1" transform="rotate(45)"/>
          <rect x="30" width="5" height="2" visibility="hidden"/>
        </g>`
      const group = svg.firstElementChild
      const measure = () => window.svgHarness.utilities.getStrokedBBoxIn(group, svg)
      const visible = measure()
      group.setAttribute('visibility', 'hidden')
      const hidden = measure()
      group.querySelector('rect').setAttribute('display', 'none')
      return [visible, hidden, measure()]
    })
    // At 45 degrees the half-width and half-height are both sqrt((49 + 1) / 2).
    const close = value => expect.closeTo(value, 4)
    const ellipse = { x: close(10), y: close(20), width: close(10), height: close(10) }
    expect(boxes).toEqual([ellipse, { ...ellipse, width: close(40) }, ellipse])
  })

  test('units.convertAttrs appends base unit', async ({ page }) => {
    const attrs = await page.evaluate(() => {
      const { units } = window.svgHarness
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
      rect.setAttribute('x', '10')
      rect.setAttribute('y', '20')
      rect.setAttribute('width', '30')
      rect.setAttribute('height', '40')
      svg.append(rect)
      units.init({
        getRoundDigits: () => 2,
        getBaseUnit: () => 'cm'
      })
      units.convertAttrs(rect)
      return {
        x: rect.getAttribute('x'),
        y: rect.getAttribute('y'),
        width: rect.getAttribute('width'),
        height: rect.getAttribute('height')
      }
    })
    expect(attrs.x?.endsWith('cm')).toBe(true)
    expect(attrs.y?.endsWith('cm')).toBe(true)
    expect(attrs.width?.endsWith('cm')).toBe(true)
    expect(attrs.height?.endsWith('cm')).toBe(true)
  })

  test('utilities.getStrokedBBox returns finite numbers', async ({ page }) => {
    const bbox = await page.evaluate(() => {
      const { utilities, units } = window.svgHarness
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      svg.setAttribute('width', '200')
      svg.setAttribute('height', '200')
      document.body.append(svg)
      units.init({
        getRoundDigits: () => 2,
        getBaseUnit: () => 'px'
      })
      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
      rect.setAttribute('x', '10')
      rect.setAttribute('y', '20')
      rect.setAttribute('width', '30')
      rect.setAttribute('height', '40')
      rect.setAttribute('stroke', '#000')
      rect.setAttribute('stroke-width', '10')
      svg.append(rect)
      const addSvg = (json) => {
        const el = document.createElementNS('http://www.w3.org/2000/svg', json.element)
        Object.entries(json.attr).forEach(([k, v]) => el.setAttribute(k, v))
        svg.append(el)
        return el
      }
      const res = utilities.getStrokedBBox([rect], addSvg, { resetOrientation: () => {} })
      return { x: res.x, y: res.y, width: res.width, height: res.height }
    })
    expect(Number.isFinite(bbox.x)).toBe(true)
    expect(Number.isFinite(bbox.y)).toBe(true)
    expect(Number.isFinite(bbox.width)).toBe(true)
    expect(Number.isFinite(bbox.height)).toBe(true)
  })

  test('utilities XML and base64 helpers escape and roundtrip correctly', async ({ page }) => {
    const result = await page.evaluate(() => {
      const { utilities } = window.svgHarness
      return {
        escaped: utilities.toXml("PB&J '\"<>"),
        encoded: utilities.encode64('abcdef'),
        decoded: utilities.decode64('MTIzNDU='),
        xmlRefs: utilities.convertToXMLReferences('ABC')
      }
    })
    expect(result.escaped).toBe('PB&amp;J &#x27;&quot;&lt;&gt;')
    expect(result.encoded).toBe('YWJjZGVm')
    expect(result.decoded).toBe('12345')
    expect(result.xmlRefs).toBe('ABC')
  })

  test('utilities.getPathDFromSegments and getPathDFromElement build expected d strings', async ({ page }) => {
    const result = await page.evaluate(() => {
      const { utilities } = window.svgHarness
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      document.body.append(svg)
      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
      rect.setAttribute('x', '0')
      rect.setAttribute('y', '1')
      rect.setAttribute('width', '5')
      rect.setAttribute('height', '10')
      svg.append(rect)
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line')
      line.setAttribute('x1', '0')
      line.setAttribute('y1', '1')
      line.setAttribute('x2', '5')
      line.setAttribute('y2', '6')
      svg.append(line)
      const dSegments = utilities.getPathDFromSegments([
        ['M', [1, 2]],
        ['Z', []]
      ])
      return {
        segments: dSegments.trim(),
        rect: utilities.getPathDFromElement(rect),
        line: utilities.getPathDFromElement(line)
      }
    })
    expect(result.segments).toBe('M1,2 Z')
    expect(result.rect).toBe('M0,1 L5,1 L5,11 L0,11 L0,1 Z')
    expect(result.line).toBe('M0,1L5,6')
  })

  test('utilities.getBBoxOfElementAsPath mirrors element geometry', async ({ page }) => {
    const bbox = await page.evaluate(() => {
      const { utilities } = window.svgHarness
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      document.body.append(svg)
      const create = (tag, attrs) => {
        const el = document.createElementNS('http://www.w3.org/2000/svg', tag)
        Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v))
        return el
      }
      const addSvg = (json) => {
        const el = create(json.element, json.attr)
        svg.append(el)
        return el
      }
      const pathActions = { resetOrientation: () => {} }
      const path = create('path', { id: 'p', d: 'M0,1 Z' })
      const rect = create('rect', { id: 'r', x: '0', y: '1', width: '5', height: '10' })
      const line = create('line', { id: 'l', x1: '0', y1: '1', x2: '5', y2: '6' })
      svg.append(path, rect, line)
      return {
        path: utilities.bboxToObj(utilities.getBBoxOfElementAsPath(path, addSvg, pathActions)),
        rect: utilities.bboxToObj(utilities.getBBoxOfElementAsPath(rect, addSvg, pathActions)),
        line: utilities.bboxToObj(utilities.getBBoxOfElementAsPath(line, addSvg, pathActions))
      }
    })
    expect(bbox.path).toEqual({ x: 0, y: 1, width: 0, height: 0 })
    expect(bbox.rect).toEqual({ x: 0, y: 1, width: 5, height: 10 })
    expect(bbox.line).toEqual({ x: 0, y: 1, width: 5, height: 5 })
  })
})
