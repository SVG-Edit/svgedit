import { test, expect } from './fixtures.js'
import { visitAndApproveStorage } from './helpers.js'

test.describe('Bulk selection regressions', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
    await page.waitForFunction(() => window.svgEditor?.isReady)
    await page.evaluate(() => {
      window.svgEditor.loadSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
        <rect id="first" x="30" y="40" width="60" height="35" fill="red" stroke="none"/>
        <rect id="second" x="180" y="120" width="90" height="55" fill="blue" stroke="none"/>
        <rect id="third" x="340" y="220" width="40" height="80" fill="green" stroke="none"/>
      </svg>`)
    })
  })

  test('a bulk stroke edit updates the existing outlines together', async ({ page }) => {
    const { bounds, before, updates, undone, redone } = await page.evaluate(async () => {
      const canvas = window.svgEditor.svgCanvas
      const shapes = ['first', 'second', 'third'].map(id => document.getElementById(id))
      for (const shape of shapes) {
        shape.setAttribute('stroke', 'black')
        shape.setAttribute('stroke-width', '2')
      }
      const selected = [shapes[0], shapes[2]]
      canvas.selectOnly(selected)
      const box = el => {
        const { x, y, width, height } = el.getBoundingClientRect()
        return { x, y, width, height }
      }
      const bounds = selected.map(box)
      const selectors = selected.map(shape => canvas.selectorManager.selectorMap[shape.id].selectorRect)
      const outlines = () => ({
        visible: Array.from(document.querySelectorAll('[id^="selectedBox"]'))
          .filter(el => el.getBoundingClientRect().width > 0).length,
        boxes: selectors.map(box)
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
      return { bounds, before, updates, undone, redone: strokes() }
    })

    // Each outline extends one pixel beyond its shape's stroke at 100% zoom.
    const expected = padding => ({
      visible: 2,
      boxes: bounds.map(({ x, y, width, height }) => ({
        x: x - padding, y: y - padding, width: width + 2 * padding, height: height + 2 * padding
      }))
    })
    expect(before).toEqual(expected(2))
    expect(updates).toEqual([expected(7)])
    expect(undone).toEqual(['2', '2', '2'])
    expect(redone).toEqual(['12', '12', '12'])
  })

  test('moves existing selection outlines and restores shape positions through history', async ({ page }) => {
    const { before, moved, undone, redone } = await page.evaluate(() => {
      const canvas = window.svgEditor.svgCanvas
      const shapes = ['first', 'second', 'third'].map(id => document.getElementById(id))
      const snapshot = () => ({
        shapes: shapes.map(shape => shape.getBoundingClientRect().toJSON()),
        outlines: Array.from(document.querySelectorAll('[id^="selectedBox"]'), outline =>
          outline.getBoundingClientRect().toJSON())
          .filter(bounds => bounds.width > 0)
          .sort((a, b) => a.left - b.left),
        selectedCount: canvas.getSelectedElements().filter(Boolean).length
      })

      canvas.selectAllInCurrentLayer()
      const before = snapshot()
      canvas.moveSelectedElements(20, 10)
      const moved = snapshot()
      canvas.undoMgr.undo()
      const undone = snapshot()
      canvas.undoMgr.redo()
      const redone = snapshot()
      return { before, moved, undone, redone }
    })

    expect(moved.outlines).toHaveLength(3)
    expect(moved.selectedCount).toBe(3)
    for (const [i, shape] of moved.shapes.entries()) {
      expect(shape.left - before.shapes[i].left).toBeCloseTo(20)
      expect(shape.top - before.shapes[i].top).toBeCloseTo(10)
      for (const edge of ['left', 'top', 'right', 'bottom']) {
        expect(Math.abs(moved.outlines[i][edge] - shape[edge])).toBeLessThan(3)
      }
    }
    expect(undone).toEqual({ shapes: before.shapes, outlines: [], selectedCount: 0 })
    expect(redone).toEqual({ shapes: moved.shapes, outlines: [], selectedCount: 0 })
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
