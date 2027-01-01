import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const applyGradient = (page, attributes) => page.evaluate((attributes) => {
  const { svgCanvas } = window.svgEditor
  const linearGradient = document.getElementById('existing').cloneNode(true)
  linearGradient.id = 'picked'
  for (const name of ['gradientTransform', 'gradientUnits', 'spreadMethod', 'color-interpolation']) {
    linearGradient.removeAttribute(name)
  }
  for (const [name, value] of Object.entries(attributes)) linearGradient.setAttribute(name, value)
  svgCanvas.addToSelection([document.getElementById('shape')], true)
  svgCanvas.setPaint('fill', { type: 'linearGradient', linearGradient, alpha: 100 })
}, attributes)

const load = async (page, attribute, defs = '') => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <defs${defs}>
      <linearGradient id="existing" x1="0" y1="0" x2="1" y2="0" ${attribute}>
        <stop offset="0" stop-color="#ff0000" />
        <stop offset="1" stop-color="#0000ff" />
      </linearGradient>
    </defs>
    <g class="layer">
      <title>Layer 1</title>
      <rect x="10" y="10" width="50" height="50" fill="url(#existing)" />
      <rect id="shape" x="100" y="100" width="50" height="50" fill="#00ff00" />
    </g>
  </svg>`)
}

test('does not reuse a gradient in linear light inherited from defs for a new sRGB fill', async ({ page }) => {
  await load(page, '', ' color-interpolation="linearRGB"')
  await applyGradient(page, {})
  await expect(page.locator('#shape')).toHaveAttribute('fill', /^url\(#/)
  await expect(page.locator('#shape')).not.toHaveAttribute('fill', 'url(#existing)')
  await expect(page.locator('#svgcontent linearGradient')).toHaveCount(2)
})

for (const attribute of ['gradientTransform="rotate(90)"', 'spreadMethod="reflect"', 'color-interpolation="linearRGB"']) {
  test(`does not reuse a gradient that has ${attribute}`, async ({ page }) => {
    await load(page, attribute)
    await applyGradient(page, {})

    await expect(page.locator('#shape')).toHaveAttribute('fill', /^url\(#/)
    await expect(page.locator('#shape')).not.toHaveAttribute('fill', 'url(#existing)')
    await expect(page.locator('#svgcontent linearGradient')).toHaveCount(2)
  })
}

test('distinguishes an omitted radial center from zero and reuses equal coordinates', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <defs>
      <radialGradient id="existing">
        <stop offset="0" stop-color="#ff0000" />
        <stop offset="1" stop-color="#0000ff" />
      </radialGradient>
    </defs>
    <g class="layer">
      <title>Layer 1</title>
      <rect x="100" width="50" height="50" fill="url(#existing)" />
      <rect id="shape" width="50" height="50" fill="#00ff00" />
    </g>
  </svg>`)

  const apply = cx => page.evaluate(cx => {
    const { svgCanvas } = window.svgEditor
    const radialGradient = document.getElementById('existing').cloneNode(true)
    radialGradient.id = 'picked'
    radialGradient.setAttribute('cx', cx)
    const shape = document.getElementById('shape')
    svgCanvas.addToSelection([shape], true)
    // Start from a plain color, so the result shows which gradient this call applied
    svgCanvas.setPaint('fill', { type: 'solidColor', solidColor: '00ff00', alpha: 100 })
    svgCanvas.setPaint('fill', { type: 'radialGradient', radialGradient, alpha: 100 })
    return shape.getAttribute('fill')
  }, cx)
  const gradients = page.locator('#svgcontent radialGradient')

  const zero = await apply('0')
  expect(zero).not.toBe('url(#existing)')
  const percentage = await apply('30%')
  expect([zero, 'url(#existing)']).not.toContain(percentage)
  await expect(gradients).toHaveCount(3)

  // Other spellings of the same center
  expect(await apply('30%')).toBe(percentage)
  expect(await apply('0.3')).toBe(percentage)
  expect(await apply('.30')).toBe(percentage)
  for (const center of ['50%', '0.5', '.5']) {
    expect(await apply(center)).toBe('url(#existing)')
  }
  await expect(gradients).toHaveCount(3)
})

test('compares percentages in user space as percentages', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <defs>
      <radialGradient id="existing" gradientUnits="userSpaceOnUse" cx="50%" cy="20" r="30">
        <stop offset="0" stop-color="#ff0000" />
        <stop offset="1" stop-color="#0000ff" />
      </radialGradient>
    </defs>
    <g class="layer">
      <title>Layer 1</title>
      <rect id="shape" width="50" height="50" fill="#00ff00" />
    </g>
  </svg>`)
  const fills = await page.evaluate(() => ['0.5', '50%'].map(cx => {
    const { svgCanvas } = window.svgEditor
    const radialGradient = document.getElementById('existing').cloneNode(true)
    radialGradient.id = 'picked'
    radialGradient.setAttribute('cx', cx)
    const shape = document.getElementById('shape')
    svgCanvas.addToSelection([shape], true)
    svgCanvas.setPaint('fill', { type: 'radialGradient', radialGradient, alpha: 100 })
    return shape.getAttribute('fill')
  }))
  expect(fills[0]).not.toBe('url(#existing)')
  expect(fills[1]).toBe('url(#existing)')
})

test('compares percentages as percentages when a linked gradient can change the units', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">
    <defs>
      <linearGradient id="base" gradientUnits="userSpaceOnUse">
        <stop offset="0" stop-color="#ff0000" />
        <stop offset="1" stop-color="#0000ff" />
      </linearGradient>
      <linearGradient id="number" href="#base" x2="0.5" />
      <linearGradient id="percentage" href="#base" x2="50%" />
    </defs>
    <g class="layer"><title>Layer 1</title><rect id="shape" width="200" height="100" fill="#00ff00" /></g>
  </svg>`)
  const fills = await page.evaluate(() => {
    const { svgCanvas } = window.svgEditor
    const shape = document.getElementById('shape')
    svgCanvas.addToSelection([shape], true)
    // Opening a drawing writes the units on every gradient, but an extension can add one without them
    const gradients = ['number', 'percentage'].map(id => document.getElementById(id))
    gradients.forEach(gradient => gradient.removeAttribute('gradientUnits'))
    return gradients.map(gradient => {
      svgCanvas.setCurProperties('fill_paint', { type: 'linearGradient' })
      svgCanvas.setCanvas('fillGrad', gradient)
      svgCanvas.setGradient('fill')
      return shape.getAttribute('fill')
    })
  })
  expect(fills).toEqual(['url(#number)', 'url(#percentage)'])
})

test('still reuses a gradient that paints the same', async ({ page }) => {
  await load(page, 'gradientUnits="objectBoundingBox"')
  await applyGradient(page, { spreadMethod: 'pad' })

  await expect(page.locator('#shape')).toHaveAttribute('fill', 'url(#existing)')
  await expect(page.locator('#svgcontent linearGradient')).toHaveCount(1)
})

test('applying a radial gradient keeps stops from a linear template', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <defs>
      <linearGradient id="colors" x1="20%">
        <stop offset="0" stop-color="#ff0000" />
        <stop offset="1" stop-color="#0000ff" />
      </linearGradient>
      <radialGradient id="picked" href="#colors" cx="30%" />
    </defs>
    <g class="layer">
      <title>Layer 1</title>
      <rect id="shape" width="50" height="50" fill="#00ff00" />
    </g>
  </svg>`)

  const stops = await page.evaluate(() => {
    const { svgCanvas } = window.svgEditor
    const shape = document.getElementById('shape')
    const radialGradient = document.getElementById('picked')
    svgCanvas.addToSelection([shape], true)
    svgCanvas.setPaint('fill', { type: 'radialGradient', radialGradient, alpha: 100 })
    const fill = document.querySelector(shape.getAttribute('fill').slice(4, -1))
    return Array.from(fill.querySelectorAll('stop'), stop => stop.getAttribute('stop-color'))
  })

  expect(stops).toEqual(['#ff0000', '#0000ff'])
})

for (const mode of ['class', 'style']) {
  test(`gradient reuse respects a stop's ${mode} when applying a new fill`, async ({ page }) => {
    await load(page, '')
    const result = await page.evaluate(mode => {
      const { svgCanvas } = window.svgEditor
      const original = document.getElementById('existing')
      const style = document.createElementNS(original.namespaceURI, 'style')
      style.textContent = '.ocean { stop-color: blue } .leaf { stop-color: green }'
      original.parentElement.append(style)
      const first = original.querySelector('stop')
      first.removeAttribute('stop-color')
      first.setAttribute(mode, mode === 'style' ? 'stop-color: blue' : 'ocean')
      const picked = original.cloneNode(true)
      picked.removeAttribute('id')
      picked.querySelector('stop').setAttribute(mode, mode === 'style' ? 'stop-color: green' : 'leaf')
      const shape = document.getElementById('shape')
      svgCanvas.selectOnly([shape])
      const apply = () => {
        svgCanvas.setPaint('fill', { type: 'linearGradient', linearGradient: picked, alpha: 100 })
        return shape.getAttribute('fill').slice(5, -1)
      }
      const id = apply()
      return [getComputedStyle(first).stopColor, getComputedStyle(document.getElementById(id).querySelector('stop')).stopColor, id === apply()]
    }, mode)
    expect(result).toEqual(['rgb(0, 0, 255)', 'rgb(0, 128, 0)', true])
  })
}

for (const [mode, blue, green] of [
  ['class', 'ocean', 'leaf'],
  ['style', 'color: blue', 'color: green'],
  ['color', 'blue', 'green'],
  ['id', 'existing', null]
]) {
  test(`gradient reuse respects the gradient's ${mode} when styling stops`, async ({ page }) => {
    await load(page, '')
    const ids = await page.evaluate(({ mode, blue, green }) => {
      const { svgCanvas } = window.svgEditor
      const original = document.getElementById('existing')
      const style = document.createElementNS(original.namespaceURI, 'style')
      style.textContent = mode === 'id'
        ? '#existing stop { stop-color: blue }'
        : '.ocean { color: blue } .leaf { color: green }'
      svgCanvas.getSvgContent().append(style)
      original.setAttribute(mode, blue)
      for (const stop of original.querySelectorAll('stop')) {
        stop.setAttribute('stop-color', mode === 'id' ? 'green' : 'currentColor')
      }
      const picked = original.cloneNode(true)
      picked.removeAttribute('id')
      if (green) picked.setAttribute(mode, green)
      const shape = document.getElementById('shape')
      svgCanvas.selectOnly([shape])
      return [1, 2].map(() => {
        svgCanvas.setPaint('fill', { type: 'linearGradient', linearGradient: picked, alpha: 100 })
        return shape.getAttribute('fill')
      })
    }, { mode, blue, green })
    expect(ids[0]).not.toBe('url(#existing)')
    expect(ids[1]).toBe(ids[0])
    const check = async () => {
      await expect(page.locator('#svgcontent linearGradient')).toHaveCount(2)
      await expect(page.locator('#existing stop').first()).toHaveCSS('stop-color', 'rgb(0, 0, 255)')
      await expect(page.locator(`${ids[0].slice(4, -1)} stop`).first()).toHaveCSS('stop-color', 'rgb(0, 128, 0)')
    }
    await check()
    await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
    await check()
  })
}
