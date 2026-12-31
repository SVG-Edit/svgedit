import SvgCanvas from '../../packages/svgcanvas/svgcanvas.js'

describe('open and close sub-paths', function () {
  let svgCanvas

  beforeEach(() => {
    document.body.innerHTML = `<div id="svg_editor">
      <div id="workarea"><div id="svgcanvas" style="visibility: hidden"></div></div>
      <div id="tools_left"></div>
    </div>`
    svgCanvas = new SvgCanvas(
      document.getElementById('svgcanvas'), {
        canvas_expansion: 3,
        dimensions: [640, 480],
        initFill: { color: 'FF0000', opacity: 1 },
        initStroke: { width: 5, color: '000000', opacity: 1 },
        initOpacity: 1,
        imgPath: '../editor/images',
        langPath: 'locale/',
        extPath: 'extensions/',
        extensions: [],
        initTool: 'select',
        wireframe: false
      }
    )
  })

  // Press the button with one node selected
  const toggle = (d, node) => {
    svgCanvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
      <g class="layer"><title>Layer 1</title><path id="shape" d="${d}" stroke="#000"/></g>
    </svg>`)
    const path = svgCanvas.getElement('shape')
    svgCanvas.pathActions.toEditMode(path)
    svgCanvas.getPathObj().selectPt(node)
    svgCanvas.pathActions.opencloseSubPath()
    return path
  }

  const closed = 'M 0 0 L 10 0 L 20 10 L 30 0 L 0 0 z'
  const other = 'M 50 50 L 60 50 L 70 60 L 50 50 z'

  it.each([
    ['the first node', closed, 1, 'M 10 0 L 20 10 L 30 0 L 0 0', 3],
    ['a node in the middle', closed, 2, 'M 20 10 L 30 0 L 0 0 L 10 0', 3],
    ['the last node', closed, 4, 'M 0 0 L 10 0 L 20 10 L 30 0', 3],
    ['a node between curves', 'M 0 0 C 1 1 9 1 10 0 C 11 1 19 9 20 10 C 15 15 5 15 0 0 z', 2,
      'M 20 10 C 15 15 5 15 0 0 C 1 1 9 1 10 0', 2],
    ['a node before a smooth cubic curve', 'M 0 0 C 0 5 10 5 10 0 S 20 -5 20 0 L 0 0 z', 1,
      'M 10 0 C 10 -5 20 -5 20 0 L 0 0', 2],
    ['a node before smooth quadratic curves', 'M 0 0 Q 5 5 10 0 T 20 0 T 30 0 L 0 0 z', 1,
      'M 10 0 Q 15 -5 20 0 Q 25 5 30 0 L 0 0', 3],
    ['a node of a path without a last line', 'M 0 0 L 10 0 L 20 10 z', 2, 'M 20 10 L 0 0 L 10 0', 2],
    ['the start of a path without a last line', 'M 0 0 L 10 0 L 20 10 z', 3, 'M 0 0 L 10 0 L 20 10', 2],
    ['a node of a path with relative, horizontal and vertical lines', 'm 5 5 h 10 v 10 l -10 5 z', 2,
      'M 15 15 L 5 20 L 5 5 L 15 5', 3],
    ['a node of the first sub-path', `${closed} ${other}`, 3, `M 30 0 L 0 0 L 10 0 L 20 10 ${other}`, 3],
    ['a node of the second sub-path', `${closed} ${other}`, 8, `${closed} M 70 60 L 50 50 L 60 50`, 8]
  ])('opens a closed path at %s', function (_, d, node, opened, selected) {
    const path = toggle(d, node)
    expect(path.getAttribute('d')).toBe(opened)
    expect(svgCanvas.getPathObj().selected_pts).toEqual([selected])
  })

  it.each([
    ['a path', 'M 0 0 L 10 0 L 20 10', 1, 'M 0 0 L 10 0 L 20 10 L 0 0 z', 3],
    ['the first of two sub-paths', `M 0 0 L 10 0 L 20 10 ${other}`, 2, `M 0 0 L 10 0 L 20 10 L 0 0 z ${other}`, 3],
    ['the last of two sub-paths', `${closed} M 50 50 L 60 50 L 70 60`, 7, `${closed} ${other}`, 9]
  ])('closes %s', function (_, d, node, result, selected) {
    const path = toggle(d, node)
    expect(path.getAttribute('d')).toBe(result)
    expect(svgCanvas.getPathObj().selected_pts).toEqual([selected])
  })

  it.each([
    [1, 'M 10 0 L 20 10 L 0 0'],
    [2, 'M 20 10 L 0 0 L 10 0']
  ])('opens a polygon that was converted to a path at node %i', function (node, opened) {
    svgCanvas.convertToPath(svgCanvas.addSVGElementsFromJson({
      element: 'polygon',
      attr: { id: 'polygon', points: '0,0 10,0 20,10' }
    }))
    const path = svgCanvas.getSvgContent().querySelector('path')
    const d = path.getAttribute('d')
    svgCanvas.pathActions.toEditMode(path)
    const corners = svgCanvas.getPathObj().segs.filter(seg => seg.ptgrip)
    expect(corners.map(seg => [seg.item.x, seg.item.y])).toEqual([[10, 0], [20, 10], [0, 0]])
    svgCanvas.getPathObj().selectPt(node)
    svgCanvas.pathActions.opencloseSubPath()
    expect(path.getAttribute('d')).toBe(opened)
    svgCanvas.undoMgr.undo()
    expect(path.getAttribute('d')).toBe(d)
  })

  // Drawing can go on after a "Z" without an "M"
  it.each([
    ['the closed sub-path', 2, 'M 20 10 L 0 0 L 10 0 M 0 0 L 60 50 L 70 60', 2],
    ['the open sub-path after it', 6, 'M 0 0 L 10 0 L 20 10 L 0 0 z M 0 0 L 60 50 L 70 60 L 0 0 z', 8]
  ])('toggles %s when the second one has no start of its own', function (_, node, result, selected) {
    const path = toggle('M 0 0 L 10 0 L 20 10 z L 60 50 L 70 60', node)
    expect(path.getAttribute('d')).toBe(result)
    expect(svgCanvas.getPathObj().selected_pts).toEqual([selected])
    svgCanvas.undoMgr.undo()
    expect(path.getAttribute('d')).toBe('M 0 0 L 10 0 L 20 10 L 0 0 z M 0 0 L 60 50 L 70 60')
  })

  it.each([
    ['opening', closed, 2],
    ['closing', 'M 0 0 L 10 0 L 20 10', 1]
  ])('undoes and redoes %s a path', function (_, d, node) {
    const path = toggle(d, node)
    const changed = path.getAttribute('d')
    // The editor can write the same path with other separators
    const getParts = value => value.match(/[a-z]|-?[\d.]+/gi)
    expect(getParts(changed)).not.toEqual(getParts(d))
    svgCanvas.undoMgr.undo()
    expect(getParts(path.getAttribute('d'))).toEqual(getParts(d))
    svgCanvas.undoMgr.redo()
    expect(path.getAttribute('d')).toBe(changed)
  })
})
