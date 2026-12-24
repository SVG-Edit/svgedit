import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('buttons that apply to the selection', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
      <g class="layer"><title>Layer 1</title>
        <rect id="plain" x="20" y="20" width="60" height="40" fill="teal"/>
        <rect id="other" x="120" y="20" width="60" height="40" fill="orange"/>
        <a id="link" href="https://example.com/old"><rect id="linked" x="20" y="120" width="60" height="40" fill="red"/></a>
        <a id="empty" href=""><rect id="unset" x="120" y="120" width="60" height="40" fill="blue"/></a>
      </g>
    </svg>`)
    page.on('dialog', dialog => dialog.accept('https://example.com/new'))
  })

  test('make a link of a shape that has none', async ({ page }) => {
    await page.locator('#plain').click()
    await page.locator('#tool_make_link').click()
    await expect(page.locator('#svgcontent a[href="https://example.com/new"] > #plain')).toHaveCount(1)
    await expect(page.locator('#link_url')).toHaveValue('https://example.com/new')
    await expect(page.locator('#tool_make_link')).toBeHidden()

    await page.locator('#tool_undo').click()
    await expect(page.locator('#svgcontent .layer > #plain')).toHaveCount(1)
  })

  test('no new link for a shape that has one', async ({ page }) => {
    await page.locator('#linked').click()
    await expect(page.locator('#link_url')).toHaveValue('https://example.com/old')
    await expect(page.locator('#tool_make_link')).toBeHidden()

    await page.locator('#unset').click()
    await expect(page.locator('#link_url')).toHaveValue('')
    await expect(page.locator('#tool_make_link')).toBeHidden()

    await page.locator('#plain').click()
    await expect(page.locator('#tool_make_link')).toBeVisible()
  })

  test('make a link of several shapes', async ({ page }) => {
    await page.locator('#plain').click()
    await page.locator('#other').click({ modifiers: ['Shift'] })
    await page.locator('#tool_make_link_multi').click()
    await expect(page.locator('#svgcontent a[href="https://example.com/new"] > rect')).toHaveCount(2)
  })

  test('no new link around, inside or together with a link', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
      <g class="layer"><title>Layer 1</title>
        <rect id="plain" x="20" y="20" width="60" height="40" fill="teal"/>
        <g id="around"><a href="https://example.com/a"><rect id="deep" x="20" y="120" width="60" height="40" fill="red"/></a></g>
        <a id="pair" href="https://example.com/b"><rect id="one" x="120" y="120" width="60" height="40" fill="blue"/><rect id="two" x="200" y="120" width="60" height="40" fill="blue"/></a>
      </g>
    </svg>`)
    const select = (...ids) => page.evaluate(ids => {
      window.svgEditor.svgCanvas.selectOnly(ids.map(id => document.getElementById(id)), true)
    }, ids)
    for (const id of ['around', 'deep', 'pair', 'one']) {
      await select('plain')
      await expect(page.locator('#tool_make_link')).toBeVisible()
      await select(id)
      await expect(page.locator('#tool_make_link')).toBeHidden()
    }
    await select('plain', 'around')
    await expect(page.locator('#tool_delete_multi')).toBeVisible()
    await expect(page.locator('#tool_make_link_multi')).toBeHidden()
  })

  test('change the address of a link around several shapes', async ({ page }) => {
    await page.locator('#plain').click()
    await page.locator('#other').click({ modifiers: ['Shift'] })
    await page.locator('#tool_make_link_multi').click()
    await expect(page.locator('#link_url')).toBeVisible()
    await expect(page.locator('#link_url')).toHaveValue('https://example.com/new')
    await page.locator('#link_url').fill('https://example.com/newer')
    await page.locator('#link_url').press('Tab')
    await expect(page.locator('#svgcontent a[href="https://example.com/newer"] > rect')).toHaveCount(2)
  })

  test('convert to a path and reorient', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
      <g class="layer"><title>Layer 1</title>
        <rect id="rect" x="20" y="20" width="60" height="40" fill="teal"/>
        <path id="path" d="M120 20h60v40h-60z" fill="orange"/>
        <g id="group"><rect id="child" x="20" y="120" width="60" height="40" fill="red"/></g>
      </g>
    </svg>`)
    for (const [selector, toPath, reorient] of [['#rect', true, false], ['#path', false, true], ['#child', false, false], ['#rect', true, false]]) {
      await page.locator(selector).click()
      await expect(page.locator('#tool_topath')).toBeVisible({ visible: toPath })
      await expect(page.locator('#tool_reorient')).toBeVisible({ visible: reorient })
    }
  })
})
