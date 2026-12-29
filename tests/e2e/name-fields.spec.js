import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const undoSize = (page) => page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())
const type = async (page, field, value) => {
  await page.locator(`#${field} input`).click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type(value)
}

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer"><title>Layer 1</title>
      <rect id="a" x="300" y="50" width="50" height="50"/>
      <g id="group"><rect class="old" id="shape" x="50" y="50" width="50" height="50"/></g>
      <rect id="other" x="150" y="50" width="50" height="50"/>
    </g>
  </svg>`)
  await page.locator('#tool_select').click()
})

test('typing an ID renames the shape once, also when it starts with an ID in use', async ({ page }) => {
  const dialogs = []
  page.on('dialog', dialog => {
    dialogs.push(dialog.message())
    return dialog.accept()
  })
  const shape = page.locator('#svgcontent .layer > rect').last()
  await shape.click()
  const before = await undoSize(page)
  await page.locator('#elem_id').evaluate(elem => {
    window.changes = []
    elem.addEventListener('change', () => window.changes.push(elem.value))
  })
  // The first letter alone is the ID of another shape
  await type(page, 'elem_id', 'arrow')
  await expect(shape).toHaveId('other')
  await page.keyboard.press('Enter')
  await expect(shape).toHaveId('arrow')
  await page.locator('#elem_id input').blur()
  expect(await page.evaluate(() => window.changes)).toEqual(['arrow'])
  expect(dialogs).toEqual([])
  expect(await undoSize(page)).toBe(before + 1)
  await page.locator('#tool_undo').click()
  await expect(shape).toHaveId('other')
})

for (const [field, value, read] of [
  ['elem_class', 'warm wide', elem => elem.getAttribute('class')],
  ['g_title', 'Two words', elem => elem.querySelector('title')?.textContent]
]) {
  test(`typing in ${field} is one undo step`, async ({ page }) => {
    const group = page.locator('#group')
    await page.locator('#shape').click()
    const before = await undoSize(page)
    await type(page, field, value)
    await page.locator(`#${field} input`).blur()
    await expect.poll(() => group.evaluate(read)).toBe(value)
    expect(await undoSize(page)).toBe(before + 1)
  })
}

test('Enter that confirms a choice of an input method does not rename the shape', async ({ page }) => {
  const shape = page.locator('#other')
  await shape.click()
  const before = await undoSize(page)
  await page.locator('#elem_class input').evaluate(input => {
    input.focus()
    input.value = '上'
    input.dispatchEvent(new InputEvent('input', { data: '上', isComposing: true, bubbles: true, composed: true }))
    const press = (type, isComposing) => input.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', isComposing, bubbles: true, composed: true }))
    input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
    press('keydown', true)
    input.dispatchEvent(new CompositionEvent('compositionend', { data: '上', bubbles: true }))
    press('keyup', false)
  })
  expect(await undoSize(page)).toBe(before)
  await expect(shape).not.toHaveAttribute('class')
})

test('clearing a group label removes only its own accessibility references in one step', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" aria-labelledby="caption label">
    <title id="caption">Map</title>
    <g class="layer"><title>Roads</title>
      <g id="group" aria-labelledby="label"><title id="label">Park</title>
        <rect id="shape" x="50" y="50" width="50" height="50"/>
      </g>
      <rect id="other" x="150" y="50" width="50" height="50" aria-describedby="label label2"/>
      <text id="label2" x="150" y="120">Road</text>
    </g>
  </svg>`)
  const read = () => page.evaluate(() => {
    const root = window.svgEditor.svgCanvas.getSvgContent()
    return [root.querySelector('#label')?.textContent ?? null, root.getAttribute('aria-labelledby'),
      root.querySelector('#group').getAttribute('aria-labelledby'), root.querySelector('#other').getAttribute('aria-describedby')]
  })
  const before = ['Park', 'caption label', 'label', 'label label2']
  const after = [null, 'caption', null, 'label2']
  expect(await read()).toEqual(before)
  await page.locator('#shape').click()
  const label = page.locator('#g_title input')
  await expect(label).toHaveValue('Park')
  const steps = await undoSize(page)
  await label.fill('')
  await label.blur()
  expect(await undoSize(page)).toBe(steps + 1)
  expect(await read()).toEqual(after)
  await page.locator('#tool_undo').click()
  expect(await read()).toEqual(before)
  await page.locator('#tool_redo').click()
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  expect(await read()).toEqual(after)
})
