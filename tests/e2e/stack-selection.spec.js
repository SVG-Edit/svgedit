import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

for (const [command, expected] of [
  ['front', 'acefbd'],
  ['back', 'bdacef'],
  ['Up', 'acbedf'],
  ['Down', 'badcef']
]) {
  test(`stacking a selection together: ${command}`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="250">
      <g class="layer" id="art"><title>Art</title>
        <rect id="a" width="60" height="60"/>
        <a id="b" href="detail.svg"><rect id="box" width="60" height="60"/></a>
        <rect id="c" width="60" height="60"/>
        <rect id="d" width="60" height="60"/>
        <rect id="e" width="60" height="60"/>
        <rect id="f" width="60" height="60"/>
      </g>
    </svg>`)
    const result = await page.evaluate(command => {
      const canvas = window.svgEditor.svgCanvas
      canvas.selectOnly([document.getElementById('box'), document.getElementById('d')])
      const order = () => [...document.querySelectorAll('#art > [id]')].map(el => el.id).join('')
      const depth = canvas.undoMgr.getUndoStackSize()
      if (command === 'front') canvas.moveToTopSelectedElement()
      else if (command === 'back') canvas.moveToBottomSelectedElement()
      else canvas.moveUpDownSelected(command)
      const after = order()
      const commands = canvas.undoMgr.getUndoStackSize() - depth
      canvas.undoMgr.undo()
      const undone = order()
      canvas.undoMgr.redo()
      return [after, commands, undone, order()]
    }, command)
    expect(result).toEqual([expected, 1, 'abcdef', expected])
    await expect(page.locator('#art > #b[href="detail.svg"] > #box')).toHaveCount(1)
  })
}

test('adjacent selected shapes cross one neighbour and stop at the front', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="250">
    <g class="layer" id="art"><title>Art</title>
      <rect id="lower" width="60" height="60"/>
      <rect id="upper" width="60" height="60"/>
      <rect id="away" x="130" width="60" height="60"/>
      <rect id="overlap" width="60" height="60"/>
    </g>
  </svg>`)
  const delta = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly([document.getElementById('lower'), document.getElementById('upper')])
    const before = canvas.undoMgr.getUndoStackSize()
    canvas.moveUpDownSelected('Up')
    canvas.moveUpDownSelected('Up')
    canvas.moveToTopSelectedElement()
    return canvas.undoMgr.getUndoStackSize() - before
  })
  expect(delta).toBe(1)
  await expect(page.locator('#away + #overlap + #lower + #upper')).toHaveCount(1)
})
