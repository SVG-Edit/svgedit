import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Editor from '../../src/editor/Editor.js'
import SvgCanvas from '../../packages/svgcanvas/svgcanvas.js'

// The loader needs the real canvas but not the editor's UI startup.
vi.mock('@svgedit/svgcanvas', async () => ({
  default: (await import('../../packages/svgcanvas/svgcanvas.js')).default
}))
vi.mock('../../src/editor/components/index.js', () => ({}))
vi.mock('../../src/editor/dialogs/index.js', () => ({}))
vi.mock('../../src/editor/EditorStartup.js', () => ({ default: class {} }))
vi.mock('../../src/editor/ConfigObj.js', () => ({ default: class {} }))
vi.mock('../../src/editor/panels/LeftPanel.js', () => ({ default: class {} }))
vi.mock('../../src/editor/panels/TopPanel.js', () => ({ default: class {} }))
vi.mock('../../src/editor/panels/BottomPanel.js', () => ({ default: class {} }))
vi.mock('../../src/editor/panels/LayersPanel.js', () => ({ default: class {} }))
vi.mock('../../src/editor/MainMenu.js', () => ({ default: class {} }))

const drawing = id => `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect id="${id}" width="20" height="20" fill="red"/></svg>`

describe('Editor.loadFromURL', () => {
  let editor
  let load
  let alert
  let fetchMock

  beforeEach(() => {
    document.body.innerHTML = '<div id="svg_editor"><div id="workarea"><div id="svgcanvas"></div></div><div id="tools_left"></div></div>'
    editor = Object.create(Editor.prototype)
    editor.isReady = true
    editor.callbacks = []
    editor.svgCanvas = new SvgCanvas(document.getElementById('svgcanvas'), {
      canvas_expansion: 3,
      dimensions: [640, 480],
      initFill: { color: 'FF0000', opacity: 1 },
      initStroke: { width: 5, color: '000000', opacity: 1 },
      initOpacity: 1,
      extensions: [],
      initTool: 'select',
      wireframe: false
    })
    editor.updateCanvas = vi.fn()
    editor.i18next = { t: key => key }
    alert = vi.fn()
    vi.stubGlobal('seAlert', alert)
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    editor.loadSvgString(drawing('original'), { noAlert: true })
    load = vi.spyOn(editor, 'loadSvgString')
  })

  afterEach(async () => {
    await new Promise(resolve => setTimeout(resolve, 0))
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  for (const status of [404, 500]) {
    it(`does not consume or load a valid SVG on HTTP ${status}`, async () => {
      const response = new Response(drawing('errorPage'), { status })
      fetchMock.mockResolvedValue(response)
      await expect(editor.loadFromURL('/missing.svg')).resolves.toBeUndefined()
      await new Promise(resolve => setTimeout(resolve, 0))
      expect(editor.svgCanvas.getElement('original')).not.toBeNull()
      expect(editor.svgCanvas.getElement('errorPage')).toBeNull()
      expect(response.bodyUsed).toBe(false)
      expect(load).not.toHaveBeenCalled()
      expect(alert).toHaveBeenCalledExactlyOnceWith('notification.URLLoadFail')
    })

    it(`rejects HTTP ${status} with noAlert without forwarding to the SVG parser`, async () => {
      const response = new Response(drawing('errorPage'), { status })
      fetchMock.mockResolvedValue(response)
      await expect(editor.loadFromURL('/missing.svg', { noAlert: true })).rejects.toThrow('URLLoadFail')
      await new Promise(resolve => setTimeout(resolve, 0))
      expect(response.bodyUsed).toBe(false)
      expect(load).not.toHaveBeenCalled()
      expect(alert).not.toHaveBeenCalled()
      expect(editor.svgCanvas.getElement('original')).not.toBeNull()
      expect(editor.svgCanvas.getElement('errorPage')).toBeNull()
    })
  }

  for (const cache of [true, false]) {
    it(`loads a successful SVG with cache=${cache}`, async () => {
      const svg = drawing('loaded')
      const response = new Response(svg, { status: 200 })
      fetchMock.mockResolvedValue(response)
      await expect(editor.loadFromURL('/drawing.svg', { cache })).resolves.toBe(svg)
      expect(response.bodyUsed).toBe(true)
      expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/drawing.svg', {
        cache: cache ? 'force-cache' : 'no-cache',
        signal: expect.any(AbortSignal)
      })
      expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(false)
      expect(editor.svgCanvas.getElement('original')).toBeNull()
      expect(editor.svgCanvas.getElement('loaded')).not.toBeNull()
      expect(alert).not.toHaveBeenCalled()
    })
  }

  it('ignores a superseded body even when the second request is still pending', async () => {
    let finish
    const body = new Promise(resolve => { finish = resolve })
    let respond
    fetchMock.mockResolvedValueOnce({ ok: true, text: () => body })
      .mockReturnValueOnce(new Promise(resolve => { respond = resolve }))
    const slow = editor.loadFromURL('/slow.svg')
    await Promise.resolve()
    const latest = editor.loadFromURL('/latest.svg')
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true)
    finish(drawing('stale'))
    await expect(slow).resolves.toBeUndefined()
    expect(load).not.toHaveBeenCalled()
    expect(fetchMock.mock.calls[1][1].signal.aborted).toBe(false)
    respond(new Response(drawing('latest')))
    await latest
    expect(editor.svgCanvas.getElement('latest')).not.toBeNull()
  })

  it('does not revive an old response body when Undo restores its drawing', async () => {
    let finish
    const body = new Promise(resolve => { finish = resolve })
    const text = vi.fn(() => body)
    fetchMock.mockResolvedValue({ ok: true, text })
    const slow = editor.loadFromURL('/slow.svg', { noAlert: true })
    await Promise.resolve()
    expect(text).toHaveBeenCalledOnce()
    await editor.loadFromString(drawing('later'))
    const { undoMgr } = editor.svgCanvas
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true)
    undoMgr.undo()
    expect(editor.svgCanvas.getElement('original')).toBeTruthy()
    finish(drawing('stale'))
    await expect(slow).resolves.toBeUndefined()
    expect(editor.svgCanvas.getElement('original')).toBeTruthy()
    undoMgr.redo()
    expect(editor.svgCanvas.getElement('later')).toBeTruthy()
  })

  it('does not cancel a requested URL when the replacement fails to parse', async () => {
    let finish
    fetchMock.mockReturnValue(new Promise(resolve => { finish = resolve }))
    const slow = editor.loadFromURL('/slow.svg')
    await expect(editor.loadFromString('<svg>', { noAlert: true })).rejects.toThrow('Error loading SVG')
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(false)
    finish(new Response(drawing('requested')))
    await expect(slow).resolves.toBe(drawing('requested'))
    expect(editor.svgCanvas.getElement('requested')).toBeTruthy()
    expect(alert).not.toHaveBeenCalled()
  })

  it('ignores a failed request for an old document', async () => {
    let fail
    fetchMock.mockReturnValue(new Promise((resolve, reject) => { fail = reject }))
    const slow = editor.loadFromURL('/slow.svg')
    editor.svgCanvas.clear()
    fail(new TypeError('network failure'))
    await expect(slow).resolves.toBeUndefined()
    expect(alert).not.toHaveBeenCalled()
  })

  it('reports a malformed SVG once without a second network error', async () => {
    fetchMock.mockResolvedValue(new Response('<svg>'))
    await expect(editor.loadFromURL('/broken.svg')).resolves.toBeUndefined()
    expect(alert).toHaveBeenCalledExactlyOnceWith('notification.errorLoadingSVG')
    expect(editor.svgCanvas.getElement('original')).not.toBeNull()
  })

  it('rejects malformed SVG with noAlert and keeps the parse error', async () => {
    fetchMock.mockResolvedValue(new Response('<svg>'))
    await expect(editor.loadFromURL('/broken.svg', { noAlert: true })).rejects.toMatchObject({
      message: 'URLLoadFail', cause: { message: 'Error loading SVG' }
    })
    expect(alert).not.toHaveBeenCalled()
  })

  it('rejects failed network requests with noAlert', async () => {
    fetchMock.mockRejectedValue(new TypeError('network failure'))
    await expect(editor.loadFromURL('/network.svg', { noAlert: true })).rejects.toThrow('URLLoadFail')
    expect(load).not.toHaveBeenCalled()
    expect(alert).not.toHaveBeenCalled()
  })
})
