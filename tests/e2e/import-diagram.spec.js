import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('imported connectors belong to the imported diagram even when both endpoint IDs already exist', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400">
    <rect id="left" width="20" height="20"/>
    <rect id="right" x="100" width="20" height="20"/>
  </svg>`)
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const copy = canvas.importSvgString(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:se="http://svg-edit.googlecode.com" width="300" height="150">
      <circle id="left" cx="60" cy="70" r="25"/>
      <circle id="right" cx="240" cy="70" r="25"/>
      <polyline id="conn_line" se:connector="left right" points="85,70 150,70 215,70" fill="none" stroke="black"/>
    </svg>`, false, false, true)
    canvas.selectOnly([copy])
  })
  const check = async selector => {
    const line = page.locator(selector + ' polyline')
    const ids = await page.locator(selector + ' circle').evaluateAll(nodes => nodes.map(node => node.id))
    expect(ids).toHaveLength(2)
    expect(ids).not.toContain('left')
    expect(ids).not.toContain('right')
    expect(await line.getAttribute('se:connector')).toBe(ids.join(' '))
  }
  await check('#svgcontent symbol')
  await page.locator('#tool_unlink_use').click()
  await check('#svgcontent .layer')
  await page.locator('#tool_undo').click()
  await check('#svgcontent symbol')
  await page.locator('#tool_redo').click()
  await check('#svgcontent .layer')
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await check('#svgcontent .layer')
})

for (const action of ['clone', 'paste']) {
  test(`a grouped diagram keeps its own endpoints after ${action}`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" xmlns:se="http://svg-edit.googlecode.com" width="640" height="400">
      <g class="layer"><title>Layer</title><g id="chart">
        <circle id="left" cx="60" cy="70" r="25"/>
        <circle id="right" cx="240" cy="70" r="25"/>
        <polyline id="conn_line" se:connector="left right" points="85,70 150,70 215,70" fill="none" stroke="black"/>
      </g></g>
    </svg>`)
    await page.evaluate(async action => {
      const canvas = window.svgEditor.svgCanvas
      canvas.selectOnly([canvas.getElement('chart')])
      if (action === 'clone') canvas.cloneSelectedElements(20, 20)
      else {
        canvas.copySelectedElements()
        await canvas.pasteElements('in_place')
      }
    }, action)
    const group = page.locator('#svgcontent .layer > g:not(#chart)')
    const ids = await group.locator('circle').evaluateAll(nodes => nodes.map(node => node.id))
    expect(ids).toHaveLength(2)
    expect(await group.locator('polyline').getAttribute('se:connector')).toBe(ids.join(' '))
    await page.locator('#tool_undo').click()
    await expect(group).toHaveCount(0)
    await page.locator('#tool_redo').click()
    await expect(group.locator('polyline')).toHaveAttribute('se:connector', ids.join(' '))
    await expect(page.locator('#chart polyline')).toHaveAttribute('se:connector', 'left right')
  })
}
