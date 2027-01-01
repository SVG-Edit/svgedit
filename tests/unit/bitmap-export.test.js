import { vi } from 'vitest'
import SvgCanvas from '../../packages/svgcanvas/svgcanvas.js'

it('rejects oversized BMPs before allocating a canvas or encoding the pixels', async () => {
  document.body.innerHTML = '<div id="svg_editor"><div id="workarea"><div id="svgcanvas"></div></div><div id="tools_left"></div></div>'
  const canvas = new SvgCanvas(document.getElementById('svgcanvas'), { dimensions: [640, 480] })
  // Only the requested resolution is large. Never allocate the backing store.
  vi.spyOn(canvas, 'getResolution').mockReturnValue({ w: 9000, h: 9000, zoom: 1 })
  const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  try {
    await expect(canvas.rasterExport('bmp')).rejects.toThrow(/BMP.*64 MiB/)
    expect(context).not.toHaveBeenCalled()
  } finally {
    vi.restoreAllMocks()
  }
})
