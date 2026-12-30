import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const load = async (page, content) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <defs>
      <filter id="soft"><feGaussianBlur in="SourceGraphic" stdDeviation="2" /></filter>
      <filter id="uneven">
        <feGaussianBlur in="SourceGraphic" stdDeviation="2 5" />
      </filter>
    </defs>
    <g class="layer"><title>Layer 1</title>${content}</g>
  </svg>`)
}

const ungroup = async (page) => {
  await page.evaluate(() => {
    window.svgEditor.svgCanvas.addToSelection([document.getElementById('group')], true)
  })
  const steps = () => page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())
  const before = await steps()
  await page.locator('#tool_ungroup').click()
  await expect(page.locator('#group')).toHaveCount(0)
  expect(await steps()).toBe(before + 1)
}

test('one undo restores the opacity of a group', async ({ page }) => {
  await load(page, `<g id="group" opacity="0.5">
    <rect id="plain" x="50" y="50" width="50" height="50" fill="#ff0000" />
    <rect id="own" x="150" y="50" width="50" height="50" fill="#ff0000" opacity="0.4" />
  </g>`)
  await ungroup(page)
  await expect(page.locator('#plain')).toHaveAttribute('opacity', '0.5')
  await expect(page.locator('#own')).toHaveAttribute('opacity', '0.2')

  await page.locator('#tool_undo').click()
  await expect(page.locator('#group')).toHaveAttribute('opacity', '0.5')
  await expect(page.locator('#plain')).not.toHaveAttribute('opacity')
  await expect(page.locator('#own')).toHaveAttribute('opacity', '0.4')
})

test('ungrouping keeps the blur on every child', async ({ page }) => {
  await load(page, `<g id="group" filter="url(#soft)">
    <rect id="first" x="50" y="50" width="50" height="50" fill="#ff0000" />
    <rect id="second" x="150" y="50" width="50" height="50" fill="#ff0000" />
  </g>`)
  const blurOf = (id) => page.evaluate((id) => (
    Number(window.svgEditor.svgCanvas.getBlur(document.getElementById(id)))
  ), id)
  await ungroup(page)
  expect(await blurOf('first')).toBe(2)
  expect(await blurOf('second')).toBe(2)

  await page.locator('#tool_undo').click()
  await expect(page.locator('#group')).toHaveAttribute('filter', 'url(#soft)')
  await expect(page.locator('#first')).not.toHaveAttribute('filter')
  await expect(page.locator('#second')).not.toHaveAttribute('filter')
  expect(await blurOf('group')).toBe(2)

  await page.locator('#tool_redo').click()
  expect(await blurOf('first')).toBe(2)
  expect(await blurOf('second')).toBe(2)
})

test('combining blurs leaves other users of the filter alone', async ({ page }) => {
  await load(page, `<g id="group" filter="url(#uneven)">
    <rect id="blurred" x="50" y="50" width="50" height="50" fill="#ff0000" filter="url(#soft)" />
    <rect id="plain" x="150" y="50" width="50" height="50" fill="#ff0000" />
  </g>
  <rect id="other" x="250" y="50" width="50" height="50" fill="#ff0000" filter="url(#soft)" />`)
  const blurOf = (id) => page.evaluate((id) => (
    window.svgEditor.svgCanvas.getBlur(document.getElementById(id))
  ), id)
  await ungroup(page)

  expect(await blurOf('blurred')).toBe('4 7')
  expect(await blurOf('plain')).toBe('2 5')
  expect(await blurOf('other')).toBe('2')
  await expect(page.locator('#soft')).not.toHaveAttribute('x')

  await page.locator('#tool_undo').click()
  await expect(page.locator('#blurred')).toHaveAttribute('filter', 'url(#soft)')
  expect(await blurOf('blurred')).toBe('2')
})

test('a nested group and a hidden child keep their look', async ({ page }) => {
  await load(page, `<g id="group" opacity="0.5">
    <g id="nested"><rect id="nested-shape" x="50" y="50" width="50" height="50" /></g>
    <rect id="hidden" x="150" y="50" width="50" height="50" opacity="0" />
  </g>`)
  await ungroup(page)
  await expect(page.locator('#nested')).toHaveAttribute('opacity', '0.5')
  await expect(page.locator('#hidden')).toHaveAttribute('opacity', '0')
})

test('ungrouping reads inline styles', async ({ page }) => {
  await load(page, `<g id="group">
    <rect id="plain" x="50" y="50" width="50" height="50" />
  </g>`)
  await page.evaluate(() => {
    Object.assign(document.getElementById('group').style, { opacity: '50%', filter: 'url(#soft)' })
    Object.assign(document.getElementById('plain').style, { fill: 'red', opacity: '0.4' })
  })
  const plain = page.locator('#plain')
  const style = await plain.getAttribute('style')
  await ungroup(page)
  await expect(plain).toHaveCSS('opacity', '0.2')
  await expect(plain).toHaveAttribute('filter', 'url(#plain_blur)')

  await page.locator('#tool_undo').click()
  await expect(plain).toHaveAttribute('style', style)
  await expect(plain).not.toHaveAttribute('filter')
  await expect(plain).not.toHaveAttribute('opacity')
})

test('entering a rotated group does not fade its children', async ({ page }) => {
  await load(page, `<g id="group" opacity="0.5" transform="rotate(20 125 75)">
    <rect id="plain" x="50" y="50" width="50" height="50" fill="#ff0000" />
    <rect id="own" x="150" y="50" width="50" height="50" fill="#ff0000" />
  </g>`)
  await page.locator('#plain').dblclick()
  await expect(page.locator('#group')).not.toHaveAttribute('transform')
  await expect(page.locator('#group')).toHaveAttribute('opacity', '0.5')
  await expect(page.locator('#plain')).not.toHaveAttribute('opacity')
})

test('ungrouping keeps fractional opacity through redo and reopening', async ({ page }) => {
  await load(page, `<g id="group" opacity="50%">
    <rect id="faint" width="50" height="50" opacity="0.8%"/>
    <rect id="other" x="60" width="50" height="50" opacity="0.375"/>
  </g>`)
  const values = () => page.locator('#faint, #other').evaluateAll(rects =>
    rects.map(rect => Number(getComputedStyle(rect).opacity)))
  await ungroup(page)
  expect(await values()).toEqual([0.004, 0.1875])
  await page.locator('#tool_undo').click()
  await expect(page.locator('#group > #faint')).toHaveAttribute('opacity', '0.8%')
  await page.locator('#tool_redo').click()
  expect(await values()).toEqual([0.004, 0.1875])
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  expect(await values()).toEqual([0.004, 0.1875])
})

test('trailing decimal opacity renders consistently before and after ungrouping', async ({ page }) => {
  await load(page, `<g id="group" opacity="1.e-1">
    <rect id="zero" width="50" height="50" opacity="0."/>
    <rect id="plain" x="60" width="50" height="50"/>
  </g>`)
  await expect(page.locator('#group')).toHaveCSS('opacity', '0.1')
  await expect(page.locator('#zero')).toHaveCSS('opacity', '0')
  await ungroup(page)
  await expect(page.locator('#plain')).toHaveCSS('opacity', '0.1')
  await expect(page.locator('#zero')).toHaveCSS('opacity', '0')
})
