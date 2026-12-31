import { test, expect } from './fixtures.js'
import { visitAndApproveStorage, setSvgSource } from './helpers.js'

const shape = '<rect id="shape" x="100" y="100" width="100" height="50" fill="red"'

// The group takes the stroke from its parent, and a title doesn't draw anything
const group = attributes => `<g stroke="black" stroke-width="20"><g id="shape"><title>Group</title><g>${shape.replace(' id="shape"', '')} ${attributes}/></g></g></g>`

const open = async (page, content) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><g><title>Layer 1</title>${content}</g></svg>`)
}

for (const [name, content, box] of [
  ['a width but no stroke', `${shape} stroke-width="20"/>`, { x: 100, y: 100, width: 100, height: 50 }],
  ['a stroke without a width', `${shape} stroke="black"/>`, { x: 99.5, y: 99.5, width: 101, height: 51 }],
  ['a stroke and width from its group', `<g stroke="black" stroke-width="20">${shape}/></g>`, { x: 90, y: 90, width: 120, height: 70 }],
  ['a width from its group', `<g stroke-width="20">${shape} stroke="black"/></g>`, { x: 90, y: 90, width: 120, height: 70 }],
  ['a width in mm', `${shape} stroke="black" stroke-width="25.4mm"/>`, { x: 52, y: 52, width: 196, height: 146 }],
  ['its own stroke', `${shape} stroke="black" stroke-width="20"/>`, { x: 90, y: 90, width: 120, height: 70 }],
  ['no stroke in a group with one', `<g stroke="black" stroke-width="20">${shape} stroke="none"/></g>`, { x: 100, y: 100, width: 100, height: 50 }],
  ['a group stroke that its shape turns off', group('stroke="none"'), { x: 100, y: 100, width: 100, height: 50 }],
  ['a group stroke that its shape uses', group(''), { x: 90, y: 90, width: 120, height: 70 }],
  ['a group stroke that its shape makes thinner', group('stroke-width="4"'), { x: 98, y: 98, width: 104, height: 54 }]
]) {
  test(`the box of a shape with ${name} fits its outline`, async ({ page }) => {
    await open(page, content)
    const measured = await page.evaluate(() => {
      const { x, y, width, height } = window.svgEditor.svgCanvas.getStrokedBBox([document.getElementById('shape')])
      return { x, y, width, height }
    })
    expect(measured).toEqual(box)
  })
}

test('the box of an image ignores the stroke of its group', async ({ page }) => {
  await open(page, '<g stroke="black" stroke-width="20"><image id="shape" x="100" y="100" width="100" height="50" href="data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAACAkQBADs="/></g>')
  const box = await page.evaluate(() => {
    const { x, y, width, height } = window.svgEditor.svgCanvas.getStrokedBBox([document.getElementById('shape')])
    return { x, y, width, height }
  })
  expect(box).toEqual({ x: 100, y: 100, width: 100, height: 50 })
})

test('aligning and selecting a shape uses the stroke of its group', async ({ page }) => {
  await open(page, `<g stroke="black" stroke-width="20">${shape}/></g>`)
  const { frame, left } = await page.evaluate(() => {
    const { svgCanvas } = window.svgEditor
    const elem = document.getElementById('shape')
    svgCanvas.selectOnly([elem], true)
    const { x, y, width, height } = svgCanvas.selectorManager.requestSelector(elem).selectorRect.getBBox()
    svgCanvas.alignSelectedElements('l', 'page')
    return { frame: { x, y, width, height }, left: svgCanvas.getStrokedBBox([elem]).x }
  })
  // The frame has a margin of 1 around the outline
  expect(frame).toEqual({ x: 89, y: 89, width: 122, height: 72 })
  expect(left).toBeCloseTo(0, 1)
})

for (const fixed of [false, true]) {
  test(`a percentage ${fixed ? 'non-scaling ' : ''}stroke fits the selection and aligns to the page at 200%`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="560" height="80">
      <g stroke="red" stroke-width="3%"><title>Layer 1</title>
        <rect id="shape" x="40" y="20" width="100" height="40" ${fixed ? 'vector-effect="non-scaling-stroke"' : ''}/>
      </g></svg>`)
    const result = await page.locator('#shape').evaluate(elem => {
      const editor = window.svgEditor
      const { svgCanvas } = editor
      svgCanvas.setZoom(2)
      editor.updateCanvas(true)
      svgCanvas.selectOnly([elem], true)
      const box = svgCanvas.getStrokedBBox([elem])
      const frame = svgCanvas.selectorManager.requestSelector(elem).selectorRect.getBBox()
      svgCanvas.alignSelectedElements('l', 'page')
      return { width: box.width, frame: frame.width, left: elem.x.baseVal.value }
    })
    // The normalized diagonal is 400 units, so 3% paints a 12-unit stroke.
    const pixels = fixed ? 12 : 24
    expect(result.width).toBeCloseTo(100 + pixels / 2)
    expect(result.frame).toBeCloseTo(200 + pixels + 2)
    expect(result.left).toBeCloseTo(pixels / 4, 1)
  })
}

test('a percentage stroke uses the nested viewBox', async ({ page }) => {
  await open(page, `<svg width="200" height="200" viewBox="0 0 100 100">
    <rect id="nestedRect" x="10" y="10" width="60" height="60" stroke="red" stroke-width="10%"/>
  </svg>`)
  const width = await page.locator('#nestedRect').evaluate(elem => window.svgEditor.svgCanvas.getStrokedBBox([elem]).width)
  expect(width).toBeCloseTo(70)
})
