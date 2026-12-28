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
  // The first letter alone is the ID of another shape
  await type(page, 'elem_id', 'arrow')
  await expect(shape).toHaveId('other')
  await page.keyboard.press('Enter')
  await expect(shape).toHaveId('arrow')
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
