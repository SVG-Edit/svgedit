import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const xhtml = 'xmlns="http://www.w3.org/1999/xhtml"'

// Labels as draw.io and Mermaid write them
const drawings = {
  'draw.io': `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">
    <rect id="box" x="40" y="100" width="120" height="60" fill="#dae8fc" stroke="#6c8ebf"/>
    <switch>
      <foreignObject width="100%" height="100%" style="overflow: visible; text-align: left;">
        <div ${xhtml} style="display: flex; align-items: unsafe center; justify-content: unsafe center; width: 118px; height: 1px; padding-top: 130px; margin-left: 41px;">
          <div style="box-sizing: border-box; font-size: 0px; text-align: center;">
            <div class="label" style="display: inline-block; font-size: 12px; font-family: Helvetica; color: #ff0000; line-height: 1.2; pointer-events: all;">Hello</div>
          </div>
        </div>
      </foreignObject>
      <text x="100" y="134" text-anchor="middle">Hello</text>
    </switch>
  </svg>`,
  Mermaid: `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200" viewBox="0 0 300 200">
    <style>p { margin: 0; }</style>
    <rect id="box" x="40" y="60" width="200" height="72" fill="#ececff"/>
    <foreignObject x="40" y="72" width="200" height="48">
      <div ${xhtml} style="display: table-cell; white-space: break-spaces; line-height: 1.5; max-width: 200px; text-align: center; width: 200px;"
        ><p class="label" style="color: #ff0000; font-size: 16px;">A label that is too long for one line</p></div>
    </foreignObject>
  </svg>`
}

const look = page => page.locator('#svgcontent').evaluate(svg => {
  const label = svg.querySelector('.label')
  const range = document.createRange()
  range.selectNodeContents(label)
  const text = range.getBoundingClientRect()
  const box = svg.querySelector('#box').getBoundingClientRect()
  return {
    // Fonts differ a little, so allow a few pixels
    centered: Math.abs(text.x + text.width / 2 - box.x - box.width / 2) < 3 &&
      Math.abs(text.y + text.height / 2 - box.y - box.height / 2) < 3,
    color: getComputedStyle(label).color,
    size: getComputedStyle(label).fontSize
  }
})

for (const [program, source] of Object.entries(drawings)) {
  test(`labels from ${program} keep their place and look when opening and saving`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, source)
    const expected = { centered: true, color: 'rgb(255, 0, 0)', size: program === 'Mermaid' ? '16px' : '12px' }
    expect(await look(page)).toEqual(expected)

    const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    await page.reload()
    await setSvgSource(page, saved)
    expect(await look(page)).toEqual(expected)
  })
}
