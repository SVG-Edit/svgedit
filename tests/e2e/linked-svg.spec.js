import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('ungroup preserves inherited paint on linked SVG shapes', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <symbol id="painted" fill="red">
        <rect x="80" y="80" width="32" height="28"/>
        <rect x="128" y="80" width="24" height="28" fill="blue" stroke="none"/>
      </symbol>
    </defs>
    <g class="layer">
      <title>Layer 1</title>
      <use id="linked" href="#painted" fill="green" stroke="purple"/>
    </g>
  </svg>`)

  await page.locator('#linked').click({ button: 'right', position: { x: 12, y: 12 } })
  await page.locator('#cmenu_canvas a[href="#ungroup"]').click()
  await expect(page.locator('#linked')).toHaveCount(0)

  const inherited = page.locator('#svgcontent g.layer > rect[width="32"]')
  await expect(inherited).toHaveCSS('fill', 'rgb(255, 0, 0)')
  await expect(inherited).toHaveCSS('stroke', 'rgb(128, 0, 128)')

  const explicit = page.locator('#svgcontent g.layer > rect[width="24"]')
  await expect(explicit).toHaveCSS('fill', 'rgb(0, 0, 255)')
  await expect(explicit).toHaveCSS('stroke', 'none')
})

test('ungroup keeps the palette color applied to an imported SVG', async ({ page }) => {
  await visitAndApproveStorage(page)
  await page.locator('#main_button').click()
  const chooserPromise = page.waitForEvent('filechooser')
  await page.locator('#tool_import').click()
  const chooser = await chooserPromise
  await chooser.setFiles({
    name: 'rectangle.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg width="80" height="60" xmlns="http://www.w3.org/2000/svg"><rect x="10" y="10" width="30" height="20"/></svg>')
  })

  const linked = page.locator('#svgcontent g.layer > use')
  await linked.click()
  await page.locator('#palette #js-se-palette [data-rgb="#ff0000"]').click()
  await expect(linked).toHaveAttribute('fill', '#ff0000')
  await linked.click({ button: 'right' })
  await page.locator('#cmenu_canvas a[href="#ungroup"]').click()
  await expect(linked).toHaveCount(0)
  await expect(page.locator('#svgcontent g.layer > rect')).toHaveCSS('fill', 'rgb(255, 0, 0)')
})
