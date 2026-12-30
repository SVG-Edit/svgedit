import { vi } from 'vitest'
import TopPanel from '../../src/editor/panels/TopPanel.js'
import { $click } from '../../packages/svgcanvas/core/utilities.js'

for (const action of ['Undo', 'Redo']) {
  test(`releasing a touch without a click leaves ${action} alone`, () => {
    const step = vi.fn()
    const undoMgr = {
      [`get${action}StackSize`]: () => 2,
      [action.toLowerCase()]: step
    }
    const panel = new TopPanel({
      svgCanvas: { getMode: () => 'select', undoMgr },
      layersPanel: { populateLayers () {} }
    })
    const button = document.createElement('button')
    $click(button, () => panel[`click${action}`]())

    // A gesture such as scrolling can end on a control without activating it.
    button.dispatchEvent(new Event('touchend'))
    expect(step).not.toHaveBeenCalled()
    button.click()
    expect(step).toHaveBeenCalledOnce()
  })
}
