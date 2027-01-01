import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const curve = '<path id="shape" d="M40 120Q160 40 280 120" fill="none" stroke="teal" stroke-width="4"/>'
const label = '<text id="linked" font-size="28"><textPath href="#shape">Bus stop here</textPath></text>'
const drawings = {
  'an instance': '<rect id="shape" x="40" y="60" width="60" height="50"/><use id="linked" href="#shape" x="80"/>',
  'an instance of an instance': `<rect id="shape" x="40" y="60" width="60" height="50"/>
    <use id="between" href="#shape" x="80"/><use id="linked" href="#between" x="80"/>`,
  'an instance of a transformed instance in the definitions': `<rect id="shape" x="40" y="60" width="60" height="50"/>
    <defs><use id="between" href="#shape" transform="translate(60 0) rotate(20) scale(1.4)"/></defs><use id="linked" href="#between" y="60"/>`,
  'an instance of an instance in a group': `<rect id="shape" x="40" y="60" width="60" height="50"/>
    <defs><use id="between" href="#shape" x="80" transform="scale(1.2)"/></defs>
    <g transform="rotate(10)"><use id="linked" href="#between" y="60"/><circle cx="250" cy="60" r="20"/></g>`,
  'an instance of a group with an instance': `<rect id="shape" x="40" y="60" width="60" height="50"/>
    <defs><g id="middle"><use href="#shape"/></g></defs><use id="linked" href="#middle" x="80"/>`,
  'an instance of a scaled group with instances': `<rect id="shape" x="40" y="60" width="60" height="50"/>
    <defs><g id="middle" transform="scale(1.5)"><title>Tiles</title><g><use href="#shape"/></g><use href="#shape" y="60"/></g></defs>
    <use id="linked" href="#middle" x="80"/>`,
  'an instance of a link around the shape': `<a id="link" href="https://example.com"><rect id="shape" x="40" y="60" width="60" height="50"/></a>
    <use id="linked" href="#link" x="80"/>`,
  'an instance of a group with a clipped path and its text': `${curve.replace('/>', ' clip-path="url(#page)"/>')}
    <defs><g id="middle"><use href="#shape"/>${label.replace(' id="linked"', '')}</g></defs><use id="linked" href="#middle" y="60"/>`,
  'a rotated and scaled instance': `<rect id="shape" x="40" y="60" width="60" height="50"/>
    <use id="linked" href="#shape" transform="rotate(30 200 100) scale(1.5)" x="60"/>`,
  'an instance in a group': `<rect id="shape" x="40" y="60" width="60" height="50"/>
    <g transform="rotate(10)"><use id="linked" href="#shape" x="80"/><circle cx="250" cy="160" r="20"/></g>`,
  'text on a path': curve + label,
  // The clipped path moves by its transform instead of its points
  'text on a clipped path': curve.replace('/>', ' clip-path="url(#page)"/>') + label,
  'text on a path in a group': `${curve}<g>${label}<circle cx="250" cy="180" r="20"/></g>`
}

const open = async (page, content) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="300">
    <defs><clipPath id="page"><rect width="500" height="300"/></clipPath></defs>
    <g class="layer"><title>Layer 1</title>${content}</g></svg>`)
  await page.evaluate(() => window.svgEditor.svgCanvas.selectAllInCurrentLayer())
}

const places = page => page.locator('#svgcontent').evaluate(content => {
  const page = document.querySelector('#canvasBackground > rect').getBoundingClientRect()
  return ['#shape', '#linked'].map(id => {
    const { x, y } = content.querySelector(id).getBoundingClientRect()
    return { x: x - page.x, y: y - page.y }
  })
})

const expectMoved = async (page, before, dx, dy, message) => {
  const after = await places(page)
  for (const [i, name] of ['source', 'linked'].entries()) {
    expect(Math.abs(after[i].x - before[i].x - dx), `${message}: x of the ${name}`).toBeLessThan(1)
    expect(Math.abs(after[i].y - before[i].y - dy), `${message}: y of the ${name}`).toBeLessThan(1)
  }
}

// A point on the outline of the source, near its end
const grab = page => page.locator('#shape').evaluate(elem => {
  const { x, y } = elem.getPointAtLength(elem.getTotalLength() * 0.9).matrixTransform(elem.getScreenCTM())
  return [x, y]
})

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
  await page.evaluate(() => window.svgEditor.setConfig({ gridSnapping: false }))
})

test('one undo removes an Alt-dragged source and its copied instance', async ({ page }) => {
  await open(page, drawings['an instance'])
  const [x, y] = await grab(page)
  const coords = () => page.locator('#svgcontent .layer > :is(rect, use)').evaluateAll(elems => {
    const origin = elems[0].getBoundingClientRect()
    return elems.map(el => {
      const r = el.getBoundingClientRect()
      return [Math.round(r.x - origin.x), Math.round(r.y - origin.y)]
    })
  })
  const before = [[0, 0], [80, 0]]
  const after = [...before, [40, 80], [120, 80]]
  await expect.poll(coords).toEqual(before)
  await page.keyboard.down('Alt')
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 40, y + 80, { steps: 2 })
  await page.mouse.up()
  await page.keyboard.up('Alt')
  await expect.poll(coords).toEqual(after)
  await page.locator('#tool_undo').click()
  await expect.poll(coords).toEqual(before)
  await page.locator('#tool_redo').click()
  await expect.poll(coords).toEqual(after)
})

for (const [name, content] of Object.entries(drawings)) {
  test(`dragging everything keeps ${name} next to its source`, async ({ page }) => {
    await open(page, content)
    const before = await places(page)
    const [x, y] = await grab(page)
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 20, y + 10)
    await expectMoved(page, before, 20, 10, 'halfway')
    await page.mouse.move(x + 40, y + 20)
    await expectMoved(page, before, 40, 20, 'before the release')
    await page.mouse.up()
    await expectMoved(page, before, 40, 20, 'released')

    await page.locator('#tool_undo').click()
    await expectMoved(page, before, 0, 0, 'undone')
    await page.locator('#tool_redo').click()
    await expectMoved(page, before, 40, 20, 'redone')
    await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
    await expectMoved(page, before, 40, 20, 'reopened')
  })

  test(`moving everything by a distance keeps ${name} next to its source`, async ({ page }) => {
    for (const method of ['moveSelectedElements', 'moveSelectedElementsInDocument']) {
      await open(page, content)
      const before = await places(page)
      const source = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
      const move = (x, y) => page.evaluate(([method, x, y]) => window.svgEditor.svgCanvas[method](x, y), [method, x, y])
      await move(30, 10)
      await move(10, 10)
      await expectMoved(page, before, 40, 20, method)
      // The second move extends the translate of the first one
      expect((await page.locator('#linked').getAttribute('transform') ?? '').split('translate').length - 1, method).toBeLessThan(2)

      await page.locator('#tool_undo').click()
      await expectMoved(page, before, 30, 10, `${method}, undone`)
      await page.locator('#tool_undo').click()
      await expectMoved(page, before, 0, 0, `${method}, undone twice`)
      expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())).toBe(source)
      await page.locator('#tool_redo').click()
      await page.locator('#tool_redo').click()
      await expectMoved(page, before, 40, 20, `${method}, redone`)
    }
  })
}

const wide = '<rect id="shape" x="10" y="30" width="180" height="60" fill="red"/>'
const tile = '<rect id="shape" x="40" y="40" width="40" height="40" fill="red"/>'
const crop = '<clipPath id="crop"><rect x="80" y="30" width="20" height="60"/></clipPath>'
const boxCrop = '<clipPath id="crop" clipPathUnits="objectBoundingBox"><rect x=".4" width=".1" height="1"/></clipPath>'
const cropped = (definition, attributes, shape = wide) => `${shape}<defs>${definition}
  <g id="middle" ${attributes}><use href="#shape"/></g></defs><use id="linked" href="#middle" x="240"/>`
const byDistance = ['moveSelectedElementsInDocument', 'drag']
const everyMove = ['moveSelectedElements', ...byDistance]
const visibleParts = {
  'a group with a clip path': [cropped(crop, 'clip-path="url(#crop)"'), everyMove],
  'a group with a clip path from a style sheet': [`<style>.cut { clip-path: url(#crop) }</style>${cropped(crop, 'class="cut"')}`, everyMove],
  'a group with a clip path in units of its box': [cropped(boxCrop, 'clip-path="url(#crop)"'), everyMove],
  'a group with a mask': [cropped('<mask id="crop"><rect x="80" y="30" width="20" height="60" fill="white"/></mask>', 'mask="url(#crop)"'), everyMove],
  'a group with a filter area': [cropped(`<filter id="crop" filterUnits="userSpaceOnUse" x="80" y="30" width="20" height="60">
    <feOffset/></filter>`, 'filter="url(#crop)"'), everyMove],
  'a clipped instance': [`${wide}<defs>${crop}</defs><use id="linked" href="#shape" x="240" clip-path="url(#crop)"/>`, everyMove],
  'a group with a transform that a style sheet resets': [`<style>#middle { transform: none }</style>${cropped('', 'transform="scale(2)"', tile)}`, everyMove],
  // A distance in the coordinates of the link would not be the same on the page
  'a shape in a scaled link': [`<a href="#x" transform="scale(1.5)">${tile}</a><use id="linked" href="#shape" x="240"/>`, byDistance],
  'an instance in a scaled link': [`${tile}<a href="#x" transform="scale(1.5)"><use id="linked" href="#shape" x="140"/></a>`, byDistance]
}

// The left and right edges of what is red in the saved drawing, as a box includes clipped parts
const getEdges = page => page.evaluate(async () => {
  const image = new Image()
  image.src = 'data:image/svg+xml,' + encodeURIComponent(window.svgEditor.svgCanvas.getSvgString())
  await image.decode()
  const context = new OffscreenCanvas(500, 1).getContext('2d')
  context.drawImage(image, 0, -60)
  const { data } = context.getImageData(0, 0, 500, 1)
  const isRed = x => data[x * 4] > 127 && data[x * 4 + 3] > 127
  return Array.from({ length: 499 }, (_, x) => x).filter(x => isRed(x) !== isRed(x + 1))
})

for (const [name, [content, moves]] of Object.entries(visibleParts)) {
  test(`moving everything moves the visible part of ${name} once`, async ({ page }) => {
    for (const method of moves) {
      await open(page, content)
      const before = await getEdges(page)
      expect(before).toHaveLength(4)
      const expectEdges = async (distance, message) => {
        const after = await getEdges(page)
        expect(after, `${method}, ${message}`).toHaveLength(4)
        for (const [i, x] of after.entries()) {
          expect(Math.abs(x - before[i] - distance), `${method}, ${message}: ${after}`).toBeLessThan(2)
        }
      }
      if (method === 'drag') {
        const [x, y] = await grab(page)
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.mouse.move(x + 20, y)
        await page.mouse.move(x + 40, y)
        await page.mouse.up()
      } else {
        await page.evaluate(method => window.svgEditor.svgCanvas[method](40, 0), method)
      }
      await expectEdges(40, 'moved')
      await page.locator('#tool_undo').click()
      await expectEdges(0, 'undone')
      await page.locator('#tool_redo').click()
      await expectEdges(40, 'redone')
      await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
      await expectEdges(40, 'reopened')
    }
  })
}

test('the arrow keys move a shape and its instance by the same distance', async ({ page }) => {
  await open(page, drawings['an instance'])
  const before = await places(page)
  // The shortcuts only work once the source dialog has given the focus back
  await expect.poll(() => page.evaluate(() => document.activeElement?.nodeName)).toBe('BODY')
  await page.keyboard.press('Shift+ArrowRight')
  const [source, linked] = await places(page)
  expect(source.x).toBeGreaterThan(before[0].x)
  expect(linked.x - before[1].x).toBeCloseTo(source.x - before[0].x, 3)
  await expect(page.locator('#linked')).not.toHaveAttribute('transform')
})

test('aligning a shape and its instance puts both at the same side', async ({ page }) => {
  await open(page, drawings['an instance'])
  await page.evaluate(() => window.svgEditor.svgCanvas.alignSelectedElements('l', 'page'))
  const [source, linked] = await places(page)
  // Firefox includes the outline of the page
  expect(Math.abs(source.x)).toBeLessThan(1)
  expect(linked.x).toBeCloseTo(source.x, 3)
})

test('pasting a shape and its instance keeps them next to each other', async ({ page }) => {
  await open(page, drawings['an instance'])
  const distance = () => page.locator('#svgcontent').evaluate(content => {
    const [use, rect] = ['use', 'rect'].map(name => content.querySelector(`g.layer > ${name}`).getBoundingClientRect())
    return { x: use.x - rect.x, y: use.y - rect.y }
  })
  const before = await distance()
  await page.evaluate(() => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.cutSelectedElements()
    svgCanvas.pasteElements('point', 300, 200)
  })
  const after = await distance()
  expect(after.x).toBeCloseTo(before.x, 3)
  expect(after.y).toBeCloseTo(before.y, 3)
})

test('an instance still follows a source that moves alone, and moves alone itself', async ({ page }) => {
  await open(page, drawings['an instance'])
  const before = await places(page)
  const move = id => page.evaluate(id => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.selectOnly([svgCanvas.getElement(id)], true)
    svgCanvas.moveSelectedElements(40, 20)
  }, id)
  await move('shape')
  await expectMoved(page, before, 40, 20, 'source')
  await move('linked')
  const [source, linked] = await places(page)
  expect(source.x - before[0].x).toBeCloseTo(40, 3)
  expect(source.y - before[0].y).toBeCloseTo(20, 3)
  expect(linked.x - before[1].x).toBeCloseTo(80, 3)
  expect(linked.y - before[1].y).toBeCloseTo(40, 3)
})

test('an instance moves once if the instance it is drawn from is not selected', async ({ page }) => {
  for (const method of ['moveSelectedElements', 'moveSelectedElementsInDocument']) {
    await open(page, drawings['an instance of an instance'])
    const before = await places(page)
    await page.evaluate(method => {
      const { svgCanvas } = window.svgEditor
      svgCanvas.selectOnly(['shape', 'linked'].map(id => svgCanvas.getElement(id)))
      svgCanvas[method](40, 20)
    }, method)
    await expectMoved(page, before, 40, 20, method)
    await page.locator('#tool_undo').click()
    await expectMoved(page, before, 0, 0, `${method}, undone`)
    await page.locator('#tool_redo').click()
    await expectMoved(page, before, 40, 20, `${method}, redone`)
  }
})

test('an instance of a group gets the whole move if a part of the group stays in place', async ({ page }) => {
  for (const method of ['moveSelectedElements', 'moveSelectedElementsInDocument']) {
    await open(page, `<rect id="shape" x="40" y="60" width="60" height="50"/>
      <defs><g id="middle"><use href="#shape"/><circle cx="20" cy="200" r="5"/></g></defs><use id="linked" href="#middle" x="80"/>`)
    const offset = () => page.locator('#linked').evaluate(use => {
      const { e, f } = use.transform.baseVal.consolidate()?.matrix ?? { e: 0, f: 0 }
      return [e, f]
    })
    const source = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    await page.evaluate(method => window.svgEditor.svgCanvas[method](40, 20), method)
    expect(await offset(), method).toEqual([40, 20])
    await page.locator('#tool_undo').click()
    expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()), method).toBe(source)
    await page.locator('#tool_redo').click()
    expect(await offset(), `${method}, redone`).toEqual([40, 20])
  }
})

for (const method of ['moveSelectedElements', 'moveSelectedElementsInDocument', 'drag']) {
  test(`undo puts back the connector between a shape and its instance after ${method}`, async ({ page }) => {
    await open(page, `<rect id="shape" x="40" y="60" width="60" height="50"/><use id="linked" href="#shape" x="150"/>
      <polyline id="line" points="100,85 145,85 190,85" fill="none" stroke="black"
        xmlns:se="http://svg-edit.googlecode.com" se:connector="shape linked"/>`)
    const line = page.locator('#line')
    const before = await line.getAttribute('points')
    await page.evaluate(() => {
      const { svgCanvas } = window.svgEditor
      svgCanvas.selectOnly(['shape', 'linked'].map(id => svgCanvas.getElement(id)))
    })
    if (method === 'drag') {
      const [x, y] = await grab(page)
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + 40, y + 20)
      await page.mouse.up()
    } else {
      await page.evaluate(method => window.svgEditor.svgCanvas[method](40, 20), method)
    }
    await expect(line).not.toHaveAttribute('points', before)
    await page.locator('#tool_undo').click()
    await expect(line).toHaveAttribute('points', before)
  })
}

test('a source that stays in place does not change its instance in a group', async ({ page }) => {
  await open(page, `<rect id="shape" x="40" y="60" width="60" height="50"/>
    <g><use id="linked" href="#shape" x="80"/><circle cx="300" cy="200" r="20"/></g>`)
  await page.evaluate(() => window.svgEditor.svgCanvas.alignSelectedElements('l', 'selected'))
  const [shape, linked] = await places(page)
  expect(linked.x).toBeCloseTo(shape.x, 3)
  await expect(page.locator('#linked')).not.toHaveAttribute('transform')
})

test('dragging a shape and its instance back to where they were keeps the history', async ({ page }) => {
  await open(page, drawings['an instance'])
  await page.evaluate(() => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.moveSelectedElements(40, 20)
    svgCanvas.undoMgr.undo()
    svgCanvas.selectAllInCurrentLayer()
  })
  const sizes = () => page.evaluate(() => {
    const { undoMgr } = window.svgEditor.svgCanvas
    return [undoMgr.getUndoStackSize(), undoMgr.getRedoStackSize()]
  })
  const before = await sizes()
  const [x, y] = await grab(page)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 40, y + 20)
  await page.mouse.move(x, y)
  await page.mouse.up()
  expect(await sizes()).toEqual(before)
})
