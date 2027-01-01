import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('rounding shape coordinates keeps the frequencies and transfer curves of filters', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
    <defs><filter id="noise" filterUnits="userSpaceOnUse">
      <feTurbulence baseFrequency="0.0045" numOctaves="3"/>
      <feComponentTransfer><feFuncR type="gamma" amplitude="0.635" exponent="1.725" offset="0.004"/></feComponentTransfer>
      <feGaussianBlur stdDeviation="1.125"/>
      <feMorphology radius="0.275"/>
      <feDisplacementMap in2="SourceGraphic" scale="0.004"/>
      <feDropShadow stdDeviation="0.125 0.375"/>
    </filter></defs>
    <rect id="tile" x="21.375" width="300" height="200" filter="url(#noise)"/>
  </svg>`)
  const saved = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setSvgOption('round_digits', 2)
    return canvas.getSvgString()
  })
  await setSvgSource(page, saved)
  const values = await page.locator('#noise').evaluate(filter => {
    const curve = filter.querySelector('feFuncR')
    return [filter.querySelector('feTurbulence').getAttribute('baseFrequency'),
      ...['amplitude', 'exponent', 'offset'].map(name => curve.getAttribute(name)),
      filter.querySelector('feGaussianBlur').getAttribute('stdDeviation'),
      filter.querySelector('feMorphology').getAttribute('radius'),
      filter.querySelector('feDisplacementMap').getAttribute('scale'),
      filter.querySelector('feDropShadow').getAttribute('stdDeviation')]
  })
  expect(values).toEqual(['0.0045', '0.635', '1.725', '0.004', '1.125', '0.275', '0.004', '0.125 0.375'])
  await expect(page.locator('#tile')).toHaveAttribute('x', '21.38')
})
