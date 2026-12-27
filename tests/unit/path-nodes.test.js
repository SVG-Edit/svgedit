import SvgCanvas from '../../packages/svgcanvas/svgcanvas.js'

describe('path nodes', function () {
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

  const editPath = (d, selected) => {
    svgCanvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
      <g class="layer"><title>Layer 1</title><path id="shape" d="${d}" stroke="#000"/></g>
    </svg>`)
    const path = svgCanvas.getElement('shape')
    svgCanvas.pathActions.toEditMode(path)
    svgCanvas.getPathObj().clearSelection()
    svgCanvas.getPathObj().addPtsToSelection(selected)
    return () => Array.from({ length: path.pathSegList.numberOfItems }, (_, i) => path.pathSegList.getItem(i).x)
  }

  // Nodes at x = 0, 10, 20 and so on
  const thirteenNodes = `M${Array.from({ length: 13 }, (_, i) => `${i * 10} ${(i % 2) * 10}`).join(' L')}`

  it('deletes the selected nodes of a path with more than ten nodes', function () {
    const getX = editPath(thirteenNodes, [9, 10])
    svgCanvas.pathActions.deletePathNode()
    expect(getX()).toEqual([0, 10, 20, 30, 40, 50, 60, 70, 80, 110, 120])
  })

  it('adds nodes before the selected nodes of a path with more than ten nodes', function () {
    const getX = editPath(thirteenNodes, [2, 10])
    svgCanvas.pathActions.clonePathNode()
    expect(getX()).toEqual([0, 10, 15, 20, 30, 40, 50, 60, 70, 80, 90, 95, 100, 110, 120])
  })

  const closed = 'M 0 0 L 10 0 L 20 10 L 30 0 L 0 0 z'
  it.each([
    ['the last node of a closed path and another one', closed, [2, 4], 'M 10 0 L 30 0 L 10 0 z'],
    ['the first two nodes of an open path', 'M 0 0 L 10 0 L 20 10 L 30 0', [0, 1], 'M 20 10 L 30 0'],
    ['all the nodes of a closed sub-path', `${closed} M 50 50 L 60 50`, [1, 2, 3, 4], 'M 50 50 L 60 50'],
    ['all the nodes of the last sub-path', 'M 0 0 L 10 0 M 50 50 L 60 50', [2, 3], 'M 0 0 L 10 0']
  ])('deletes %s', function (_, d, selected, left) {
    editPath(d, selected)
    svgCanvas.pathActions.deletePathNode()
    expect(svgCanvas.getElement('shape').getAttribute('d')).toBe(left)
  })

  it('deletes a path without nodes, and undoes it', function () {
    editPath(closed, [1, 2, 3, 4])
    svgCanvas.pathActions.deletePathNode()
    expect(svgCanvas.getElement('shape')).toBe(null)
    svgCanvas.undoMgr.undo()
    expect(svgCanvas.getElement('shape').getAttribute('d').match(/\d+/g)).toEqual(closed.match(/\d+/g))
  })
})
