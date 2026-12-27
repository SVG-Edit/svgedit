import { test, expect } from './fixtures.js'
import { visitAndApproveStorage } from './helpers.js'

test.describe('Bulk selection regressions', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
    await page.waitForFunction(() => window.svgEditor?.isReady)
    await page.evaluate(() => {
      // Firefox includes stroke extents in client rects. Compare all four
      // SVG corners in screen coordinates, including any outline transforms.
      window.svgCorners = (el, padding = 0) => {
        const { x, y, width, height } = el.getBBox()
        const matrix = el.getScreenCTM()
        const left = x - padding
        const top = y - padding
        const right = x + width + padding
        const bottom = y + height + padding
        return [[left, top], [right, top], [right, bottom], [left, bottom]].map(([x, y]) => {
          const point = new DOMPoint(x, y).matrixTransform(matrix)
          return [point.x, point.y]
        })
      }

      window.svgEditor.loadSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
        <rect id="first" x="30" y="40" width="60" height="35" fill="red" stroke="none"/>
        <rect id="second" x="180" y="120" width="90" height="55" fill="blue" stroke="none"/>
        <rect id="third" x="340" y="220" width="40" height="80" fill="green" stroke="none"/>
      </svg>`)
    })
  })

  test('dragging across a link keeps its child selected until it leaves the box', async ({ page }) => {
    const result = await page.evaluate(() => {
      const canvas = window.svgEditor.svgCanvas
      const first = document.getElementById('first')
      const link = document.createElementNS(first.namespaceURI, 'a')
      link.id = 'link'
      link.setAttribute('href', '#third')
      first.replaceWith(link)
      link.append(first)

      const events = []
      const ids = () => canvas.getSelectedElements().map(el => el.id)
      const onSelect = canvas.bind('selected', (...args) => {
        events.push(ids())
        onSelect?.(...args)
      })
      const matrix = first.getScreenCTM()
      const drag = (type, x, y) => {
        const point = new DOMPoint(x, y).matrixTransform(matrix)
        canvas.getSvgRoot().dispatchEvent(new MouseEvent(type, {
          bubbles: true, clientX: point.x, clientY: point.y, buttons: type === 'mouseup' ? 0 : 1
        }))
        return ids()
      }
      drag('mousedown', 5, 5)
      const initial = drag('mousemove', 120, 100)
      events.length = 0
      drag('mousemove', 140, 110)
      drag('mousemove', 160, 110)
      const repeated = events.length
      const both = drag('mousemove', 280, 200)
      const shrunk = drag('mousemove', 120, 100)
      const empty = drag('mousemove', 10, 10)
      drag('mousemove', 120, 100)
      const final = drag('mouseup', 120, 100)
      return { initial, repeated, both, shrunk, empty, final }
    })
    expect(result).toEqual({
      initial: ['first'],
      repeated: 0,
      both: ['second', 'first'],
      shrunk: ['first'],
      empty: [],
      final: ['first']
    })
  })

  test('selection outlines leave artwork with the same IDs in the drawing', async ({ page }) => {
    const result = await page.evaluate(() => {
      const canvas = window.svgEditor.svgCanvas
      const drawing = canvas.getSvgContent()
      const first = drawing.getElementById('first')
      first.id = 'selectedBox0'
      drawing.getElementById('second').id = 'selectorGroup0'
      drawing.getElementById('third').id = 'selectorRubberBand'
      const before = drawing.innerHTML
      const observer = new MutationObserver(() => {})
      observer.observe(drawing, { childList: true, subtree: true })
      const band = canvas.selectorManager.getRubberBandBox()
      canvas.selectOnly([first], true)
      const outline = canvas.selectorManager.selectorMap[first.id].selectorRect
      const selected = canvas.getSelectedElements()[0] === first
      const visible = outline.getBoundingClientRect().width > 0
      canvas.clearSelection()
      const edits = observer.takeRecords().length
      observer.disconnect()
      return {
        selected,
        visible,
        separate: !drawing.contains(band) && !drawing.contains(outline),
        edits,
        unchanged: drawing.innerHTML === before
      }
    })
    expect(result).toEqual({ selected: true, visible: true, separate: true, edits: 0, unchanged: true })
  })

  test('opening artwork with grip IDs leaves the controls on their own layer', async ({ page }) => {
    const result = await page.evaluate(() => {
      const canvas = window.svgEditor.svgCanvas
      const ids = ['selectorParentGroup', 'selectorGrip_resize_nw', 'selectorGrip_rotate', 'selectorGrip_rotateconnector']
      const shapes = ids.map((id, i) => `<rect id="${id}" x="${10 * i}" width="8" height="8"/>`)
      canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">${shapes.join('')}</svg>`, { resetDocument: true })
      const manager = canvas.selectorManager
      const read = () => [...canvas.getSvgContent().querySelectorAll('rect')].map(el => el.id)
      const opened = read()
      const grip = manager.selectorGrips.nw
      const targetsOverlay = canvas.getMouseTarget({ target: grip }) === manager.selectorParentGroup
      const saved = canvas.getSvgString()
      canvas.setSvgString(saved, { resetDocument: true })
      return { ids, opened, targetsOverlay, reopened: read() }
    })
    expect(result.opened).toEqual(result.ids)
    expect(result.targetsOverlay).toBe(true)
    expect(result.reopened).toEqual(result.ids)
  })

  test('a link with a bare text node does not become a selection target', async ({ page }) => {
    const selected = await page.evaluate(() => {
      const canvas = window.svgEditor.svgCanvas
      const first = document.getElementById('first')
      const link = document.createElementNS(first.namespaceURI, 'a')
      link.textContent = 'No SVG text element'
      first.after(link)
      canvas.selectOnly([link, first])
      return canvas.getSelectedElements().map(el => el.id)
    })
    expect(selected).toEqual(['first'])
  })

  test('a bulk stroke edit updates the existing outlines together', async ({ page }) => {
    const { initial, edited, before, updates, undone, redone } = await page.evaluate(async () => {
      const canvas = window.svgEditor.svgCanvas
      const shapes = ['first', 'second', 'third'].map(id => document.getElementById(id))
      for (const shape of shapes) {
        shape.setAttribute('stroke', 'black')
        shape.setAttribute('stroke-width', '2')
      }
      const selected = [shapes[0], shapes[2]]
      canvas.selectOnly(selected)
      // One pixel beyond each side of the 2px and 12px strokes at 100% zoom.
      const initial = selected.map(shape => window.svgCorners(shape, 2))
      const edited = selected.map(shape => window.svgCorners(shape, 7))
      const selectors = selected.map(shape => canvas.selectorManager.selectorMap[shape.id].selectorRect)
      const outlines = () => ({
        visible: Array.from(document.querySelectorAll('[id^="selectedBox"]'))
          .filter(el => el.getBoundingClientRect().width > 0).length,
        boxes: selectors.map(outline => window.svgCorners(outline))
      })
      const strokes = () => shapes.map(el => el.getAttribute('stroke-width'))
      const before = outlines()
      const updates = []
      const observer = new MutationObserver(() => updates.push(outlines()))
      observer.observe(document.getElementById('selectorParentGroup'), {
        subtree: true, attributes: true, attributeFilter: ['d']
      })

      // The middle shape also changes, but it must not acquire an outline.
      canvas.changeSelectedAttribute('stroke-width', 12, shapes)
      await new Promise(resolve => setTimeout(resolve, 0))
      observer.disconnect()
      canvas.undoMgr.undo()
      const undone = strokes()
      canvas.undoMgr.redo()
      return { initial, edited, before, updates, undone, redone: strokes() }
    })

    expect(before).toEqual({ visible: 2, boxes: initial })
    expect(updates).toEqual([{ visible: 2, boxes: edited }])
    expect(undone).toEqual(['2', '2', '2'])
    expect(redone).toEqual(['12', '12', '12'])
  })

  test('moves existing selection outlines and restores shape positions through history', async ({ page }) => {
    const { before, moved, outlines, expected, undone, redone } = await page.evaluate(() => {
      const canvas = window.svgEditor.svgCanvas
      const shapes = ['first', 'second', 'third'].map(id => document.getElementById(id))
      const snapshot = () => ({
        shapes: shapes.map(shape => shape.getBoundingClientRect().toJSON()),
        visible: Array.from(document.querySelectorAll('[id^="selectedBox"]'))
          .filter(outline => outline.getBoundingClientRect().width > 0).length,
        selectedCount: canvas.getSelectedElements().filter(Boolean).length
      })

      canvas.selectAllInCurrentLayer()
      const selectors = shapes.map(shape => canvas.selectorManager.selectorMap[shape.id].selectorRect)
      const before = snapshot()
      canvas.moveSelectedElements(20, 10)
      const moved = snapshot()
      const outlines = selectors.map(outline => window.svgCorners(outline))
      const expected = shapes.map(shape => window.svgCorners(shape, 1))
      canvas.undoMgr.undo()
      const undone = snapshot()
      canvas.undoMgr.redo()
      const redone = snapshot()
      return { before, moved, outlines, expected, undone, redone }
    })

    expect(moved.visible).toBe(3)
    expect(moved.selectedCount).toBe(3)
    for (const [i, shape] of moved.shapes.entries()) {
      expect(shape.left - before.shapes[i].left).toBeCloseTo(20)
      expect(shape.top - before.shapes[i].top).toBeCloseTo(10)
      expect(outlines[i]).toEqual(expected[i])
    }
    expect(undone).toEqual({ shapes: before.shapes, visible: 0, selectedCount: 0 })
    expect(redone).toEqual({ shapes: moved.shapes, visible: 0, selectedCount: 0 })
  })

  test('updates visible resize grips when moving a selected shape', async ({ page }) => {
    const { before, moved } = await page.evaluate(() => {
      const canvas = window.svgEditor.svgCanvas
      const shape = document.getElementById('first')
      const grip = document.getElementById('selectorGrip_resize_se')
      const snapshot = () => {
        const bounds = shape.getBoundingClientRect()
        const point = new DOMPoint(grip.cx.baseVal.value, grip.cy.baseVal.value)
          .matrixTransform(grip.getScreenCTM())
        return {
          visible: grip.getBoundingClientRect().width > 0,
          x: point.x,
          y: point.y,
          dx: point.x - bounds.right,
          dy: point.y - bounds.bottom
        }
      }

      canvas.selectOnly([shape], true)
      const before = snapshot()
      canvas.moveSelectedElements(20, 10)
      return { before, moved: snapshot() }
    })

    expect(before.visible).toBe(true)
    expect(moved.visible).toBe(true)
    expect(moved.x - before.x).toBeCloseTo(20)
    expect(moved.y - before.y).toBeCloseTo(10)
    expect(Math.abs(moved.dx)).toBeLessThan(3)
    expect(Math.abs(moved.dy)).toBeLessThan(3)
  })

  test('a deferred resize cannot bring back a cleared selection', async ({ page }) => {
    await page.locator('#first').click()
    await page.evaluate(async () => {
      const canvas = window.svgEditor.svgCanvas
      canvas.setOpacity(0.25)
      canvas.clearSelection()
      // Let the attribute change's scheduled resize run.
      await new Promise(resolve => setTimeout(resolve, 0))
    })
    await expect(page.locator('#first')).toHaveAttribute('opacity', '0.25')
    await expect(page.locator('[id^="selectedBox"]:visible')).toHaveCount(0)
  })

  test('reuses selection outlines when clearing and rebuilding selections', async ({ page }) => {
    const result = await page.evaluate(() => {
      const canvas = window.svgEditor.svgCanvas
      const ids = ['first', 'second', 'third']
      const selectionErrors = []
      canvas.selectAllInCurrentLayer()
      const originalCount = document.querySelectorAll('[id^="selectorGroup"]').length
      for (let i = 0; i < 30; i++) {
        canvas.clearSelection()
        const id = ids[i % ids.length]
        canvas.selectOnly([document.getElementById(id)])
        const selected = canvas.getSelectedElements().filter(Boolean)
        if (selected.length !== 1 || selected[0].id !== id) selectionErrors.push(id)
      }
      canvas.selectAllInCurrentLayer()
      const finalIds = canvas.getSelectedElements().filter(Boolean).map(element => element.id).sort()
      const finalCount = document.querySelectorAll('[id^="selectorGroup"]').length
      canvas.clearSelection()
      const visibleOutlines = Array.from(document.querySelectorAll('[id^="selectedBox"]'))
        .filter(element => element.getBoundingClientRect().width > 0).length
      return { selectionErrors, originalCount, finalCount, finalIds, visibleOutlines }
    })
    expect(result.selectionErrors).toEqual([])
    expect(result.finalIds).toEqual(['first', 'second', 'third'])
    expect(result.finalCount).toBe(result.originalCount)
    expect(result.visibleOutlines).toBe(0)
  })
})
