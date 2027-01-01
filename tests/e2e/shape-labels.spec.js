import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('edit a shape title and label a path without changing either ID', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <rect id="park" x="15" y="20" width="60" height="60" aria-labelledby="caption">
      <title id="caption">Park</title><desc>Open daily</desc>
    </rect>
    <path id="water" d="M120 20h60v60h-60z"/>
  </svg>`)
  const input = page.locator('#g_title input')
  const park = page.locator('#park')
  await park.click()
  await expect(input).toBeVisible()
  await expect(input).toHaveValue('Park')
  await input.fill('North & South')
  await input.blur()
  await expect(park.locator('title#caption')).toHaveText('North & South')
  await page.locator('#tool_undo').click()
  await expect(park.locator('title')).toHaveText('Park')
  await page.locator('#tool_redo').click()
  await page.locator('#water').click()
  await expect(input).toHaveValue('')
  await input.fill('Lake')
  await input.press('Enter')
  await expect(page.locator('#water > title')).toHaveText('Lake')
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await expect(park).toHaveAttribute('aria-labelledby', 'caption')
  await expect(park.locator('title#caption')).toHaveText('North & South')
  await expect(park.locator('desc')).toHaveText('Open daily')
  await expect(page.locator('#water > title')).toHaveText('Lake')
})

test('image titles stay separate from the URL and the group label', async ({ page }) => {
  await visitAndApproveStorage(page)
  const src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <image id="portrait" x="20" y="20" width="60" height="60" href="${src}"/>
    <g id="icons"><title>Icons</title><circle id="dot" cx="150" cy="50" r="20"/></g>
  </svg>`)
  const input = page.locator('#g_title input')
  await page.locator('#portrait').click()
  await expect(input).toBeVisible()
  await input.fill('Portrait')
  await input.blur()
  await expect(page.locator('#portrait > title')).toHaveText('Portrait')
  await expect(page.locator('#portrait')).toHaveAttribute('href', src)
  await page.locator('#dot').click()
  await expect(input).toHaveValue('Icons')
  await page.locator('#portrait').click({ modifiers: ['Shift'] })
  await expect(input).toBeHidden()
})

test('inline markup keeps the words in titles and descriptions separated after reopening', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">
    <desc>Map of <tspan>London</tspan> in winter</desc>
    <rect id="park" width="40" height="40"><title>North <tspan>Park</tspan> entrance</title></rect>
  </svg>`)
  const check = async () => {
    expect(await page.locator('#svgcontent > desc').textContent()).toBe('Map of London in winter')
    expect(await page.locator('#park > title').textContent()).toBe('North Park entrance')
  }
  await check()
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await check()
})

test('unwrapping labels and reopening keeps spacing without padding layer names', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">
    <desc>  Map of <unknown>London</unknown> in winter  </desc>
    <g class="layer" id="roads"><title>  Roads  </title>
      <text id="sign" y="30"><title>  Exit  </title><desc>  Turn left  </desc>Exit</text>
    </g>
  </svg>`)
  const check = async () => {
    expect(await page.locator('#svgcontent > desc, #roads > title, #sign > title, #sign > desc').allTextContents())
      .toEqual(['  Map of London in winter  ', 'Roads', '  Exit  ', '  Turn left  '])
  }
  await check()
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await check()
})
