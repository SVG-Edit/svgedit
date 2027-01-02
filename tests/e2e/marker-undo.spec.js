import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const setMarker = (page, position, value) => page.evaluate(([position, value]) => {
  document.getElementById(`${position}_marker_list_opts`).dispatchEvent(
    new CustomEvent('change', { detail: { value } })
  )
}, [position, value])

// The type of the marker that the shape shows, or null when it shows none
const markerType = (page, position, id = 'shape') => page.evaluate(([position, id]) => {
  const url = document.getElementById(id).getAttribute(`marker-${position}`)
  const marker = url && document.getElementById(url.slice(5, -1))
  return marker?.getAttribute('se_type') ?? null
}, [position, id])

const undoSize = (page) => page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())

const select = (page, id) => page.evaluate((id) => {
  window.svgEditor.svgCanvas.selectOnly([document.getElementById(id)], true)
}, id)

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer">
      <title>Layer 1</title>
      <line id="shape" x1="100" y1="100" x2="300" y2="200" stroke="#ff0000" stroke-width="5"/>
    </g>
  </svg>`)
  await select(page, 'shape')
})

test('undo brings back a removed arrowhead', async ({ page }) => {
  await setMarker(page, 'end', 'rightarrow')
  await page.evaluate(() => window.svgEditor.svgCanvas.setStrokeWidth(8))
  const before = await undoSize(page)
  await setMarker(page, 'end', 'nomarker')
  expect(await markerType(page, 'end')).toBe(null)
  expect(await undoSize(page)).toBe(before + 1)

  await page.locator('#tool_undo').click()
  expect(await markerType(page, 'end')).toBe('rightarrow')
  await expect(page.locator('#shape')).toHaveAttribute('stroke-width', '8')
  await page.locator('#tool_redo').click()
  expect(await markerType(page, 'end')).toBe(null)
})

test('undo goes back to the previous kind of arrowhead', async ({ page }) => {
  await setMarker(page, 'end', 'rightarrow')
  await setMarker(page, 'end', 'box')
  expect(await markerType(page, 'end')).toBe('box')

  await page.locator('#tool_undo').click()
  expect(await markerType(page, 'end')).toBe('rightarrow')
  await page.locator('#tool_undo').click()
  expect(await markerType(page, 'end')).toBe(null)
  await page.locator('#tool_redo').click()
  expect(await markerType(page, 'end')).toBe('rightarrow')
  await page.locator('#tool_redo').click()
  expect(await markerType(page, 'end')).toBe('box')
})

test('choosing no marker for a shape without one adds nothing to undo', async ({ page }) => {
  const before = await undoSize(page)
  await setMarker(page, 'start', 'nomarker')
  expect(await undoSize(page)).toBe(before)
})

test('choosing the same arrowhead again adds nothing to undo', async ({ page }) => {
  await setMarker(page, 'end', 'rightarrow')
  const before = await undoSize(page)
  await setMarker(page, 'end', 'rightarrow')
  expect(await undoSize(page)).toBe(before)
})

test('a quoted marker reference keeps the arrowhead linked to its line', async ({ page }) => {
  await setMarker(page, 'end', 'rightarrow')
  const svg = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  const reference = 'url( \'#mkr_end_shape\' )'
  await setSvgSource(page, svg.replace('url(#mkr_end_shape)', reference))
  await select(page, 'shape')
  await expect(page.locator('#shape')).toHaveAttribute('marker-end', reference)

  await page.evaluate(() => window.svgEditor.svgCanvas.setColor('stroke', '#0000ff'))
  expect.soft(await page.locator('#mkr_end_shape path').getAttribute('fill')).toBe('#0000ff')
  const before = await undoSize(page)
  await setMarker(page, 'end', 'rightarrow')
  expect(await undoSize(page)).toBe(before)
})

test('undo and redo a new arrowhead on a renamed shape', async ({ page }) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await setMarker(page, 'end', 'rightarrow')
  await page.evaluate(() => window.svgEditor.svgCanvas.changeSelectedAttribute('id', 'renamed'))
  await setMarker(page, 'end', 'box')
  await page.locator('#tool_undo').click()
  expect(await markerType(page, 'end', 'renamed')).toBe('rightarrow')
  await page.locator('#tool_redo').click()
  expect(await markerType(page, 'end', 'renamed')).toBe('box')
  expect(errors).toEqual([])
})

test('undo brings back a removed arrowhead after saving', async ({ page }) => {
  await setMarker(page, 'start', 'mcircle')
  await setMarker(page, 'start', 'nomarker')
  await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await page.locator('#tool_undo').click()
  expect(await markerType(page, 'start')).toBe('mcircle')
})

test('redo shows the arrowhead again after saving in between', async ({ page }) => {
  const save = () => page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await setMarker(page, 'end', 'rightarrow')
  await setMarker(page, 'end', 'box')
  for (const [button, type] of [
    ['undo', 'rightarrow'], ['undo', null], ['redo', 'rightarrow'], ['redo', 'box'], ['undo', 'rightarrow']
  ]) {
    await page.locator(`#tool_${button}`).click()
    expect(await markerType(page, 'end')).toBe(type)
    expect((await save()).includes('<marker')).toBe(type !== null)
  }
})

test('choosing no middle marker leaves a line as it is', async ({ page }) => {
  await setMarker(page, 'mid', 'nomarker')
  await expect(page.locator('#svgcontent line#shape')).toHaveCount(1)
})

test('removing an arrowhead keeps it on the other shapes that use it', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <defs><marker id="arrow" viewBox="0 0 10 10" refX="5" refY="5"><path d="M0,0 L10,5 L0,10 Z"/></marker></defs>
    <g class="layer">
      <title>Layer 1</title>
      <line id="shape" x1="100" y1="100" x2="300" y2="200" stroke="#ff0000" marker-end="url(#arrow)"/>
      <line id="other" x1="100" y1="200" x2="300" y2="300" stroke="#ff0000" marker-end="url(#arrow)"/>
    </g>
  </svg>`)
  await select(page, 'shape')
  await setMarker(page, 'end', 'nomarker')
  await expect(page.locator('#shape')).not.toHaveAttribute('marker-end')
  await expect(page.locator('#other')).toHaveAttribute('marker-end', 'url(#arrow)')
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  expect(saved).toContain('<marker')
  await expect(page.locator('#svgcontent #arrow')).toHaveCount(1)

  await page.locator('#tool_undo').click()
  await expect(page.locator('#shape')).toHaveAttribute('marker-end', 'url(#arrow)')
})

test('undo removes a new start marker and leaves the shared end marker alone', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <defs><marker id="mkr_end_owner" se_type="rightarrow"><path d="M0,0 L3,5 Z" fill="#f00"/></marker></defs>
    <g class="layer">
      <title>Layer 1</title>
      <line id="owner" x1="100" y1="100" x2="300" y2="200" stroke="#f00" marker-end="url(#mkr_end_owner)"/>
      <line id="borrower" x1="100" y1="200" x2="300" y2="300" stroke="#00f" marker-end="url(#mkr_end_owner)"/>
    </g>
  </svg>`)
  await select(page, 'borrower')
  const borrower = page.locator('#svgcontent #borrower')
  const before = await undoSize(page)
  await setMarker(page, 'start', 'box')
  expect(await undoSize(page)).toBe(before + 1)
  await expect(borrower).toHaveAttribute('marker-end', 'url(#mkr_end_owner)')

  await page.locator('#tool_undo').click()
  await expect(borrower).not.toHaveAttribute('marker-start')
  await expect(borrower).toHaveAttribute('marker-end', 'url(#mkr_end_owner)')
  await page.locator('#tool_redo').click()
  expect(await markerType(page, 'start', 'borrower')).toBe('box')
  await expect(borrower).toHaveAttribute('marker-end', 'url(#mkr_end_owner)')
})

test('removing the arrowhead of a cloned shape keeps it on the other clones', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer">
      <title>Layer 1</title>
      <line id="one" x1="100" y1="100" x2="300" y2="200" stroke="#ff0000"/>
      <line id="two" x1="100" y1="200" x2="300" y2="300" stroke="#ff0000"/>
    </g>
  </svg>`)
  for (const id of ['one', 'two']) {
    await select(page, id)
    await setMarker(page, 'end', 'rightarrow')
  }
  const clones = await page.evaluate(() => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.selectOnly(['one', 'two'].map(id => document.getElementById(id)))
    svgCanvas.cloneSelectedElements(20, 20)
    return svgCanvas.getSelectedElements().map(({ id }) => id)
  })
  expect(clones).toHaveLength(2)
  const shapes = ['one', 'two', ...clones]
  for (const id of shapes) {
    await select(page, id)
    await setMarker(page, 'end', 'nomarker')
    for (const other of shapes) {
      expect(await markerType(page, 'end', other)).toBe(other === id ? null : 'rightarrow')
    }
    await page.locator('#tool_undo').click()
    expect(await markerType(page, 'end', id)).toBe('rightarrow')
  }
})

for (const [line, layerStroke, stroke, id] of [
  ['a line in its own color', '', 'stroke="#000080"', 'other'],
  ['a line in the color of the layer', 'stroke="#ff0000"', '', 'other'],
  ['a line whose id is the end of the other id', '', 'stroke="#000080"', 'east']
]) {
  test(`undo keeps the color of an arrowhead shared with ${line}`, async ({ page }) => {
    await setMarker(page, 'end', 'rightarrow')
    const defs = await page.evaluate(() => (
      document.querySelector('#svgcontent #mkr_end_shape').outerHTML.replace('mkr_end_shape', 'mkr_end_route_east')
    ))
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
      <defs>${defs}</defs>
      <g class="layer" ${layerStroke}>
        <title>Layer 1</title>
        <line id="route_east" x1="100" y1="100" x2="300" y2="200" stroke="#ff0000" marker-end="url(#mkr_end_route_east)"/>
        <line id="${id}" x1="100" y1="200" x2="300" y2="300" ${stroke} marker-end="url(#mkr_end_route_east)"/>
      </g>
    </svg>`)
    const arrow = page.locator('#mkr_end_route_east > path')
    await select(page, id)
    await setMarker(page, 'end', 'nomarker')
    for (const button of ['undo', 'redo', 'undo']) {
      await page.locator(`#tool_${button}`).click()
      await expect(arrow).toHaveAttribute('fill', '#ff0000')
      await expect(arrow).toHaveAttribute('stroke', '#ff0000')
    }
  })
}

test('undo keeps the color of a replaced arrowhead shared with a line whose id starts with a number', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer">
      <title>Layer 1</title>
      <line id="east" x1="100" y1="100" x2="300" y2="200" stroke="#ff0000"/>
      <line id="2_east" x1="100" y1="200" x2="300" y2="300" stroke="#000080"/>
    </g>
  </svg>`)
  await select(page, 'east')
  await setMarker(page, 'end', 'box')
  await setMarker(page, 'end', 'rightarrow')
  const getColor = () => page.evaluate(() => {
    const url = document.getElementById('east').getAttribute('marker-end')
    document.getElementById('2_east').setAttribute('marker-end', url)
    return document.getElementById(url.slice(5, -1)).firstElementChild.getAttribute('fill')
  })
  expect(await getColor()).toBe('#ff0000')
  await select(page, '2_east')
  await setMarker(page, 'end', 'nomarker')
  await page.locator('#tool_undo').click()
  expect(await getColor()).toBe('#ff0000')
})

test('an arrowhead follows the color of its line, also on undo and redo', async ({ page }) => {
  await setMarker(page, 'end', 'rightarrow')
  const arrow = page.locator('#mkr_end_shape > path')
  await page.evaluate(() => window.svgEditor.svgCanvas.setColor('stroke', '#008000'))
  await expect(arrow).toHaveAttribute('fill', '#008000')
  await page.locator('#tool_undo').click()
  await expect(arrow).toHaveAttribute('fill', '#ff0000')
  await page.locator('#tool_redo').click()
  await expect(arrow).toHaveAttribute('fill', '#008000')
})
