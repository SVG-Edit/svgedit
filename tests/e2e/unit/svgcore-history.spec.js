import { test, expect } from '../fixtures.js'

test.describe('SVG core history/draw smoke', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/tests/unit-harness.html')
    await page.waitForFunction(() => Boolean(window.svgHarness))
  })

  test('UndoManager push/undo/redo stack sizes update', async ({ page }) => {
    const stacks = await page.evaluate(() => {
      const { history } = window.svgHarness
      class DummyCommand extends history.Command {
        constructor (text) {
          super()
          this.text = text
        }

        apply () {}
        unapply () {}
      }
      const um = new history.UndoManager()
      um.addCommandToHistory(new DummyCommand('one'))
      um.addCommandToHistory(new DummyCommand('two'))
      const beforeUndo = { undo: um.getUndoStackSize(), redo: um.getRedoStackSize() }
      um.undo()
      const afterUndo = { undo: um.getUndoStackSize(), redo: um.getRedoStackSize() }
      um.redo()
      const afterRedo = { undo: um.getUndoStackSize(), redo: um.getRedoStackSize() }
      return { beforeUndo, afterUndo, afterRedo, nextUndo: um.getNextUndoCommandText(), nextRedo: um.getNextRedoCommandText() }
    })
    expect(stacks.beforeUndo.undo).toBe(2)
    expect(stacks.beforeUndo.redo).toBe(0)
    expect(stacks.afterUndo.undo).toBe(1)
    expect(stacks.afterUndo.redo).toBe(1)
    expect(stacks.afterRedo.undo).toBe(2)
    expect(stacks.nextUndo.length).toBeGreaterThan(0)
  })

  test('a drag can only finish the most recent copy', async ({ page }) => {
    const result = await page.evaluate(() => {
      const { history } = window.svgHarness
      const manager = new history.UndoManager()
      const cancel = manager.beginPendingBatch(new history.BatchCommand())
      const layer = document.createElementNS('http://www.w3.org/2000/svg', 'g')
      const shape = document.createElementNS(layer.namespaceURI, 'rect')
      layer.append(shape)
      const copies = new history.BatchCommand()
      copies.addSubCommand(new history.InsertElementCommand(shape))
      manager.addCommandToHistory(copies)
      // Cancelling the reservation changes the stack depth, but the copy is still last.
      cancel()
      shape.setAttribute('x', '40')
      const move = new history.ChangeElementCommand(shape, { x: null })
      const accepted = manager.appendToLastBatch(copies, move)
      manager.undo()
      const removed = !shape.parentNode && !shape.hasAttribute('x')
      manager.redo()
      const restored = shape.parentNode === layer && shape.getAttribute('x') === '40'
      shape.setAttribute('fill', 'red')
      manager.addCommandToHistory(new history.ChangeElementCommand(shape, { fill: null }))
      const afterEdit = manager.appendToLastBatch(copies, move)
      manager.undo()
      const withRedo = manager.appendToLastBatch(copies, move)
      manager.redo()
      return { accepted, removed, restored, afterEdit, withRedo, fill: shape.getAttribute('fill') }
    })
    expect(result).toEqual({ accepted: true, removed: true, restored: true, afterEdit: false, withRedo: false, fill: 'red' })
  })

  test('draw module exports expected functions', async ({ page }) => {
    const exports = await page.evaluate(() => {
      const { draw } = window.svgHarness
      return ['init', 'randomizeIds', 'createLayer'].map(fn => typeof draw[fn] === 'function')
    })
    exports.forEach(v => expect(v).toBe(true))
  })
})
