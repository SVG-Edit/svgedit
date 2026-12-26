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

  // A path with nodes at x = 0, 10, 20 and so on
  const editPath = (nodes, selected) => {
    const points = Array.from({ length: nodes }, (_, i) => `${i * 10} ${(i % 2) * 10}`)
    svgCanvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
      <g class="layer"><title>Layer 1</title><path id="shape" d="M${points.join(' L')}" stroke="#000"/></g>
    </svg>`)
    const path = svgCanvas.getElement('shape')
    svgCanvas.pathActions.toEditMode(path)
    svgCanvas.getPathObj().clearSelection()
    svgCanvas.getPathObj().addPtsToSelection(selected)
    return () => Array.from({ length: path.pathSegList.numberOfItems }, (_, i) => path.pathSegList.getItem(i).x)
  }

  it('deletes the selected nodes of a path with more than ten nodes', function () {
    const getX = editPath(13, [9, 10])
    svgCanvas.pathActions.deletePathNode()
    expect(getX()).toEqual([0, 10, 20, 30, 40, 50, 60, 70, 80, 110, 120])
  })

  it('adds nodes before the selected nodes of a path with more than ten nodes', function () {
    const getX = editPath(13, [2, 10])
    svgCanvas.pathActions.clonePathNode()
    expect(getX()).toEqual([0, 10, 15, 20, 30, 40, 50, 60, 70, 80, 90, 95, 100, 110, 120])
  })
})
