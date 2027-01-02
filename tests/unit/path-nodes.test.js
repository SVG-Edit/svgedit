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
    if (selected) {
      svgCanvas.getPathObj().clearSelection()
      svgCanvas.getPathObj().addPtsToSelection(selected)
    }
    return () => Array.from({ length: path.pathSegList.numberOfItems }, (_, i) => path.pathSegList.getItem(i).x)
  }

  it('nudges only the selected node of an imported relative path', function () {
    const getX = editPath('m10 20 l20 0 l0 20 l-20 0 z', [1])
    const before = getX()
    svgCanvas.pathActions.moveSelectedNodes(1, 0)
    const after = before.slice()
    after[1] += 1
    expect(getX()).toEqual(after)
    svgCanvas.undoMgr.undo()
    expect(getX()).toEqual(before)
    svgCanvas.undoMgr.redo()
    expect(getX()).toEqual(after)
  })

  const dot = 'M -50.5 50 z'
  const closedDot = 'M 50 50 L 50 50 z'
  const loop = 'M 60 60 C 5 5 115 5 60 60 z'
  const line = 'M 0 0 L 10 0 L 20 10 L 30 0'
  const shorter = 'M 0 0 L 20 10 L 30 0'
  it.each([
    ['a point before the line', `${dot} ${line}`, 3, `${dot} ${shorter}`],
    ['a point after the line', `${line} ${dot}`, 1, `${shorter} ${dot}`],
    ['an explicitly closed dot', `${closedDot} ${line}`, 4, `${closedDot} ${shorter}`],
    ['a loop after the line', `${line} ${loop}`, 1, `${shorter} ${loop}`]
  ])('keeps %s through delete, undo and redo', function (_, d, node, expected) {
    editPath(d)
    const path = svgCanvas.getPathObj()
    expect(path.selected_pts).toHaveLength(1)
    expect(path.segs[path.selected_pts[0]].ptgrip).toBeTruthy()
    path.selectPt(node)
    const commands = () => path.elem.getAttribute('d').match(/[a-z]|-?[\d.]+/gi).join(' ')
    svgCanvas.pathActions.deletePathNode()
    expect(commands()).toBe(expected)
    svgCanvas.undoMgr.undo()
    expect(commands()).toBe(d)
    svgCanvas.undoMgr.redo()
    expect(commands()).toBe(expected)
  })

  it('keeps the unselected loop when getItem returns fresh segments', function () {
    editPath(`${line} ${closedDot} ${loop}`, [1, 5])
    const shape = svgCanvas.getElement('shape')
    const list = shape.pathSegList
    const getItem = list.getItem.bind(list)
    // PathDataListShim builds a new segment on every read.
    list.getItem = index => getItem(index).clone()
    svgCanvas.pathActions.deletePathNode()
    expect(shape.getAttribute('d')).toBe(`${shorter} ${loop}`)
  })

  it('leaves a point alone when there are no nodes to select or delete', function () {
    editPath(dot)
    expect(svgCanvas.getPathObj().selected_pts).toEqual([])
    const steps = svgCanvas.undoMgr.getUndoStackSize()
    svgCanvas.pathActions.deletePathNode()
    expect(svgCanvas.getElement('shape')).not.toBeNull()
    expect(svgCanvas.undoMgr.getUndoStackSize()).toBe(steps)
  })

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

  it('adds a node to a semicircle using its corrected radius and leaves the first move alone', function () {
    const getX = editPath('M0 40 A10 10 0 0 1 80 40', [0, 1])
    svgCanvas.pathActions.clonePathNode()
    expect(getX()).toEqual([0, 40, 80])
    const list = svgCanvas.getElement('shape').pathSegList
    expect(list.getItem(1).y).toBeCloseTo(0)
    expect(list.getItem(1).r1).toBe(40)
    expect(list.getItem(2).r1).toBe(40)
    expect(svgCanvas.getPathObj().selected_pts).toEqual([1, 2])
  })

  it('splits a quadratic without changing the following smooth curve or another sub-path', function () {
    editPath('M0 0 Q10 20 20 0 T40 0 M80 0 Q90 20 100 0 T120 0', [1])
    svgCanvas.pathActions.clonePathNode()
    const list = svgCanvas.getElement('shape').pathSegList
    expect([list.getItem(1).x, list.getItem(1).y]).toEqual([10, 10])
    expect([list.getItem(3).x1, list.getItem(3).y1]).toEqual([30, -20])
    expect(list.getItem(6).pathSegType).toBe(18)
  })

  const closed = 'M 0 0 L 10 0 L 20 10 L 30 0 L 0 0 z'
  it.each([
    ['the selected loop but leaves its twin', `${loop} ${loop} ${line}`, [1], `${loop} ${line}`],
    ['a closed sub-path reduced to one node', `${loop} M 20 20 L 30 20 L 20 20 z`, [4], loop],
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

  it.each([
    ['an arc', 'A 60 40 15 0 1 240 120', 'A 60 40 15 0 1 240 120'],
    ['a quadratic', 'Q 180 180 240 120', 'Q 180 180 240 120'],
    ['a smooth cubic', 'S 220 180 240 120', 'S 220 180 240 120'],
    ['another cubic', 'C 120 180 220 180 240 120', 'C 105 190 220 180 240 120']
  ])('moves a linked cubic handle before %s', function (_, next, expected) {
    editPath(`M 40 120 C 40 60 120 60 120 120 ${next}`)
    const path = svgCanvas.getPathObj()
    path.selectPt(1, 2)
    path.moveCtrl(15, -10)
    expect(path.elem.getAttribute('d')).toBe(`M 40 120 C 40 60 135 50 120 120 ${expected}`)
  })

  it('mirrors a linked handle into the preceding smooth cubic', function () {
    editPath('M 40 120 C 40 60 120 60 120 120 S 200 180 200 120 C 200 60 280 60 280 120')
    const path = svgCanvas.getPathObj()
    path.selectPt(3, 1)
    path.moveCtrl(20, 10)
    const smooth = path.elem.pathSegList.getItem(2)
    expect([smooth.x2, smooth.y2]).toEqual([180, 170])
  })
})
