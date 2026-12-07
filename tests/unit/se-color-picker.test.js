import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { putLocale, t } from '../../src/editor/locale.js'

vi.mock('../../src/editor/components/jgraduate/jQuery.jGraduate.js', () => ({
  jGraduate: { Paint: class {} },
  jGraduateMethod: () => {}
}))

vi.mock('../../src/editor/components/PaintBox.js', () => ({
  default: class PaintBox {
    setPaint () {}
    update () {}
  }
}))

describe('se-colorpicker tooltip', () => {
  beforeAll(async () => {
    globalThis.svgEditor = {
      configObj: {
        curConfig: {
          imgPath: ''
        }
      },
      $click () {}
    }
    await import('../../src/editor/components/seColorPicker.js')
    await putLocale('en', ['en'])
  })

  beforeEach(() => {
    document.body.textContent = ''
  })

  const createPicker = (type) => {
    const picker = document.createElement('se-colorpicker')
    picker.setAttribute('type', type)
    return picker
  }

  it('does not use the typo i18n key as the label tooltip', () => {
    const picker = createPicker('fill')
    const title = picker.shadowRoot.getElementById('label').getAttribute('title')
    expect(title).not.toBe('config.pick_paint_opavity')
  })

  it('sets a translated fill tooltip after init', () => {
    const picker = createPicker('fill')
    picker.init()
    expect(picker.shadowRoot.getElementById('label').getAttribute('title'))
      .toBe(t('ui.pick_fill_paint_opacity'))
    expect(picker.shadowRoot.getElementById('label').getAttribute('title'))
      .toBe('Pick a Fill Paint and Opacity')
  })

  it('sets a translated stroke tooltip after init', () => {
    const picker = createPicker('stroke')
    picker.init()
    expect(picker.shadowRoot.getElementById('label').getAttribute('title'))
      .toBe('Pick a Stroke Paint and Opacity')
  })

  it('updates the tooltip when the type changes after init', () => {
    const picker = createPicker('fill')
    picker.init()
    picker.type = 'stroke'
    expect(picker.shadowRoot.getElementById('label').getAttribute('title'))
      .toBe('Pick a Stroke Paint and Opacity')
  })
})
