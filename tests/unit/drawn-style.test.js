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
