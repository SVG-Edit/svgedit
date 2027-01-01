import { describe, expect, test, vi } from 'vitest'
import { askModel, availability, parseShortcuts, validatePlan } from '../../src/editor/extensions/ext-design-copilot/planner.js'

describe('Design Copilot edit language', () => {
  test('parses full commands and rejects an entire unsupported request', () => {
    expect(parseShortcuts(' Fill #aBc and set opacity to 70% ; stroke width 2.5px ')).toEqual([
      { action: 'fill', target: 'all', value: '#abc' },
      { action: 'opacity', target: 'all', value: 70 },
      { action: 'stroke-width', target: 'all', value: 2.5 }
    ])
    expect(parseShortcuts('Replace #fff with #ABC123')).toEqual([{ action: 'fill', target: 'all', from: '#fff', value: '#abc123' }])
    expect(parseShortcuts('Decrease font size by 20%')[0].value).toBe(80)
    expect(parseShortcuts('Column 12px gap')[0].value).toBe(12)
    for (const request of ['fill #fff and erase everything', 'increase text by 800%', 'opacity 30px', 'stroke width 2%', 'row 20px gap and fill #fff', 'opacity 101%', 'fill #1234', '']) {
      expect(parseShortcuts(request)).toBeNull()
    }
  })

  test('validates untrusted model output before editing any element', () => {
    const good = { action: 'fill', target: 'path', value: '#123456' }
    expect(validatePlan([good])).toEqual([good])
    expect(validatePlan(Array(9).fill(good))).toBeNull()
    for (const plan of [null, [], {}, 'script', [null], [{ action: 'opacity', value: NaN, target: 'all' }]]) {
      expect(validatePlan(plan)).toBeNull()
    }
    for (const change of [
      { target: 'defs' }, { action: 'onclick' }, { target: 'rect, path' },
      { value: 'url(https://example.org)' }, { value: ['#fff'] }, { from: null },
      { action: 'stroke-width', value: -1 }, { action: 'opacity', value: '0' },
      { action: 'text-scale', value: 150 }, { action: 'column', value: 42 },
      { action: 'opacity', value: 50, from: '#fff' }, { script: 'alert()' }
    ]) {
      expect(validatePlan([good, { ...good, ...change }])).toBeNull()
    }
  })
})

test('deadlines release stalled availability, creation and prompting even if abort is ignored', async () => {
  vi.useFakeTimers()
  const pending = () => new Promise(() => {})
  const destroy = vi.fn()
  const controller = new AbortController()
  const model = { availability: pending, create: pending }
  vi.stubGlobal('LanguageModel', model)
  try {
    const ready = availability()
    await vi.advanceTimersByTimeAsync(5000)
    expect(await ready).toBe('unavailable')
    let finish
    model.create = () => new Promise(resolve => { finish = resolve })
    const ask = () => expect(askModel('something', {}, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
    const creating = ask()
    await vi.advanceTimersByTimeAsync(30000)
    await creating
    finish({ destroy })
    await vi.advanceTimersByTimeAsync(0)
    expect(destroy).toHaveBeenCalledTimes(1)
    model.create = async () => ({ prompt: pending, destroy })
    const prompting = ask()
    await vi.advanceTimersByTimeAsync(30000)
    await prompting
    expect(destroy).toHaveBeenCalledTimes(2)
    expect(controller.signal.aborted).toBe(false)
  } finally {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  }
})
