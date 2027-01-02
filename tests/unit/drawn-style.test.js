import { vi } from 'vitest'
import { getDrawnStyle } from '../../src/editor/drawnStyle.js'

it('retains quotes around a gradient URL containing a literal DEL character', () => {
  // Browsers can also serialize the character as a CSS escape.
  const fill = 'url("#ink\u007F")'
  const style = vi.spyOn(window, 'getComputedStyle').mockReturnValue({ getPropertyValue: () => fill })
  try {
    expect(getDrawnStyle(document.createElement('div'), 'fill')).toBe(fill)
  } finally {
    style.mockRestore()
  }
})

it.each(['round(nearest, 3%, 2px)', 'calc(2% + 4px)', 'max(2px, 3%)'])('keeps lengths inside %s', value => {
  const style = vi.spyOn(window, 'getComputedStyle').mockReturnValue({ getPropertyValue: () => value })
  try {
    expect(getDrawnStyle(document.createElement('div'), 'stroke-width')).toBe(value)
  } finally {
    style.mockRestore()
  }
})
