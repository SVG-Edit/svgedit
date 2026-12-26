import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

// Some programs write these next to the shapes that use them, and not in a `defs` element
const definitions = {
  'a clip path': ['<clipPath id="def"><circle cx="70" cy="60" r="25"/></clipPath>', 'clip-path="url(#def)"'],
  'a clip path with a transform': ['<clipPath id="def" transform="translate(10 5)"><circle cx="70" cy="60" r="25"/></clipPath>', 'clip-path="url(#def)"'],
  'a mask': ['<mask id="def"><circle cx="70" cy="60" r="25" fill="white"/></mask>', 'mask="url(#def)"'],
  'a linear gradient': ['<linearGradient id="def"><stop stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient>', 'fill="url(#def)"'],
  'a pattern': ['<pattern id="def" width="0.2" height="0.2"><rect width="7" height="4" fill="red"/></pattern>', 'fill="url(#def)"'],
  'a marker': ['<marker id="def" markerWidth="6" markerHeight="6" refX="3" refY="3"><circle cx="3" cy="3" r="3"/></marker>', 'marker-start="url(#def)" stroke="red" stroke-width="3"'],
  'a filter': ['<filter id="def"><feOffset dx="9" dy="6"/></filter>', 'filter="url(#def)"']
}
const groups = {
  'moved group': 'transform="translate(60 30)"',
  'scaled group': 'transform="scale(1.5)"',
  'rotated group': 'transform="rotate(20 70 60)"',
  'translucent group': 'opacity="0.5"',
  'clipped group': 'clip-path="url(#area)" transform="translate(20 10)"'
}

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
})

for (const [name, [definition, attributes]] of Object.entries(definitions)) {
  test(`ungrouping keeps ${name} that is directly in the group`, async ({ page }) => {
    const draw = () => page.evaluate(async () => {
      const image = new Image()
      image.src = `data:image/svg+xml,${encodeURIComponent(window.svgEditor.svgCanvas.getSvgString())}`
      await image.decode()
      const context = new OffscreenCanvas(300, 200).getContext('2d')
      context.drawImage(image, 0, 0)
      return Array.from(context.getImageData(0, 0, 300, 200).data)
    })
    for (const [group, groupAttributes] of Object.entries(groups)) {
      // The scale is written into the size of a shape, without its pattern, markers and filter
      if (group === 'scaled group' && /pattern|marker|filter/.test(name)) continue
      await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
        <defs><clipPath id="area"><rect x="45" y="40" width="50" height="60"/></clipPath></defs>
        <g class="layer"><title>Layer 1</title><g id="group" ${groupAttributes}>${definition}<path id="shape" d="M40 40h60v40h-60z" ${attributes}/></g></g></svg>`)
      const before = await draw()
      expect(before.some(value => value > 0)).toBe(true)
      const getDefinition = () => page.locator('#def').evaluate(elem => elem.outerHTML)
      const source = await getDefinition()
      const countChanged = async () => {
        const after = await draw()
        return before.filter((_, i) => i % 4 === 0 && [0, 1, 2, 3].some(channel => Math.abs(after[i + channel] - before[i + channel]) > 80)).length
      }

      const error = await page.evaluate(() => {
        const { svgCanvas } = window.svgEditor
        svgCanvas.selectOnly([svgCanvas.getElement('group')], true)
        try { svgCanvas.ungroupSelectedElement() } catch (error) { return error.message }
      })
      expect(error, group).toBeUndefined()
      await expect(page.locator('#group')).toHaveCount(0)
      // A few pixels at the edges can differ
      expect(await countChanged(), group).toBeLessThan(25)
      expect(await getDefinition(), group).toBe(source)
      // Only the shape gets selected, or the new group around it when it has two clip paths
      expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSelectedElements().filter(Boolean)
        .map(elem => elem.id === 'shape' || elem.querySelector('#shape') !== null)), group).toEqual([true])

      await page.locator('#tool_undo').click()
      await expect(page.locator('#group')).toHaveCount(1)
      expect(await countChanged(), `${group}, undone`).toBe(0)
      expect(await getDefinition(), `${group}, undone`).toBe(source)
    }
  })
}
