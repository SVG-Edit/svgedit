import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('language selectors still match multilingual text after saving', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="120" xml:lang="fr">
    <style>text:lang(fr) { fill: teal } tspan:lang(de) { fill: blue }</style>
    <text id="greeting" y="50">Bonjour <tspan lang="de">Guten Tag</tspan><tspan id="unknown" lang="">?</tspan></text>
    <text id="override" y="90" lang="es" xml:lang="it">Ciao</text>
  </svg>`)
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await setSvgSource(page, saved)
  await expect(page.locator('#svgcontent')).toHaveAttribute('xml:lang', 'fr')
  await expect(page.locator('#greeting')).toHaveCSS('fill', 'rgb(0, 128, 128)')
  await expect(page.locator('#unknown')).toHaveAttribute('lang', '')
  await expect(page.locator('#greeting tspan[lang=de]')).toHaveCSS('fill', 'rgb(0, 0, 255)')
  await expect(page.locator('#override')).toHaveAttribute('lang', 'es')
  await expect(page.locator('#override')).toHaveAttribute('xml:lang', 'it')
})
