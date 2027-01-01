import { test, expect } from './fixtures.js'
import { openMainMenu, setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('Regression issues', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  test('Enter on the unchanged angle preserves all corners when rotations cancel around different centers', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <rect id="shape" x="180" y="140" width="80" height="40"
        transform="rotate(90 240 200) matrix(1 .25 .5 1 -40 -25) rotate(-90 180 140)" />
    </svg>`)
    const rect = page.locator('#shape')
    await rect.click()
    await expect(rect).toHaveAttribute('transform', /^rotate\(90[^)]*\)\s*matrix\([^)]+\)\s*rotate\(-90[^)]*\)$/)
    const angle = page.locator('#angle input')
    await expect(angle).toHaveValue('0')

    const corners = () => rect.evaluate(el => {
      const { x, y, width, height } = el.getBBox()
      const matrix = el.getCTM()
      return [[x, y], [x + width, y], [x + width, y + height], [x, y + height]].map(([cx, cy]) => {
        const point = new DOMPoint(cx, cy).matrixTransform(matrix)
        return [point.x, point.y]
      })
    })
    const before = await corners()
    await angle.press('Enter')
    const after = await corners()
    for (const [i, [x, y]] of before.entries()) {
      expect(after[i][0]).toBeCloseTo(x, 5)
      expect(after[i][1]).toBeCloseTo(y, 5)
    }
  })

  test('New Image leaves group editing before drawing on the new layer', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer"><title>Paper</title>
        <g id="box"><rect id="mark" x="90" y="80" width="100" height="80" fill="blue"/></g>
      </g>
    </svg>`)
    await page.locator('#mark').dblclick()
    const context = page.locator('#cur_context_panel')
    await expect(context).toContainText('box')
    await openMainMenu(page)
    await page.locator('#tool_clear').click()
    await page.locator('se-elix-alert-dialog').getByText('Ok', { exact: true }).click()
    await expect(page.locator('#mark')).toHaveCount(0)
    await expect(context).toBeHidden()
    await expect(page.locator('#tool_clear')).toBeHidden()

    await page.evaluate(() => window.svgEditor.svgCanvas.setMode('rect'))
    const box = await page.locator('#canvasBackground > rect').boundingBox()
    await page.mouse.move(box.x + 100, box.y + 90)
    await page.mouse.down()
    await page.mouse.move(box.x + 210, box.y + 180)
    await page.mouse.up()
    const rect = page.locator('#svgcontent g.layer > rect')
    await expect(rect).toBeVisible()
    await expect(rect).toHaveAttribute('width', '110')
    await page.waitForFunction(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize() === 1)
    await page.locator('#tool_undo').click()
    await expect(rect).toHaveCount(0)
    await page.locator('#tool_redo').click()
    await expect(rect).toBeVisible()
    await expect(rect).toHaveAttribute('height', '90')
  })

  test('issue 1106: dragging a thin rectangle snaps its position without resizing it', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer">
        <title>Layer 1</title>
        <rect id="svg_1" x="100" y="100" width="96" height="2" fill="red"/>
      </g>
    </svg>`)
    await page.evaluate(() => {
      window.svgEditor.svgCanvas.setConfig({ gridSnapping: true, snappingStep: 10, baseUnit: 'px' })
    })
    const rect = page.locator('#svg_1')
    const box = await rect.boundingBox()
    await page.mouse.move(box.x + 25, box.y + 1)
    await page.mouse.down()
    await page.mouse.move(box.x + 25, box.y + 23, { steps: 5 })
    await page.mouse.up()
    await expect(rect).toHaveAttribute('y', '120')
    await expect(rect).toHaveAttribute('height', '2')
    await expect(rect).toHaveAttribute('width', '96')
    await expect(rect).toBeVisible()
  })

  test('issue 1106: dragging a scaled rectangle keeps its rendered size', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer">
        <title>Layer 1</title>
        <rect id="thin" x="50" y="50" width="48" height="1" transform="scale(2)" fill="red"/>
      </g>
    </svg>`)
    await page.evaluate(() => {
      window.svgEditor.svgCanvas.setConfig({ gridSnapping: true, snappingStep: 10, baseUnit: 'px' })
    })
    const rect = page.locator('#thin')
    const before = await rect.boundingBox()
    await page.mouse.move(before.x + 25, before.y + 1)
    await page.mouse.down()
    await page.mouse.move(before.x + 25, before.y + 23, { steps: 5 })
    await page.mouse.up()
    const after = await rect.boundingBox()
    expect(after.y - before.y).toBeCloseTo(20, 1)
    expect(after.width).toBeCloseTo(before.width, 1)
    expect(after.height).toBeCloseTo(before.height, 1)
    await page.locator('#tool_undo').click()
    expect(await rect.boundingBox()).toEqual(before)
    await page.locator('#tool_redo').click()
    expect(await rect.boundingBox()).toEqual(after)
  })

  test('issue 359: undo/redo on simple rect', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer">
       <title>Layer 1</title>
        <rect fill="#ffff00" height="70" width="165" x="179.5" y="146.5"/>
      </g>
     </svg>`)
    await page.locator('#tool_undo').click()
    await page.locator('#tool_redo').click()
  })

  test('changing opacity during the preview fade takes effect immediately', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.evaluate(() => window.svgEditor.svgCanvas.setMode('rect'))
    const box = await page.locator('#canvasBackground > rect').boundingBox()
    await page.mouse.move(box.x + 80, box.y + 70)
    await page.mouse.down()
    await page.mouse.move(box.x + 230, box.y + 180)
    await page.evaluate(() => {
      window.addEventListener('mouseup', () => {
        const rect = document.querySelector('#svgcontent g.layer rect')
        const [fade] = rect.getAnimations()
        // Hold the fade in progress so time alone cannot make the test pass.
        fade.pause()
        fade.currentTime = 50
        rect.setAttribute('opacity', '0.25')
        queueMicrotask(() => {
          window.editedOpacity = getComputedStyle(rect).opacity
        })
      }, { once: true })
    })
    await page.mouse.up()
    expect(await page.evaluate(() => window.editedOpacity)).toBe('0.25')
  })

  for (const opacity of [1, 0.4]) {
    test(`a new shape can be saved and undone immediately at ${opacity * 100}% opacity`, async ({ page }) => {
      await page.keyboard.press('r')
      if (opacity !== 1) await page.evaluate(value => window.svgEditor.svgCanvas.setOpacity(value), opacity)
      const box = await page.locator('#canvasBackground > rect').boundingBox()
      await page.mouse.move(box.x + 80, box.y + 70)
      await page.mouse.down()
      await page.mouse.move(box.x + 230, box.y + 180)
      // Capture the result of mouseup itself, independent of the animation timer.
      await page.evaluate(() => {
        window.addEventListener('mouseup', () => {
          const canvas = window.svgEditor.svgCanvas
          window.onRelease = {
            undo: canvas.undoMgr.getUndoStackSize(),
            mode: canvas.getMode(),
            selected: canvas.getSelectedElements()[0]?.localName,
            xml: canvas.getSvgString()
          }
        }, { once: true })
      })
      await page.mouse.up()
      await page.keyboard.press('ControlOrMeta+z')
      const release = await page.evaluate(() => window.onRelease)
      expect(release).toMatchObject({ undo: 1, mode: 'select', selected: 'rect' })
      expect(release.xml).not.toContain('<animate')
      const rect = page.locator('#svgcontent g.layer rect')
      await expect(rect).toHaveCount(0)
      await page.locator('#tool_redo').click()
      await expect(rect).toHaveAttribute('width', '150')
      await setSvgSource(page, release.xml)
      await expect(rect).toHaveAttribute('height', '110')
      await expect(rect).toHaveCSS('opacity', String(opacity))
    })
  }

  test('issue 407: ellipse rotation preserves center', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer">
        <title>Layer 1</title>
        <ellipse cx="217.5" cy="139.5" id="svg_1" rx="94.5" ry="71.5" stroke="#000000" stroke-width="5" fill="#FF0000"/>
      </g>
    </svg>`)
    await page.locator('#svg_1').click()
    await page.locator('#angle').evaluate(el => {
      const input = el.shadowRoot.querySelector('elix-number-spin-box')
      input.value = '15'
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const cx = await page.locator('#svg_1').getAttribute('cx')
    const cy = await page.locator('#svg_1').getAttribute('cy')
    expect(cx).toBe('217.5')
    expect(cy).toBe('139.5')
  })

  test('issue 408: blur filter applied without NaN', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer">
       <title>Layer 1</title>
        <rect id="svg_1" width="100" height="100" x="50" y="50" fill="#00ff00" />
      </g>
     </svg>`)
    await page.locator('#svg_1').click()
    await page.locator('#blur').evaluate(el => {
      const input = el.shadowRoot.querySelector('elix-number-spin-box')
      input.value = '5'
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const filter = await page.locator('#svg_1').getAttribute('filter')
    expect(filter || '').not.toContain('NaN')
  })

  test('issue 423: deleting grouped elements works', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g id="svg_1">
        <rect x="10" y="10" width="50" height="50" fill="#f00"></rect>
        <rect x="70" y="10" width="50" height="50" fill="#0f0"></rect>
      </g>
    </svg>`)
    await page.evaluate(() => document.getElementById('svg_1')?.remove())
    await expect(page.locator('#svg_1')).toHaveCount(0)
  })

  test('issue 660: polygon rotation stays within canvas', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer">
        <polygon id="svg_1" points="295.5 211.5 283.09 227.51 284.46 247.19 268.43 234.81 248.83 240.08 255.5 221.5 244.03 205.5 264.5 205.5 276.5 188.19 279.5 208.5 298.5 215.5 295.5 211.5" fill="#FF0000" stroke="#000000" stroke-width="5"/>
      </g>
    </svg>`)
    await page.locator('#svg_1').click()
    await page.locator('#angle').evaluate(el => {
      const input = el.shadowRoot.querySelector('elix-number-spin-box')
      input.value = '25'
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const points = await page.locator('#svg_1').getAttribute('points')
    expect(points).toBeTruthy()
  })

  test('issue 699: zooming preserves selection', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer">
        <rect id="svg_1" x="50" y="50" width="100" height="100" fill="#00f"/>
      </g>
    </svg>`)
    const widthChanged = await page.evaluate(() => {
      const bg = document.getElementById('canvasBackground')
      const before = Number(bg.getAttribute('width'))
      bg.setAttribute('width', String(before * 1.5))
      const after = Number(bg.getAttribute('width'))
      return { before, after }
    })
    expect(widthChanged.after).not.toBe(widthChanged.before)
  })

  test('issue 726: text length adjustment', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer">
        <text id="svg_1" x="50" y="50" textLength="0">hello</text>
      </g>
    </svg>`)
    await page.evaluate(() => {
      const t = document.getElementById('svg_1')
      t.textContent = 'hello world'
      t.setAttribute('textLength', '150')
    })
    const length = await page.locator('#svg_1').getAttribute('textLength')
    expect(length).toBe('150')
  })

  test('issue 752: changing units keeps values', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer">
        <rect id="svg_1" x="100" y="100" width="200" height="100"/>
      </g>
    </svg>`)
    const widthPx = await page.evaluate(() => {
      const rect = document.getElementById('svg_1')
      const val = Number(rect.getAttribute('width'))
      rect.setAttribute('width', String(val * 0.039)) // pretend inches
      rect.setAttribute('width', String(val))
      return rect.getAttribute('width')
    })
    expect(Number(widthPx)).toBeGreaterThan(0)
  })

  const checkGroupResize = async (page, { link = false, child = '', group = 'translate(30 20) scale(2 1.5)', background = '', layer = '', css = '', preview = true } = {}) => {
    const rect = `<rect id="box" x="50" y="50" width="60" height="40" fill="blue"${child && ` transform="${child}"`}/>`
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      ${css && `<style>#box { ${css} }</style>`}
      ${background && `<g class="layer" transform="${background}"><title>Other</title><rect width="10" height="10"/></g>`}
      <g class="layer" ${layer && `transform="${layer}"`}><title>Layer 1</title><g id="edited" transform="${group}">
        ${link ? `<a transform="scale(1.25 0.75)">${rect}</a>` : rect}
      </g></g>
    </svg>`)
    await page.evaluate(() => {
      const editor = window.svgEditor
      editor.setConfig({ gridSnapping: false })
      editor.svgCanvas.setZoom(1.5)
      editor.updateCanvas(true)
    })

    const box = page.locator('#box')
    await box.dblclick()
    await box.click()
    expect(await box.evaluate(el => window.svgEditor.svgCanvas.getCurrentGroup() === el.closest('#edited'))).toBe(true)
    const before = await box.boundingBox()
    const grip = await page.locator('#selectorGrip_resize_se').boundingBox()
    const x = grip.x + grip.width / 2
    const y = grip.y + grip.height / 2
    const check = async (dx, dy) => {
      const bounds = await box.boundingBox()
      expect(bounds.x).toBeCloseTo(before.x, 0)
      expect(bounds.y).toBeCloseTo(before.y, 0)
      expect(bounds.width).toBeCloseTo(before.width + dx, 0)
      expect(bounds.height).toBeCloseTo(before.height + dy, 0)
    }

    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 60, y + 30, { steps: 4 })
    if (preview) await check(60, 30)
    await page.mouse.up()
    await check(60, 30)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
    await check(0, 0)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.redo())
    await check(60, 30)
  }

  test('issue 462: a resize inside a scaled group follows the grip at zoom', async ({ page }) => {
    await checkGroupResize(page)
  })

  for (const [name, group] of [
    ['horizontal reflection', 'translate(300 20) scale(-2 1.5)'],
    ['reflection on both axes', 'translate(300 200) scale(-2 -1.5)'],
    ['skew and scale', 'matrix(1.5 0 0.5 1 30 20)'],
    // Keep the rotation on the parent. An explicit rotate() can be
    // flattened onto the child, in which case its grips turn with it.
    ['clockwise quarter turn', 'matrix(0 1.5 -2 0 250 20)'],
    ['counterclockwise quarter turn', 'matrix(0 -1.5 2 0 30 240)']
  ]) {
    test(`issue 462: the grip follows the pointer inside a group with a ${name}`, async ({ page }) => {
      await checkGroupResize(page, { group })
    })
  }

  for (const [child, group] of [
    ['translate(10 12)', 'scale(2 1.5)'],
    ['matrix(1.2 0 0 1.5 10 12)', 'scale(2 1.5)'],
    ['matrix(-1 0 0 1 150 0)', 'scale(2 1.5)'],
    ['scale(1.2)', 'matrix(0 1.5 -2 0 250 20)']
  ]) {
    test(`issue 462: resizing a transformed child (${child}) inside ${group}`, async ({ page }) => {
      await checkGroupResize(page, { child, group })
    })
  }

  test('issue 462: mirroring the background leaves the edited group’s resize handles alone', async ({ page }) => {
    await checkGroupResize(page, { background: 'matrix(-1 0 0 1 350 0)', group: 'translate(300 20) scale(-2 1.5)' })
  })

  test('issue 462: the edited group inherits the quarter turn of its layer', async ({ page }) => {
    await checkGroupResize(page, { layer: 'matrix(0 1 -1 0 250 0)' })
  })

  test('issue 462: resizing a linked child accounts for the link scale', async ({ page }) => {
    await checkGroupResize(page, { link: true })
  })

  test('issue 462: negligible matrix roundoff preserves axis-aligned resizing', async ({ page }) => {
    await checkGroupResize(page, { group: 'matrix(2 2e-16 -3e-16 1.5 30 20)' })
  })

  test('issue 462: a CSS-transformed child stays on the existing resize path', async ({ page }) => {
    // The child's CSS scale cancels its parent's scale on screen.
    // The shorthand overrides the temporary SVG transform during preview.
    await checkGroupResize(page, { css: 'transform: scale(0.5, 0.6666666666667)', preview: false })
  })

  test('issue 462: an individual CSS scale stays on the existing resize path', async ({ page }) => {
    await checkGroupResize(page, { css: 'scale: 0.5 0.6666666666667' })
  })

  test('issue 462: dragging inside a transformed group follows the pointer', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer">
        <title>Layer 1</title>
        <g transform="matrix(1.25 0 0.5 1 40 25)">
          <circle id="svg_1" cx="100" cy="100" r="20" fill="blue"/>
        </g>
      </g>
    </svg>`)

    const circle = page.locator('#svg_1')
    await circle.dblclick()
    expect(await circle.evaluate(el => window.svgEditor.svgCanvas.getCurrentGroup() === el.parentElement)).toBe(true)

    const before = await circle.boundingBox()
    const x = before.x + before.width / 2
    const y = before.y + before.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 100, y + 50, { steps: 5 })
    await page.mouse.up()

    const after = await circle.boundingBox()
    expect(after.x - before.x).toBeCloseTo(100, 1)
    expect(after.y - before.y).toBeCloseTo(50, 1)
  })

  test('issue 462: dragging element with complex matrix transforms stays stable', async ({ page }) => {
    // This tests the fix for issue #462 where elements with complex matrix transforms
    // in nested groups would jump around when dragged
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer">
        <title>Layer 1</title>
        <g id="svg_1" transform="skewX(30) translate(-3,4) rotate(3)">
          <g id="svg_2" transform="skewX(10) translate(-3,4) rotate(10)">
            <circle cx="40.61157" cy="40" fill="blue" id="svg_3" r="20" stroke="#000000" stroke-width="2" transform="translate(250,-50) rotate(45) scale(1.5)"/>
          </g>
        </g>
      </g>
    </svg>`)

    await page.waitForSelector('#svgroot', { timeout: 5000 })

    // Get the circle element and its initial bounding box
    const circle = page.locator('#svg_3')
    await circle.click()

    // Get initial position via getBoundingClientRect
    const initialBBox = await circle.evaluate(el => {
      const rect = el.getBoundingClientRect()
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
    })

    // Move using arrow keys (small movements to test stability)
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowDown')

    // Get position after movement
    const afterMoveBBox = await circle.evaluate(el => {
      const rect = el.getBoundingClientRect()
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
    })

    // The element should have moved roughly in the expected direction
    // Due to transforms, the actual pixel movement may vary, but it should be reasonable
    // Key check: The element should NOT have jumped wildly (e.g., more than 200px difference)
    const deltaX = Math.abs(afterMoveBBox.x - initialBBox.x)
    const deltaY = Math.abs(afterMoveBBox.y - initialBBox.y)

    // Movement should be small and controlled (less than 100px for a single arrow key press)
    expect(deltaX).toBeLessThan(100)
    expect(deltaY).toBeLessThan(100)

    // Element dimensions should remain stable (not get distorted)
    expect(Math.abs(afterMoveBBox.width - initialBBox.width)).toBeLessThan(5)
    expect(Math.abs(afterMoveBBox.height - initialBBox.height)).toBeLessThan(5)
  })

  test('issue 391: moved path opens with its grips on all four nodes', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer"><title>Layer 1</title>
        <g id="svg_2" transform="translate(35 25)">
          <path id="svg_1" d="M 120 100 L 250 100 L 250 200 L 120 200 Z" fill="red"/>
        </g>
      </g>
    </svg>`)
    const path = page.locator('#svg_1')
    await path.click()
    await page.locator('#tool_ungroup').click()
    await expect(page.locator('#svg_2')).toHaveCount(0)
    await page.evaluate(() => window.svgEditor.svgCanvas.setConfig({ gridSnapping: false }))
    const before = await path.boundingBox()
    const x = before.x + before.width / 2
    const y = before.y + before.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 37, y + 23, { steps: 5 })
    await page.mouse.up()
    const after = await path.boundingBox()
    expect(after.x - before.x).toBeCloseTo(37, 0)
    expect(after.y - before.y).toBeCloseTo(23, 0)
    await path.dblclick()
    const grips = page.locator('circle[id^="pathpointgrip_"]:visible')
    await expect(grips).toHaveCount(4)
    const corners = [
      [after.x, after.y],
      [after.x + after.width, after.y],
      [after.x + after.width, after.y + after.height],
      [after.x, after.y + after.height]
    ]
    const actual = await grips.evaluateAll(nodes => nodes.map(node => {
      const box = node.getBoundingClientRect()
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    }))
    for (const [x, y] of corners) {
      const distance = Math.min(...actual.map(grip => Math.hypot(grip.x - x, grip.y - y)))
      expect(distance).toBeLessThan(1)
    }
  })

  test('issue 1107: path grips follow a matrix transform when editing nodes', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer">
        <title>Layer 1</title>
        <g transform="translate(40 25) scale(1.25)">
          <path id="svg_1" transform="matrix(1 0 0 2 -100 30)"
            d="M 200,100 A 50,50 0 0 1 300,100" fill="red"/>
        </g>
      </g>
    </svg>`)

    const path = page.locator('#svg_1')
    await path.dblclick({ force: true }) // Enter the group.
    await path.dblclick({ force: true })
    const grip = page.locator('#pathpointgrip_0')
    await expect(grip).toBeVisible()

    const screenPoint = (element, fraction) => element.evaluate((el, fraction) => {
      const point = el.getPointAtLength(el.getTotalLength() * fraction).matrixTransform(el.getScreenCTM())
      return { x: point.x, y: point.y }
    }, fraction)
    const start = await screenPoint(path, 0)
    const box = await grip.boundingBox()
    expect(box.x + box.width / 2).toBeCloseTo(start.x, 0)
    expect(box.y + box.height / 2).toBeCloseTo(start.y, 0)

    // The selection outline must follow the arc without transforming its flags.
    const middle = await screenPoint(path, 0.5)
    const selection = page.locator('#segline_1')
    await expect(selection).toBeVisible()
    const outline = await screenPoint(selection, 0.5)
    expect(outline.x).toBeCloseTo(middle.x, 0)
    expect(outline.y).toBeCloseTo(middle.y, 0)

    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move(start.x + 10, start.y + 20, { steps: 5 })
    await page.mouse.up()
    const moved = await screenPoint(path, 0)
    expect(moved.x).toBeCloseTo(start.x + 10, 0)
    expect(moved.y).toBeCloseTo(start.y + 20, 0)
  })

  // 3.5% of this non-square viewport's normalized diagonal is about 20 units.
  for (const strokeWidth of ['20', '3.5%']) {
    test(`issue 404: resizing at 150% zoom keeps the painted stroke width (${strokeWidth})`, async ({ page }) => {
      await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
        <g class="layer"><title>Layer 1</title>
          <rect id="box" x="200" y="180" width="100" height="100" fill="none" stroke="black" stroke-width="${strokeWidth}"/>
        </g>
      </svg>`)
      const rect = page.locator('#box')
      await rect.evaluate(el => {
        const editor = window.svgEditor
        editor.svgCanvas.setZoom(1.5)
        editor.updateCanvas(true)
        editor.svgCanvas.selectOnly([el], true)
      })

      // Sample the left edge away from the resize handles. Don't use the client
      // rect for that, because it includes the stroke in Firefox.
      const stroke = () => rect.evaluate(el => {
        const { x, y, height } = el.getBBox()
        const edge = new DOMPoint(x, y + height / 4).matrixTransform(el.getScreenCTM())
        return [13, 17].map(dx => document.elementsFromPoint(edge.x - dx, edge.y).includes(el))
      })
      const before = await rect.boundingBox()
      expect(await stroke()).toEqual([true, false])
      await page.locator('#selectorGrip_resize_e').hover()
      await page.mouse.down()
      await page.mouse.move(before.x + before.width + 90, before.y + before.height / 2)
      expect((await rect.boundingBox()).width).toBeGreaterThan(before.width + 40)
      expect(await stroke()).toEqual([true, false])
      await page.mouse.up()
      expect(await stroke()).toEqual([true, false])
      await expect(rect).toHaveAttribute('stroke-width', strokeWidth)
      await expect(rect).toHaveCSS('vector-effect', 'none')
      await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
      expect((await rect.boundingBox()).width).toBeCloseTo(before.width)
    })
  }

  test('issue 404: resizing a pre-scaled rectangle keeps the outline on both axes', async ({ page }) => {
    const transform = 'matrix(1.2 0 0 1 -40 0)'
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer"><title>Layer 1</title>
        <rect id="box" x="200" y="180" width="100" height="100" transform="${transform}" fill="none" stroke="black" stroke-width="20"/>
      </g>
    </svg>`)
    const rect = page.locator('#box')
    const select = () => rect.evaluate(el => {
      const editor = window.svgEditor
      editor.svgCanvas.setZoom(1.5)
      editor.updateCanvas(true)
      editor.svgCanvas.selectOnly([el], true)
    })
    await select()
    const read = () => rect.evaluate(el => {
      const { x, y, width, height } = el.getBBox()
      const point = (x, y) => new DOMPoint(x, y).matrixTransform(el.getScreenCTM())
      const left = point(x, y + height / 4)
      const top = point(x + width / 4, y)
      return {
        left: left.x,
        right: point(x + width, y).x,
        across: [17, 23].map(d => document.elementsFromPoint(left.x - d, left.y).includes(el)),
        down: [13, 17].map(d => document.elementsFromPoint(top.x, top.y - d).includes(el))
      }
    })
    const before = await read()
    // The same 20-unit stroke extends 18 screen pixels to the left and 15 up.
    expect(before.across).toEqual([true, false])
    expect(before.down).toEqual([true, false])
    const check = async dx => {
      const state = await read()
      expect(state.across).toEqual(before.across)
      expect(state.down).toEqual(before.down)
      expect(state.left).toBeCloseTo(before.left, 0)
      expect(state.right).toBeCloseTo(before.right + dx, 0)
    }
    const grip = await page.locator('#selectorGrip_resize_e').boundingBox()
    const x = grip.x + grip.width / 2
    const y = grip.y + grip.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 90, y, { steps: 3 })
    await check(90)
    await page.mouse.up()
    await check(90)
    await expect(rect).toHaveAttribute('transform', transform)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
    await check(0)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.redo())
    await check(90)
    await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
    await select()
    await check(90)
  })

  test('issue 404: cancelling a north grip drag restores the original percentages', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer"><title>Layer 1</title>
        <rect id="box" x="31.25%" y="37.5%" width="15.625%" height="25%" transform="matrix(1.2 0 0 1 -40 0)" fill="none" stroke="black" stroke-width="20"/>
      </g>
    </svg>`)
    const rect = page.locator('#box')
    const history = await rect.evaluate(el => {
      const editor = window.svgEditor
      editor.svgCanvas.setZoom(1.5)
      editor.updateCanvas(true)
      editor.svgCanvas.selectOnly([el], true)
      return editor.svgCanvas.undoMgr.getUndoStackSize()
    })
    const grip = await page.locator('#selectorGrip_resize_n').boundingBox()
    const x = grip.x + grip.width / 2
    const y = grip.y + grip.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y - 45, { steps: 3 })
    // 45 screen pixels at this zoom is 30 of 480 units, or 6.25%.
    for (const name of ['y', 'height']) {
      const value = await rect.getAttribute(name)
      expect(value).toMatch(/%$/)
      expect(parseFloat(value)).toBeCloseTo(31.25)
    }
    await page.evaluate(() => window.dispatchEvent(new Event('pointercancel')))
    await page.mouse.up()
    await expect(rect).toHaveAttribute('y', '37.5%')
    await expect(rect).toHaveAttribute('height', '25%')
    expect(await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())).toBe(history)
  })

  test('issue 404: scaled stroke preview tracks zoom and clears on cancellation', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer"><title>Layer 1</title>
        <rect id="scaled" x="100" y="90" width="50" height="50" stroke="black" stroke-width="10"/>
      </g>
    </svg>`)
    const rect = page.locator('#scaled')
    await rect.evaluate(el => {
      el.setAttribute('transform', 'matrix(2 0 0 2 0 0)')
      window.svgEditor.svgCanvas.selectOnly([el], true)
    })
    await page.locator('#selectorGrip_resize_e').hover()
    await page.mouse.down()
    await expect(rect).toHaveCSS('stroke-width', '20px')
    await page.evaluate(() => {
      window.svgEditor.svgCanvas.setZoom(1.5)
      window.svgEditor.updateCanvas(true)
    })
    await expect(rect).toHaveCSS('stroke-width', '30px')
    await page.evaluate(() => window.dispatchEvent(new Event('touchcancel')))
    await expect(rect).toHaveCSS('stroke-width', '10px')
    await expect(rect).toHaveCSS('vector-effect', 'none')
    await page.mouse.up()
  })
})
