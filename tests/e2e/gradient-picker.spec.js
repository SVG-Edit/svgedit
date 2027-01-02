import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

for (const shared of [false, true]) {
  test(`the fill picker previews both ends of a ${shared ? 'shared' : 'single-user'} linear gradient`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
      <defs><linearGradient id="fade" gradientUnits="userSpaceOnUse" x1="100" y1="0" x2="300" y2="0">
        <stop stop-color="red"/><stop offset="1" stop-color="blue"/>
      </linearGradient></defs>
      <g class="layer"><title>Layer 1</title><rect id="painted" x="100" y="50" width="200" height="100" fill="url(#fade)"/>
        ${shared ? '<rect x="125" y="160" width="150" height="20" fill="url(#fade)"/>' : ''}</g>
    </svg>`)
    await page.locator('#painted').click()
    await page.locator('#fill_color #picker').click()
    const preview = page.locator('#fill_color .jGraduate_GradContainer svg')
    await expect(preview).toBeVisible()

    const [left, right] = await preview.evaluate(async svg => {
      const image = new Image()
      image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg))
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const ctx = canvas.getContext('2d')
      ctx.drawImage(image, 0, 0)
      return [0.15, 0.85].map(fraction => Array.from(ctx.getImageData(Math.round(image.width * fraction), Math.round(image.height * 0.4), 1, 1).data))
    })
    expect(left[3]).toBe(255)
    expect(right[3]).toBe(255)
    expect(left[0]).toBeGreaterThan(190)
    expect(left[2]).toBeLessThan(70)
    expect(right[0]).toBeLessThan(70)
    expect(right[2]).toBeGreaterThan(190)
    if (shared) {
      await expect(page.locator('#fill_color input[id$="_jGraduate_x1"]')).toHaveValue('0')
      await expect(page.locator('#fill_color input[id$="_jGraduate_x2"]')).toHaveValue('1')
    }
  })
}

test.describe('opening and accepting the fill picker', () => {
  const stops = '<stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/>'
  const drawing = (gradient, colorSpace) => `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <defs${colorSpace ? ` color-interpolation="${colorSpace}"` : ''}>${gradient}</defs>
    <g class="layer"><title>Layer 1</title><rect id="shape" x="20" y="20" width="123" height="46" fill="url(#paint)"/></g>
  </svg>`

  const accept = async (page, change) => {
    await page.locator('#shape').click()
    await page.locator('#fill_color #picker').click()
    await expect(page.locator('#fill_color .jGraduate_GradContainer svg')).toBeVisible()
    await change?.()
    await page.locator('#fill_color input[id$="_jGraduate_Ok"]').click()
  }

  test('dragging gradient opacity previews and applies the displayed percentage', async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, drawing(`<linearGradient id="paint">${stops}</linearGradient>`))
    let displayed
    await accept(page, async () => {
      const handle = page.locator('#fill_color .jGraduate_OpacArrows')
      const bar = await page.locator('#fill_color .jGraduate_Opac').boundingBox()
      await handle.hover()
      await page.mouse.down()
      await page.mouse.move(bar.x + bar.width / 2 - 1, bar.y + bar.height / 2)
      await page.mouse.up()
      displayed = Number(await page.locator('#fill_color .jGraduate_OpacField input').inputValue()) / 100
      expect(displayed).toBe(0.5)
      const preview = page.locator('#fill_color [id$="_jgraduate_rect"]')
      expect.soft(Number(await preview.getAttribute('fill-opacity'))).toBe(displayed)
    })
    await expect(page.locator('#shape')).toHaveCSS('fill-opacity', String(displayed))
  })

  test('invalid gradient opacity edits keep the last valid percentage', async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, drawing(`<linearGradient id="paint">${stops}</linearGradient>`))
    await accept(page, async () => {
      const opacity = page.locator('#fill_color input[id$="_jGraduate_OpacInput"]')
      await opacity.fill('40%')
      await expect(opacity).toHaveValue('40%')
      for (const value of ['', 'abc', '-5', '101']) {
        await opacity.fill(value)
        await opacity.blur()
        await expect(opacity).toHaveValue('40')
      }
    })
    await expect(page.locator('#shape')).toHaveCSS('fill-opacity', '0.4')
  })

  test('applies a spread change without switching gradient types', async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, drawing(`<linearGradient id="paint" spreadMethod="reflect">${stops}</linearGradient>`))
    await accept(page, () => page.locator('#fill_color select.jGraduate_spreadMethod').selectOption('repeat'))
    const spread = await page.locator('#shape').evaluate(el => document.getElementById(el.getAttribute('fill').slice(5, -1)).getAttribute('spreadMethod'))
    expect(spread).toBe('repeat')
  })

  test('shows the saved spread and applies a new choice across gradient tabs', async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, drawing(`<linearGradient id="paint" spreadMethod="reflect">${stops}</linearGradient>`))
    await accept(page, async () => {
      const spread = page.locator('#fill_color select.jGraduate_spreadMethod')
      expect.soft(await spread.inputValue()).toBe('reflect')
      await spread.selectOption('repeat')
      await page.locator('#fill_color .jGraduate_tab_radgrad').click()
      await expect(spread).toHaveValue('repeat')
    })
    const result = await page.locator('#shape').evaluate(el => {
      const gradient = document.getElementById(el.getAttribute('fill').slice(5, -1))
      return [gradient.localName, gradient.getAttribute('spreadMethod')]
    })
    expect(result).toEqual(['radialGradient', 'repeat'])
  })

  test('keeps user-space percentages separate from absolute lengths', async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, drawing(`<linearGradient id="paint">${stops}</linearGradient>`))
    // Set units on the live gradient to bypass import-time conversion.
    await page.locator('#svgcontent #paint').evaluate(el => {
      el.setAttribute('gradientUnits', 'userSpaceOnUse')
      el.setAttribute('x1', '25%')
      el.setAttribute('y1', '32')
    })
    await accept(page, async () => {
      const x = page.locator('#fill_color input[id$="_jGraduate_x1"]')
      const start = page.locator('#fill_color [data-coord="start"]')
      await expect(x).toHaveValue('25%')
      await expect(start).toHaveCSS('left', '64px')
      await expect(start).toHaveCSS('top', '32px')
      await x.fill('50%')
      await x.press('Tab')
      await expect(start).toHaveCSS('left', '128px')
    })
    const applied = await page.locator('#shape').evaluate(el => document.getElementById(el.getAttribute('fill').slice(5, -1)).getAttribute('x1'))
    expect(applied).toBe('50%')
  })

  test('shows endpoints outside the gradient preview without clamping them', async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, drawing(`<linearGradient id="paint" x1="-25%" x2="1.5">${stops}</linearGradient>`))
    await accept(page, async () => {
      await expect(page.locator('#fill_color [data-coord="start"]')).toHaveCSS('left', '-64px')
      await expect(page.locator('#fill_color [data-coord="end"]')).toHaveCSS('left', '384px')
    })
  })

  // The colors that the shape shows, without its edges
  const pixels = page => page.evaluate(async () => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.clearSelection()
    const image = new Image()
    image.src = `data:image/svg+xml,${encodeURIComponent(svgCanvas.getSvgString())}`
    await image.decode()
    const context = new OffscreenCanvas(300, 200).getContext('2d')
    context.drawImage(image, 0, 0)
    return [...context.getImageData(22, 22, 119, 42).data]
  })
  const largestChange = (before, after) => Math.max(...before.map((value, i) => Math.abs(value - after[i])))

  for (const kind of ['linearGradient', 'radialGradient']) {
    test(`keeps the color space inherited from defs when editing a ${kind}`, async ({ page }) => {
      await visitAndApproveStorage(page)
      const gradient = `<${kind} id="paint">${stops}</${kind}>`
      await setSvgSource(page, drawing(gradient, 'linearRGB'))
      const before = await pixels(page)
      await accept(page)
      await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
      const reopened = await pixels(page)
      await setSvgSource(page, drawing(`<${kind} id="paint" color-interpolation="linearRGB">${stops}</${kind}>`))
      const expected = await pixels(page)
      expect(largestChange(before, expected)).toBeLessThan(5)
      expect(largestChange(reopened, expected)).toBeLessThan(5)
    })
  }

  for (const [id, href] of [['base', '#%62ase'], ['café', '#caf%C3%A9'], ['caf%C3%A9', '#caf%C3%A9']]) {
    test(`keeps encoded gradient geometry for ${id} through OK and reopen`, async ({ page }) => {
      await visitAndApproveStorage(page)
      await setSvgSource(page, drawing(`<linearGradient id="paint" x1=".4" x2=".6">${stops}</linearGradient>`))
      const expected = await pixels(page)
      await setSvgSource(page, drawing(`<linearGradient id="${id}" x1=".4" x2=".6"/><linearGradient id="paint" href="${href}">${stops}</linearGradient>`))
      expect(largestChange(expected, await pixels(page))).toBeLessThan(5)
      await accept(page)
      expect(largestChange(expected, await pixels(page))).toBeLessThan(5)
      await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
      expect(largestChange(expected, await pixels(page))).toBeLessThan(5)
    })
  }

  for (const [name, gradient] of Object.entries({
    'an ellipse with a focus in user space': `<radialGradient id="paint" gradientUnits="userSpaceOnUse" cx="69.2" cy="45.3" fx="75.35" fy="41.62" r="32.2">${stops}</radialGradient>`,
    'a rotated ellipse': `<radialGradient id="paint" cx=".4" cy=".6" fx=".5" fy=".5" r=".4" gradientTransform="rotate(33.4 .4 .6) translate(0 .27) scale(1 .555)">${stops}</radialGradient>`,
    'an ellipse from a matrix': `<radialGradient id="paint" cx="0" cy="0" r="1" gradientTransform="matrix(.3 .2 -.4 .6 .5 .4)">${stops}</radialGradient>`,
    'an ellipse that starts from a smaller one': `<radialGradient id="paint" cx="0" cy="0" r="1" fr=".4" gradientTransform="matrix(.3 .2 -.4 .6 .5 .4)">${stops}</radialGradient>`,
    'a line in linear light': `<linearGradient id="paint" color-interpolation="linearRGB">${stops}</linearGradient>`,
    'a line linked to one in linear light': `<linearGradient id="base" color-interpolation="linearRGB"/><linearGradient id="paint" href="#base">${stops}</linearGradient>`,
    'a center outside the shape': `<radialGradient id="paint" cx="-.2" cy="1.3" r="1.2">${stops}</radialGradient>`,
    'a skewed gradient': `<radialGradient id="paint" gradientTransform="skewX(20)">${stops}</radialGradient>`,
    'an ellipse with an invalid center': `<radialGradient id="paint" cx="none" gradientTransform="translate(0 .2) scale(1 .5)">${stops}</radialGradient>`,
    'an ellipse with inherited geometry': `<radialGradient id="base" cx=".3" cy=".3" r=".3"/><radialGradient id="paint" href="#base" gradientTransform="translate(0 .2) scale(1 .5)">${stops}</radialGradient>`,
    'a line with inherited geometry': `<linearGradient id="base" x1=".4" x2=".6"/><linearGradient id="paint" href="#base">${stops}</linearGradient>`,
    'a line that starts outside the shape': `<linearGradient id="paint" x1="-.4" x2="1.5">${stops}</linearGradient>`
  })) {
    test(`keeps the look of ${name}`, async ({ page }) => {
      await visitAndApproveStorage(page)
      await setSvgSource(page, drawing(gradient))
      const before = await pixels(page)
      await accept(page)
      expect(largestChange(before, await pixels(page))).toBeLessThan(5)
    })
  }

  test('typing zero ellipticity restores a circular gradient', async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, drawing(`<radialGradient id="paint">${stops}</radialGradient>`))
    const before = await pixels(page)
    await accept(page, async () => {
      const field = page.locator('#fill_color input[id$="_jGraduate_EllipInput"]')
      await field.fill('50')
      await field.blur()
      await expect(page.locator('#fill_color .jGraduate_GradContainer radialGradient')).toHaveAttribute('gradientTransform', /scale/)
      await field.fill('0')
      await field.blur()
    })
    expect(largestChange(before, await pixels(page))).toBeLessThan(5)
  })

  for (const [name, transform, value] of [
    ['blank ellipse edit', 'scale(1 .5)', ''],
    ['authored shear', 'skewX(20)', '0'],
    ['rotated focus', 'rotate(35 .5 .5)', '0']
  ]) {
    test(`ellipticity preserves ${name}`, async ({ page }) => {
      await visitAndApproveStorage(page)
      await setSvgSource(page, drawing(`<radialGradient id="paint" fx=".3" gradientTransform="${transform}">${stops}</radialGradient>`))
      const before = await pixels(page)
      await accept(page, async () => {
        const field = page.locator('#fill_color input[id$="_jGraduate_EllipInput"]')
        const previous = await field.inputValue()
        if (value) await fill(page, 'EllipInput', '40')
        await fill(page, 'EllipInput', value)
        if (!value) await expect(field).toHaveValue(previous)
      })
      expect(largestChange(before, await pixels(page))).toBeLessThan(5)
    })
  }

  test('zero ellipticity clears an inherited ellipse', async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, drawing(`<radialGradient id="base" gradientTransform="translate(0 .25) scale(1 .5)">${stops}</radialGradient><radialGradient id="paint" href="#base"/>`))
    await accept(page, () => fill(page, 'EllipInput', '0'))
    const result = await pixels(page)
    await setSvgSource(page, drawing(`<radialGradient id="paint">${stops}</radialGradient>`))
    expect(largestChange(result, await pixels(page))).toBeLessThan(5)
  })

  test('rotates an imported ellipse without changing its shape', async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, drawing(`<radialGradient id="paint" gradientTransform="translate(0 -.3) scale(.5 1.6)">${stops}</radialGradient>`))
    await accept(page, async () => {
      await expect(page.locator('#fill_color input[id$="_jGraduate_EllipInput"]')).toHaveValue('-69')
      await page.locator('#fill_color input[id$="_jGraduate_AngleInput"]').fill('30')
      await page.locator('#fill_color input[id$="_jGraduate_AngleInput"]').blur()
    })
    const { a, b, c, d, r } = await page.evaluate(() => {
      const { svgCanvas } = window.svgEditor
      const id = document.getElementById('shape').getAttribute('fill').match(/#([^)"]+)/)[1]
      const gradient = svgCanvas.getSvgContent().querySelector(`#${id}`)
      const { a, b, c, d } = gradient.gradientTransform.baseVal.consolidate().matrix
      return { a, b, c, d, r: Number(gradient.getAttribute('r')) }
    })
    expect(Math.hypot(a, b) * r).toBeCloseTo(0.25, 4)
    expect(Math.hypot(c, d) * r).toBeCloseTo(0.8, 4)
    expect(Math.atan2(b, a) * 180 / Math.PI).toBeCloseTo(30, 4)
  })

  const fill = async (page, field, value) => {
    const input = page.locator(`#fill_color input[id$="_jGraduate_${field}"]`)
    await input.fill(value)
    await input.blur()
  }
  const readGradient = page => page.evaluate(() => {
    const { svgCanvas } = window.svgEditor
    const id = document.getElementById('shape').getAttribute('fill').match(/#([^)"]+)/)[1]
    const gradient = svgCanvas.getSvgContent().querySelector(`#${id}`)
    const { a, b, c, d, e, f } = gradient.gradientTransform.baseVal.consolidate().matrix
    const cx = Number(gradient.getAttribute('cx'))
    const cy = Number(gradient.getAttribute('cy'))
    return { a, d, center: [a * cx + c * cy + e, b * cx + d * cy + f] }
  })

  test('a separate vertical focus stays editable across gradient tabs', async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, drawing(`<radialGradient id="paint" cx="0.25" fy="75%">${stops}</radialGradient>`))
    await accept(page, async () => {
      const match = page.locator('#fill_color input[id$="_jGraduate_match_ctr"]')
      const focus = page.locator('#fill_color [data-coord="focus"]')
      expect(await match.isChecked()).toBe(false)
      await expect(focus).toBeVisible()
      await expect(focus).toHaveCSS('left', '64px')
      await expect(focus).toHaveCSS('top', '192px')
      await fill(page, 'fy', '0.625')
      await page.locator('#fill_color .jGraduate_tab_lingrad').click()
      await expect(focus).toBeHidden()
      await page.locator('#fill_color .jGraduate_tab_radgrad').click()
      await expect(match).not.toBeChecked()
      await expect(focus).toHaveCSS('top', '160px')
      await match.check()
      await expect(focus).toBeHidden()
      await match.uncheck()
      await expect(focus).toBeVisible()
      await expect(focus).toHaveCSS('left', '64px')
    })
    const saved = await page.locator('#shape').evaluate(el => {
      const gradient = document.getElementById(el.getAttribute('fill').slice(5, -1))
      return [gradient.getAttribute('fx'), gradient.getAttribute('fy')]
    })
    expect(saved).toEqual([null, '0.625'])
  })

  test('a radial gradient can enable a separate focus at its center', async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, drawing(`<radialGradient id="paint" cx="25%" cy="75%">${stops}</radialGradient>`))
    await accept(page, async () => {
      const match = page.locator('#fill_color input[id$="_jGraduate_match_ctr"]')
      const focus = page.locator('#fill_color [data-coord="focus"]')
      await expect(match).toBeChecked()
      await match.uncheck()
      await expect(match).not.toBeChecked()
      await expect(focus).toHaveCSS('left', '64px')
      await expect(focus).toHaveCSS('top', '192px')
    })
  })

  test('an invalid saved focus coordinate displays at the center on that axis', async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, drawing(`<radialGradient id="paint" cx="25%" fy="75%">${stops}</radialGradient>`))
    await page.locator('#svgcontent #paint').evaluate(el => el.setAttribute('fx', 'invalid'))
    await accept(page, async () => {
      const focus = page.locator('#fill_color [data-coord="focus"]')
      await expect(focus).toBeVisible()
      await expect(focus).toHaveCSS('left', '64px')
      await expect(focus).toHaveCSS('top', '192px')
      await fill(page, 'fx', '0.375')
      await expect(focus).toHaveCSS('left', '96px')
    })
  })

  test('editing an inherited focus leaves the referenced gradient alone', async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, drawing(`<radialGradient id="base" fx="25%">${stops}</radialGradient>
      <radialGradient id="paint" href="#base"/>`))
    await accept(page, async () => {
      await expect(page.locator('#fill_color input[id$="_jGraduate_match_ctr"]')).not.toBeChecked()
      await expect(page.locator('#fill_color [data-coord="focus"]')).toHaveCSS('left', '64px')
      await fill(page, 'fx', '0.375')
    })
    await expect(page.locator('#svgcontent #base')).toHaveAttribute('fx', '25%')
    const fx = await page.locator('#shape').evaluate(el => document.getElementById(el.getAttribute('fill').slice(5, -1)).getAttribute('fx'))
    expect(fx).toBe('0.375')
  })

  test('a percentage radius opens as a number and can be edited', async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, drawing(`<radialGradient id="paint" r="37.5%">${stops}</radialGradient>`))
    await accept(page, async () => {
      const radius = page.locator('#fill_color input[id$="_jGraduate_RadiusInput"]')
      expect(await radius.inputValue()).toBe('37.5')
      await fill(page, 'RadiusInput', '25%')
    })
    const applied = await page.locator('#shape').evaluate(el => {
      const gradient = document.getElementById(el.getAttribute('fill').slice(5, -1))
      return gradient.getAttribute('r')
    })
    expect(applied).toBe('0.25')
  })

  test('a user-space radius keeps its percentage unit when edited', async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, drawing(`<radialGradient id="paint" r="30%">${stops}</radialGradient>`))
    await page.locator('#svgcontent #paint').evaluate(el => el.setAttribute('gradientUnits', 'userSpaceOnUse'))
    await accept(page, () => fill(page, 'RadiusInput', '45'))
    const applied = await page.locator('#shape').evaluate(el => document.getElementById(el.getAttribute('fill').slice(5, -1)).getAttribute('r'))
    expect(applied).toBe('45%')
  })

  test('an inherited absolute radius uses the drawing viewport and stays absolute', async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, drawing(`<radialGradient id="base">${stops}</radialGradient><radialGradient id="paint" href="#base"/>`))
    await page.locator('#svgcontent #base').evaluate(el => {
      el.setAttribute('gradientUnits', 'userSpaceOnUse')
      el.setAttribute('r', '40')
    })
    const scale = Math.hypot(300, 200) / Math.SQRT2
    await accept(page, async () => {
      const radius = page.locator('#fill_color input[id$="_jGraduate_RadiusInput"]')
      expect(Number(await radius.inputValue())).toBeCloseTo(40 / scale * 100, 5)
      await fill(page, 'RadiusInput', '25')
    })
    const applied = await page.locator('#shape').evaluate(el => document.getElementById(el.getAttribute('fill').slice(5, -1)).getAttribute('r'))
    expect(Number(applied)).toBeCloseTo(scale / 4, 5)
    await expect(page.locator('#svgcontent #base')).toHaveAttribute('r', '40')
  })

  test('moves an ellipse to the center that is typed in', async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, drawing(`<radialGradient id="paint" gradientTransform="translate(0 .25) scale(1 .5)">${stops}</radialGradient>`))
    await accept(page, async () => {
      await fill(page, 'cx', '0.3')
      await fill(page, 'cy', '0.8')
    })
    const { center: [x, y] } = await readGradient(page)
    expect(x).toBeCloseTo(0.3, 4)
    expect(y).toBeCloseTo(0.8, 4)
  })

  test('does not mirror an ellipse when a negative value is typed in', async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, drawing(`<radialGradient id="paint" fx=".7" fy=".5">${stops}</radialGradient>`))
    await accept(page, () => fill(page, 'EllipInput', '-40'))
    const { a, d } = await readGradient(page)
    expect(a).toBeCloseTo(0.6, 4)
    expect(d).toBeCloseTo(1, 4)
  })
})

test('the fill picker reads linked stops from the edited drawing', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80">
    <defs>
      <linearGradient id="palette"><stop stop-color="#0000ff"/><stop offset="1" stop-color="#ffffff"/></linearGradient>
      <linearGradient id="linked" href="#palette"/>
    </defs>
    <rect id="swatch" width="100" height="60" fill="url(#linked)"/>
  </svg>`)
  await page.evaluate(() => {
    const host = document.createElement('div')
    host.innerHTML = '<svg width="0" height="0"><defs><linearGradient id="palette"><stop stop-color="#ff0000"/></linearGradient></defs></svg>'
    document.body.prepend(host)
  })
  await page.locator('#swatch').click()
  await expect(page.locator('#fill_color defs stop').first()).toHaveAttribute('stop-color', '#0000ff')
  await expect(page.locator('#svgcontent #linked')).toHaveAttribute('href', '#palette')
})

test('linear gradient handles follow the endpoint fields and keep percentage positions', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <defs><linearGradient id="fade" x1="25%" y1="0.5" x2="75%" y2="0.25">
      <stop stop-color="red"/><stop offset="1" stop-color="blue"/>
    </linearGradient></defs>
    <rect id="sample" x="20" y="20" width="160" height="60" fill="url(#fade)"/>
  </svg>`)
  await page.locator('#sample').click()
  await page.locator('#fill_color #picker').click()
  const start = page.locator('#fill_color [data-coord="start"]')
  await expect(start).toBeVisible()
  const position = handle => handle.evaluate(el => [el.offsetLeft, el.offsetTop].map((offset, i) =>
    (offset - parseFloat(i ? getComputedStyle(el).marginTop : getComputedStyle(el).marginLeft)) / el.parentElement.clientWidth))
  expect(await position(start)).toEqual([0.25, 0.5])
  expect(await position(page.locator('#fill_color [data-coord="end"]'))).toEqual([0.75, 0.25])
  const x = page.locator('#fill_color input[id$="_jGraduate_x1"]')
  await x.fill('50%')
  await x.press('Tab')
  expect(await position(start)).toEqual([0.5, 0.5])
})
