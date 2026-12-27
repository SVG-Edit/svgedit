import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('a cloned group keeps its own instances after the original is deleted', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer"><title>Layer 1</title>
      <circle id="outside" cx="20" cy="100" r="10"/>
      <g id="original">
        <rect id="tile" x="20" y="20" width="30" height="20" fill="red"/>
        <use href="#tile" x="60"/>
        <use href="#outside" x="120"/>
      </g>
    </g>
  </svg>`)
  await page.locator('#tile').click()
  await page.locator('#tool_clone').click()

  const copy = page.locator('#svgcontent .layer > g:not(#original)')
  const id = await copy.locator('rect').getAttribute('id')
  expect(id).not.toBe('tile')
  const check = async () => {
    await expect(copy.locator('use').first()).toHaveAttribute('href', `#${id}`)
    await expect(copy.locator('use').last()).toHaveAttribute('href', '#outside')
    expect(await copy.locator('use').first().evaluate(use => use.getBBox().width)).toBe(30)
  }
  await check()
  await expect(page.locator('#original use').first()).toHaveAttribute('href', '#tile')
  await page.locator('#tool_undo').click()
  await expect(copy).toHaveCount(0)
  await page.locator('#tool_redo').click()
  await check()

  const saved = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly([canvas.getElement('original')], true)
    canvas.deleteSelectedElements()
    return canvas.getSvgString()
  })
  await visitAndApproveStorage(page)
  await setSvgSource(page, saved)
  await expect(page.locator('#original')).toHaveCount(0)
  await check()
})
