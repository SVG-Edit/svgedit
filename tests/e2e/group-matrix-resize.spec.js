import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

// #462: translation works on its own. Resize through the actual editor grips.
for (const { name, content, dx, dy, handle = 'se', group = 'parent', checkAlign = false, shift = false } of [
  {
    name: 'nested circle with multiple rotations',
    content: `<g transform="skewX(10) translate(140,-100) rotate(2)">
      <g transform="skewX(30) translate(-3,4) rotate(3)">
        <g transform="skewX(10) translate(-3,4) rotate(10)">
          <circle id="subject" cx="40.61157" cy="40" r="5" stroke="black" stroke-width="0.02833551"
            transform="translate(250,-50) translate(0,50) translate(95,76.5) skewX(11) translate(50,50) scale(1.5)
              translate(-50,-50) translate(0,0) rotate(45) rotate(45) skewX(12) rotate(11) skewY(50) translate(50,50) scale(1.5)"/>
        </g>
      </g>
    </g>`,
    dx: 60,
    dy: 30
  },
  {
    name: 'stroked rectangle in a rotated group',
    content: `<g transform="rotate(30 200 150)">
      <rect id="subject" x="50" y="50" width="60" height="40" stroke="red" stroke-width="10"/>
    </g>`,
    dx: 90,
    dy: 45
  },
  {
    name: 'stroked rectangle in a tiny rotated group with Shift held',
    content: `<g transform="translate(125 125) rotate(30) scale(0.00001)">
      <rect id="subject" x="5000000" y="5000000" width="6000000" height="4000000"
        stroke="red" stroke-width="1000000"/>
    </g>`,
    shift: true,
    dx: 90,
    dy: 45
  },
  {
    name: 'cubic path with a matrix',
    content: `<g transform="rotate(30 200 150)">
      <path id="subject" d="M50 50 C75 110 110 0 130 90 L65 80 Z" transform="matrix(1.2 0.3 0.2 1.5 10 12)"/>
    </g>`,
    dx: 40,
    dy: 25
  },
  {
    name: 'rectangle with one skew',
    content: `<g transform="translate(200 100)">
      <rect id="subject" x="50" y="50" width="60" height="40" transform="skewX(25)"/>
    </g>`,
    handle: 'e',
    dx: 60,
    dy: 0
  },
  {
    name: 'matrix rectangle inside a transformed link in a rotated group',
    content: `<g id="outer" transform="rotate(30 200 150)">
      <a transform="scale(1.4) translate(12 2)">
        <rect id="subject" x="50" y="50" width="60" height="40" transform="matrix(1.2 0.3 0.2 1.5 10 12)"/>
      </a>
    </g>`,
    group: 'outer',
    checkAlign: true,
    dx: 90,
    dy: 45
  },
  {
    name: 'matrix rectangle inside a top-level transformed link',
    content: `<a transform="rotate(30 200 150) scale(1.2 0.9)">
      <rect id="subject" x="50" y="50" width="60" height="40" transform="matrix(1.2 0.3 0.2 1.5 10 12)"/>
    </a>`,
    group: null,
    checkAlign: true,
    dx: 90,
    dy: 45
  },
  {
    name: 'matrix rectangle inside a tiny-scale group',
    content: `<g transform="translate(125 125) scale(0.000001)">
      <rect id="subject" x="50" y="50" width="60" height="40" transform="matrix(1400000 300000 200000 1200000 0 0)"/>
    </g>`,
    checkAlign: true,
    dx: 90,
    dy: 45
  }
]) {
  test(`resize a ${name} without moving the opposite edge`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
      <g class="layer"><title>Layer 1</title>${content}</g>
    </svg>`)
    await page.evaluate(group => {
      const canvas = window.svgEditor.svgCanvas
      canvas.setConfig({ gridSnapping: false })
      canvas.setZoom(1.5)
      window.svgEditor.updateCanvas(true)
      const target = canvas.getElement('subject')
      if (group === 'parent') canvas.setCurrentGroup(target.parentNode)
      else if (group) canvas.setCurrentGroup(canvas.getElement(group))
      canvas.selectOnly([target])
      canvas.selectorManager.requestSelector(target).showGrips(true)
    }, group)
    const snapshot = () => page.evaluate(handle => {
      const canvas = window.svgEditor.svgCanvas
      const shape = canvas.getElement('subject')
      const grip = dir => {
        const { x, y, width, height } = canvas.selectorManager.selectorGrips[dir].getBoundingClientRect()
        return [x + width / 2, y + height / 2]
      }
      const { x, y, width, height } = shape.getBBox()
      const ctm = shape.getScreenCTM()
      const corner = new DOMPoint(x, y + height).matrixTransform(ctm)
      const corners = [[x, y], [x + width, y], [x + width, y + height], [x, y + height]]
        .map(([px, py]) => new DOMPoint(px, py).matrixTransform(ctm))
      const xs = corners.map(p => p.x)
      const ys = corners.map(p => p.y)
      const nw = grip('nw')
      const se = grip('se')
      const align = Math.hypot(
        (Math.min(...xs) + Math.max(...xs)) / 2 - (nw[0] + se[0]) / 2,
        (Math.min(...ys) + Math.max(...ys)) / 2 - (nw[1] + se[1]) / 2
      )
      const ratio = (Math.max(...ys) - Math.min(...ys)) / (Math.max(...xs) - Math.min(...xs))
      const style = getComputedStyle(shape)
      const stroke = parseFloat(style.strokeWidth) *
        (style.vectorEffect === 'non-scaling-stroke' ? 1 : Math.hypot(ctm.a, ctm.b))
      return { fixed: grip(handle === 'e' ? 'w' : 'nw'), moving: grip(handle), bottomLeft: [corner.x, corner.y], align, ratio, stroke }
    }, handle)
    const start = await snapshot()
    if (checkAlign) expect(start.align).toBeLessThan(0.25)
    const [x, y] = start.moving
    const check = async (tx, ty) => {
      const current = await snapshot()
      if (shift) {
        ty = tx * start.ratio
        expect(current.stroke).toBeCloseTo(start.stroke, 1)
      }
      expect(Math.hypot(current.fixed[0] - start.fixed[0], current.fixed[1] - start.fixed[1])).toBeLessThan(0.25)
      expect(Math.hypot(current.moving[0] - x - tx, current.moving[1] - y - ty)).toBeLessThan(0.25)
      if (handle === 'e') {
        expect(current.bottomLeft[0]).toBeCloseTo(start.bottomLeft[0], 1)
        expect(current.bottomLeft[1]).toBeCloseTo(start.bottomLeft[1], 1)
      }
    }
    await page.mouse.move(x, y)
    await page.mouse.down()
    if (shift) await page.keyboard.down('Shift')
    await page.mouse.move(x + dx, y + dy, { steps: 3 })
    await check(dx, dy)
    await page.mouse.up()
    if (shift) await page.keyboard.up('Shift')
    await check(dx, dy)
    const history = action => page.evaluate(action => {
      const canvas = window.svgEditor.svgCanvas
      canvas.undoMgr[action]()
      // History clears the selection. Show the restored shape's grips again.
      const shape = canvas.getElement('subject')
      canvas.selectOnly([shape])
      canvas.selectorManager.requestSelector(shape).showGrips(true)
    }, action)
    await history('undo')
    await check(0, 0)
    await history('redo')
    await check(dx, dy)
    if (content.includes('<circle')) {
      // Re-entering the original 45 + 45 + 11 degrees must be a no-op.
      const unchanged = await page.evaluate(() => {
        const canvas = window.svgEditor.svgCanvas
        const shape = canvas.getElement('subject')
        const before = shape.getAttribute('transform')
        canvas.selectOnly([shape])
        canvas.setRotationAngle(101)
        return shape.getAttribute('transform') === before
      })
      expect(unchanged).toBe(true)
    }
  })
}

const openGroupedRect = async (page, attributes) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer"><title>Layer 1</title><g transform="rotate(30 200 150)">
      <rect id="subject" x="50" y="50" width="60" height="40" ${attributes}/>
    </g></g>
  </svg>`)
  return page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setConfig({ gridSnapping: false })
    const target = canvas.getElement('subject')
    canvas.setCurrentGroup(target.parentNode)
    canvas.selectOnly([target])
    canvas.selectorManager.requestSelector(target).showGrips(true)
    const { x, y, width, height } = canvas.selectorManager.selectorGrips.se.getBoundingClientRect()
    return [x + width / 2, y + height / 2]
  })
}

test('keep the corners of a rounded rectangle when a Shift resize ends', async ({ page }) => {
  const [x, y] = await openGroupedRect(page, 'rx="12"')
  const radius = () => page.evaluate(() => {
    const shape = window.svgEditor.svgCanvas.getElement('subject')
    const { a, b } = shape.getScreenCTM()
    return shape.rx.baseVal.value * Math.hypot(a, b)
  })
  const start = await radius()
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.keyboard.down('Shift')
  await page.mouse.move(x + 90, y + 80, { steps: 3 })
  const preview = await radius()
  expect(preview).toBeGreaterThan(start * 1.5)
  await page.mouse.up()
  await page.keyboard.up('Shift')
  expect(await radius()).toBeCloseTo(preview, 2)
})

test('keep resizing in a group after the secondary button is released', async ({ page }) => {
  const [x, y] = await openGroupedRect(page, '')
  const width = () => page.evaluate(() =>
    window.svgEditor.svgCanvas.getElement('subject').getBoundingClientRect().width)
  const start = await width()
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 40, y + 30, { steps: 3 })
  await page.evaluate(([clientX, clientY]) => {
    document.elementFromPoint(clientX, clientY)
      .dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 2, buttons: 1, clientX, clientY }))
  }, [x + 40, y + 30])
  await page.mouse.move(x + 90, y + 45, { steps: 3 })
  await page.mouse.up()
  expect(await width()).toBeGreaterThan(start + 60)
})
