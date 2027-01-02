import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
})

for (const [name, attributes] of Object.entries({
  rect: { x: '2.5rem', y: '40Q', width: 'calc(10% + 5px)', height: 'min(40px, 20%)' },
  circle: { cx: 'calc(50% - 10px)', cy: '10vh', r: 'calc(5% + 1rem)' },
  ellipse: { cx: '20vw', cy: '6rem', rx: '3REM', ry: '60Q' },
  line: { x1: '5vw', y1: '1rem', x2: '40vh', y2: '80Q' }
})) {
  test(`a ${name} with units the editor doesn't know keeps its place and size`, async ({ page }) => {
    const source = Object.entries(attributes).map(([attr, value]) => `${attr}="${value}"`).join(' ')
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
      <g class="layer"><title>Layer 1</title><g id="group" transform="scale(2)"><${name} id="shape" ${source}/></g></g>
    </svg>`)
    const run = (id, method, ...args) => page.evaluate(([id, method, args]) => {
      const { svgCanvas } = window.svgEditor
      svgCanvas.selectOnly([svgCanvas.getElement(id)], true)
      svgCanvas[method](...args)
    }, [id, method, args])
    const getBox = () => page.locator('#shape').evaluate(elem => {
      const { x, y, width, height } = elem.getBoundingClientRect()
      return { x, y, width, height }
    })
    const expectBox = async ({ x, y, width, height }) => {
      const box = await getBox()
      expect(box.x).toBeCloseTo(x, 1)
      expect(box.y).toBeCloseTo(y, 1)
      expect(box.width).toBeCloseTo(width, 1)
      expect(box.height).toBeCloseTo(height, 1)
    }

    const before = await getBox()
    await run('shape', 'moveSelectedElements', 10, 5)
    await expectBox({ ...before, x: before.x + 20, y: before.y + 10 })
    await page.locator('#tool_undo').click()
    await expectBox(before)
    for (const [attr, value] of Object.entries(attributes)) {
      await expect(page.locator('#shape')).toHaveAttribute(attr, value)
    }

    // The scale is written into the size of the shape
    await run('group', 'ungroupSelectedElement')
    await expect(page.locator('#group')).toHaveCount(0)
    expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())).not.toContain('NaN')
    await expectBox(before)
  })
}

for (const [name, start, end] of [
  ['its own font', '<g font-size="40">', '</g>'],
  ['its own viewport', '<g><svg width="200" height="100">', '</svg></g>']
]) {
  test(`a shape in a container with ${name} keeps its size`, async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
      <g class="layer"><title>Layer 1</title>${start}<rect x="20" y="20" width="calc(10% + 2ch)" height="30"/>${end}</g>
    </svg>`)
    const [before, after] = await page.evaluate(() => {
      const { svgCanvas } = window.svgEditor
      const shape = svgCanvas.getSvgContent().querySelector('rect')
      const before = shape.getBBox().width
      svgCanvas.selectOnly([shape], true)
      svgCanvas.moveSelectedElements(10, 5)
      return [before, shape.getBBox().width]
    })
    expect(before).toBeGreaterThan(20)
    expect(after).toBeCloseTo(before, 1)
  })
}

for (const hidden of [false, true]) {
  test('moving a rectangle preserves em and ex lengths' + (hidden ? ' in a hidden group' : ''), async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
      <g class="layer"><title>Layer 1</title><g font-size="40">
        <rect x="20" y="20" width="2em" height="2ex"/>
      </g></g>
    </svg>`)
    const [before, after, undone] = await page.evaluate((hidden) => {
      const { svgCanvas } = window.svgEditor
      const shape = svgCanvas.getSvgContent().querySelector('rect')
      const box = () => {
        const { x, y, width, height } = shape.getBBox()
        return { x, y, width, height }
      }
      svgCanvas.selectOnly([shape], true)
      const before = box()
      const group = shape.closest('g')
      if (hidden) group.style.display = 'none'
      svgCanvas.moveSelectedElements(10, 5)
      if (hidden) group.style.removeProperty('display')
      const after = box()
      svgCanvas.undoMgr.undo()
      return [before, after, box()]
    }, hidden)
    expect(after.x).toBeCloseTo(before.x + 10, 1)
    expect(after.y).toBeCloseTo(before.y + 5, 1)
    expect(after.width).toBeCloseTo(before.width, 1)
    expect(after.height).toBeCloseTo(before.height, 1)
    expect(undone).toEqual(before)
  })
}

for (const [name, style, width] of [
  ['moves other shapes', 'rect { y: 7px }', 'calc(10% + 5px)'],
  ['hides other shapes', 'rect { display: none !important } #shape { display: inline !important }', 'calc(10% + 5px)'],
  ['sets the font of the shape', '.big { font-size: 40px }', 'calc(10% + 2em)']
]) {
  test(`a shape keeps its size with a stylesheet that ${name}`, async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
      <g class="layer"><title>Layer 1</title><style>${style}</style>
      <rect id="shape" class="big" x="20" y="20" width="${width}" height="30"/></g>
    </svg>`)
    const [before, after] = await page.evaluate(() => {
      const { svgCanvas } = window.svgEditor
      const shape = svgCanvas.getElement('shape')
      const before = shape.getBBox().width
      svgCanvas.selectOnly([shape], true)
      svgCanvas.moveSelectedElements(10, 0)
      return [before, shape.getBBox().width]
    })
    expect(before).toBeGreaterThan(40)
    expect(after).toBeCloseTo(before, 1)
  })
}

test('moving a shape resolves lengths with its own CSS variables', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
    <style>#shape { --left: 50px; --top: 30px }</style>
    <rect id="shape" x="var(--left)" y="calc(var(--top) + 5px)" width="60" height="40"/>
  </svg>`)
  const shape = page.locator('#shape')
  const position = () => shape.evaluate(elem => {
    const { x, y } = elem.getBBox()
    return { x, y }
  })
  expect(await position()).toEqual({ x: 50, y: 35 })
  await shape.evaluate(elem => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.selectOnly([elem], true)
    svgCanvas.moveSelectedElements(10, 5)
  })
  expect(await position()).toEqual({ x: 60, y: 40 })
  await page.locator('#tool_undo').click()
  expect(await position()).toEqual({ x: 50, y: 35 })
})

test('escaped, empty and invalid CSS variables keep their meaning during a move', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
    <style>
      rect { --left: 100px; --top: 100px }
      rect:not([id]) { --probe-only: 100px }
      #empty { --left: 50px; --top:; }
      #invalid { --left: initial; --top: var(--missing) }
    </style>
    <rect id="empty" x="v\\61 r(--left)" y="var(--top, 30px)" width="60" height="40"/>
    <rect id="missing" x="var(--probe-only, 25px)" y="120" width="60" height="40"/>
    <rect id="invalid" x="var(--left, 15px)" y="var(--top, 70px)" width="60" height="40"/>
  </svg>`)
  for (const [id, x, y] of [['empty', 50, 0], ['invalid', 15, 70], ['missing', 25, 120]]) {
    const shape = page.locator('#svgcontent #' + id)
    const position = () => shape.evaluate(elem => [elem.getBBox().x, elem.getBBox().y])
    expect(await position()).toEqual([x, y])
    await shape.evaluate(elem => {
      const { svgCanvas } = window.svgEditor
      svgCanvas.selectOnly([elem], true)
      svgCanvas.moveSelectedElements(10, 5)
    })
    expect(await position()).toEqual([x + 10, y + 5])
  }
})
