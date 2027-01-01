/**
 * Path functionality.
 * @module path
 * @license MIT
 *
 * @copyright 2011 Alexis Deveria, 2011 Jeff Schiller
 */

import { NS } from './namespaces.js'
import { remapArcEllipse } from './coords.js'
import { shortFloat } from './units.js'
import { ChangeElementCommand, InsertElementCommand, BatchCommand } from './history.js'
import { widenZeroDrawingStroke } from './stroke-width.js'
import {
  transformPoint, snapToAngle, rectsIntersect,
  transformListToTransform, getTransformList
} from './math.js'
import {
  assignAttributes, getElement, getRotationAngle, snapToGrid,
  getBBox, getRefElem
} from './utilities.js'

let svgCanvas = null
let path = null

/**
* @function module:path-actions.init
* @param {module:path-actions.svgCanvas} pathActionsContext
* @returns {void}
*/
export const init = (canvas) => {
  svgCanvas = canvas
}

/**
 * Give smooth curves (S and T) their own first control point. Without it, they
 * mirror the one of the segment before them, so they can't move without it.
 * @param {Integer} from - Index of the first segment
 * @param {Integer} to - Index after the last segment
 * @returns {void}
 */
const expandSmoothCurves = (from, to) => {
  const list = path.elem.pathSegList
  for (let i = from; i < to; i++) {
    const seg = list.getItem(i)
    const isCubic = seg.pathSegType === 16
    if (!isCubic && seg.pathSegType !== 18) { continue }

    const prev = list.getItem(i - 1)
    // Only a curve of the same kind has a control point to mirror
    const control = isCubic ? 'x2' : 'x1'
    const hasControl = prev.pathSegType === (isCubic ? 6 : 8)
    const x1 = hasControl ? 2 * prev.x - prev[control] : prev.x
    const y1 = hasControl ? 2 * prev.y - prev[control.replace('x', 'y')] : prev.y
    const { x, y, x2, y2 } = seg
    svgCanvas.replacePathSeg(isCubic ? 6 : 8, i, isCubic ? [x, y, x1, y1, x2, y2] : [x, y, x1, y1])
  }
}

/**
 * Convert a path to one with only absolute or relative values.
 * @todo move to pathActions.js
 * @function module:path.convertPath
 * @param {SVGPathElement} pth - the path to convert
 * @param {boolean} toRel - true of convert to relative
 * @param {Integer} [digits] - Precision of the canvas being saved
 * @param {boolean} [roundCoordinates=false] - Round absolute positions when exporting relative commands
 * @returns {string}
 */
export const convertPath = (pth, toRel, digits, roundCoordinates = false) => {
  const serializeSegment = createPathDSegment(digits)
  let startX = 0
  let startY = 0
  // The previous endpoint is emitted at its rounded position. Use that same
  // position as the origin of the next delta so small steps cannot accumulate error.
  const roundedDelta = ([x, y]) => [
    shortFloat(startX + x, digits) - shortFloat(startX, digits),
    shortFloat(startY + y, digits) - shortFloat(startY, digits)
  ]
  const pathDSegment = toRel && roundCoordinates
    ? (letter, points, arcParams, endpoint) => {
        // Arc radii are lengths. Only the endpoint is relative to the current point.
        return arcParams
          ? serializeSegment(letter, points, arcParams, roundedDelta(endpoint))
          : serializeSegment(letter, points.map(roundedDelta))
      }
    : serializeSegment
  const { pathSegList } = pth
  const len = pathSegList.numberOfItems
  let curx = 0; let cury = 0
  let d = ''
  let lastM = null

  for (let i = 0; i < len; ++i) {
    startX = curx
    startY = cury
    const seg = pathSegList.getItem(i)
    // if these properties are not in the segment, set them to zero
    let x = seg.x || 0
    let y = seg.y || 0
    let x1 = seg.x1 || 0
    let y1 = seg.y1 || 0
    let x2 = seg.x2 || 0
    let y2 = seg.y2 || 0

    // const type = seg.pathSegType;
    // const pathMap = svgCanvas.getPathMap();
    // let letter = pathMap[type][toRel ? 'toLowerCase' : 'toUpperCase']();
    let letter = seg.pathSegTypeAsLetter

    switch (letter) {
      case 'z': // z,Z closepath (Z/z)
      case 'Z':
        d += 'z'
        if (lastM) {
          curx = lastM[0]
          cury = lastM[1]
        }
        break
      case 'H': // absolute horizontal line (H)
        x -= curx
      // Fallthrough
      case 'h': // relative horizontal line (h)
        if (toRel) {
          y = 0
          curx += x
          letter = 'l'
        } else {
          y = cury
          x += curx
          curx = x
          letter = 'L'
        }
        // Convert to "line" for easier editing
        d += pathDSegment(letter, [[x, y]])
        break
      case 'V': // absolute vertical line (V)
        y -= cury
      // Fallthrough
      case 'v': // relative vertical line (v)
        if (toRel) {
          x = 0
          cury += y
          letter = 'l'
        } else {
          x = curx
          y += cury
          cury = y
          letter = 'L'
        }
        // Convert to "line" for easier editing
        d += pathDSegment(letter, [[x, y]])
        break
      case 'M': // absolute move (M)
      case 'L': // absolute line (L)
      case 'T': // absolute smooth quad (T)
        x -= curx
        y -= cury
      // Fallthrough
      case 'l': // relative line (l)
      case 'm': // relative move (m)
      case 't': // relative smooth quad (t)
        if (toRel) {
          curx += x
          cury += y
          letter = letter.toLowerCase()
        } else {
          x += curx
          y += cury
          curx = x
          cury = y
          letter = letter.toUpperCase()
        }
        if (letter === 'm' || letter === 'M') { lastM = [curx, cury] }

        d += pathDSegment(letter, [[x, y]])
        break
      case 'C': // absolute cubic (C)
        x -= curx; x1 -= curx; x2 -= curx
        y -= cury; y1 -= cury; y2 -= cury
      // Fallthrough
      case 'c': // relative cubic (c)
        if (toRel) {
          curx += x
          cury += y
          letter = 'c'
        } else {
          x += curx; x1 += curx; x2 += curx
          y += cury; y1 += cury; y2 += cury
          curx = x
          cury = y
          letter = 'C'
        }
        d += pathDSegment(letter, [[x1, y1], [x2, y2], [x, y]])
        break
      case 'Q': // absolute quad (Q)
        x -= curx; x1 -= curx
        y -= cury; y1 -= cury
      // Fallthrough
      case 'q': // relative quad (q)
        if (toRel) {
          curx += x
          cury += y
          letter = 'q'
        } else {
          x += curx; x1 += curx
          y += cury; y1 += cury
          curx = x
          cury = y
          letter = 'Q'
        }
        d += pathDSegment(letter, [[x1, y1], [x, y]])
        break
      case 'A':
        x -= curx
        y -= cury
      // fallthrough
      case 'a': // relative elliptical arc (a)
        if (toRel) {
          curx += x
          cury += y
          letter = 'a'
        } else {
          x += curx
          y += cury
          curx = x
          cury = y
          letter = 'A'
        }
        d += pathDSegment(letter, [[seg.r1, seg.r2]], [
          // Opening a drawing also converts paths, but into absolute commands.
          toRel && digits !== undefined ? shortFloat(seg.angle, digits) : seg.angle,
          (seg.largeArcFlag ? 1 : 0),
          (seg.sweepFlag ? 1 : 0)
        ], [x, y])
        break
      case 'S': // absolute smooth cubic (S)
        x -= curx; x2 -= curx
        y -= cury; y2 -= cury
      // Fallthrough
      case 's': // relative smooth cubic (s)
        if (toRel) {
          curx += x
          cury += y
          letter = 's'
        } else {
          x += curx; x2 += curx
          y += cury; y2 += cury
          curx = x
          cury = y
          letter = 'S'
        }
        d += pathDSegment(letter, [[x2, y2], [x, y]])
        break
    } // switch on path segment type
  } // for each segment
  return d
}

/**
 * TODO: refactor callers in `convertPath` to use `getPathDFromSegments` instead of this function.
 * Legacy code refactored from `svgcanvas.pathActions.convertPath`.
 * @param {string} letter - path segment command (letter in potentially either case from {@link module:path.pathMap}; see [SVGPathSeg#pathSegTypeAsLetter]{@link https://www.w3.org/TR/SVG/single-page.html#paths-__svg__SVGPathSeg__pathSegTypeAsLetter})
 * @param {GenericArray<GenericArray<Integer>>} points - x,y points
 * @param {GenericArray<GenericArray<Integer>>} [morePoints] - x,y points
 * @param {Integer[]} [lastPoint] - x,y point
 * @returns {string}
 */
const createPathDSegment = digits => (letter, points, morePoints, lastPoint) => {
  const parts = [
    letter + points.map(pnt => shortFloat(pnt, digits)).join(' '),
    morePoints ? morePoints.join(' ') : null,
    lastPoint ? shortFloat(lastPoint, digits) : null
  ].filter(Boolean)
  return parts.join(' ')
}

/**
* Group: Path edit functions.
* Functions relating to editing path elements.
* @class PathActions
* @memberof module:path
*/
class PathActions {
  #subpath = false
  #newPoint = null
  #firstCtrl = null
  #currentPath = null
  #hasMoved = false

  /**
  * This function converts a polyline (created by the fh_path tool) into
  * a path element and coverts every three line segments into a single bezier
  * curve in an attempt to smooth out the free-hand.
  * @function smoothPolylineIntoPath
  * @param {Element} element
  * @returns {Element}
  * @private
  */
  #smoothPolylineIntoPath = (element) => {
    const { points } = element
    const N = points.numberOfItems
    if (N >= 4) {
      // loop through every 3 points and convert to a cubic bezier curve segment
      //
      // NOTE: this is cheating, it means that every 3 points has the potential to
      // be a corner instead of treating each point in an equal manner. In general,
      // this technique does not look that good.
      //
      // I am open to better ideas!
      //
      // Reading:
      // - http://www.efg2.com/Lab/Graphics/Jean-YvesQueinecBezierCurves.htm
      // - https://www.codeproject.com/KB/graphics/BezierSpline.aspx?msg=2956963
      // - https://www.ian-ko.com/ET_GeoWizards/UserGuide/smooth.htm
      // - https://www.cs.mtu.edu/~shene/COURSES/cs3621/NOTES/spline/Bezier/bezier-der.html
      let curpos = points.getItem(0)
      let prevCtlPt = null
      let d = []
      d.push(`M${curpos.x},${curpos.y} C`)
      let i
      for (i = 1; i <= (N - 4); i += 3) {
        let ct1 = points.getItem(i)
        const ct2 = points.getItem(i + 1)
        const end = points.getItem(i + 2)

        // if the previous segment had a control point, we want to smooth out
        // the control points on both sides
        if (prevCtlPt) {
          const newpts = svgCanvas.smoothControlPoints(prevCtlPt, ct1, curpos)
          if (newpts?.length === 2) {
            const prevArr = d[d.length - 1].split(',')
            prevArr[2] = newpts[0].x
            prevArr[3] = newpts[0].y
            d[d.length - 1] = prevArr.join(',')
            ct1 = newpts[1]
          }
        }

        d.push([ct1.x, ct1.y, ct2.x, ct2.y, end.x, end.y].join(','))

        curpos = end
        prevCtlPt = ct2
      }
      // handle remaining line segments
      d.push('L')
      while (i < N) {
        const pt = points.getItem(i)
        d.push([pt.x, pt.y].join(','))
        i++
      }
      d = d.join(' ')

      element = svgCanvas.addSVGElementsFromJson({
        element: 'path',
        curStyles: true,
        attr: {
          id: svgCanvas.getId(),
          d,
          fill: 'none'
        }
      })
      // No need to call "changed", as this is already done under mouseUp
    }
    return element
  }

  /**
  * @param {MouseEvent} evt
  * @param {Element} mouseTarget
  * @param {Float} startX
  * @param {Float} startY
  * @returns {boolean|void}
  */
  mouseDown (evt, mouseTarget, startX, startY) {
    let id
    if (svgCanvas.getCurrentMode() === 'path') {
      let mouseX = startX // Was this meant to work with the other `mouseX`? (was defined globally so adding `let` to at least avoid a global)
      let mouseY = startY // Was this meant to work with the other `mouseY`? (was defined globally so adding `let` to at least avoid a global)

      const zoom = svgCanvas.getZoom()
      let x = mouseX / zoom
      let y = mouseY / zoom
      let stretchy = getElement('path_stretch_line')
      this.#newPoint = [x, y]

      if (svgCanvas.getGridSnapping()) {
        x = snapToGrid(x)
        y = snapToGrid(y)
        mouseX = snapToGrid(mouseX)
        mouseY = snapToGrid(mouseY)
      }

      if (!stretchy) {
        stretchy = document.createElementNS(NS.SVG, 'path')
        assignAttributes(stretchy, {
          id: 'path_stretch_line',
          stroke: '#22C',
          'stroke-width': '0.5',
          fill: 'none'
        })
        svgCanvas.selectorManager.selectorParentGroup.append(stretchy)
      }
      stretchy.setAttribute('display', 'inline')

      let keep = null
      let index
      // if pts array is empty, create path element with M at current point
      const drawnPath = svgCanvas.getDrawnPath()
      if (!drawnPath) {
        const dAttr = `M${x},${y} `
        widenZeroDrawingStroke(svgCanvas)
        /* drawnPath = */ svgCanvas.setDrawnPath(svgCanvas.addSVGElementsFromJson({
          element: 'path',
          curStyles: true,
          attr: {
            d: dAttr,
            id: svgCanvas.getNextId(),
            opacity: svgCanvas.getOpacity() / 2
          }
        }))
        // set stretchy line to first point
        stretchy.setAttribute('d', `M${mouseX} ${mouseY} ${mouseX} ${mouseY}`)
        index = this.#subpath ? path.segs.length : 0
        svgCanvas.addPointGrip(index, mouseX, mouseY)
      } else {
        // determine if we clicked on an existing point
        const seglist = drawnPath.pathSegList
        let i = seglist.numberOfItems
        const FUZZ = 6 / zoom
        let clickOnPoint = false
        while (i) {
          i--
          const item = seglist.getItem(i)
          const px = item.x; const py = item.y
          // found a matching point
          if (x >= (px - FUZZ) && x <= (px + FUZZ) &&
              y >= (py - FUZZ) && y <= (py + FUZZ)
          ) {
            clickOnPoint = true
            break
          }
        }

        // get path element that we are in the process of creating
        id = svgCanvas.getId()

        // Remove previous path object if previously created
        svgCanvas.removePath_(id)

        const newpath = getElement(id)
        let newseg
        let sSeg
        const len = seglist.numberOfItems
        // if we clicked on an existing point, then we are done this path, commit it
        // (i, i+1) are the x,y that were clicked on
        if (clickOnPoint) {
          // if clicked on any other point but the first OR
          // the first point was clicked on and there are less than 3 points
          // then leave the path open
          // otherwise, close the path
          if (i <= 1 && len >= 2) {
            // Create end segment
            const absX = seglist.getItem(0).x
            const absY = seglist.getItem(0).y

            sSeg = stretchy.pathSegList.getItem(1)
            newseg = sSeg.pathSegType === 4
              ? drawnPath.createSVGPathSegLinetoAbs(absX, absY)
              : drawnPath.createSVGPathSegCurvetoCubicAbs(absX, absY, sSeg.x1 / zoom, sSeg.y1 / zoom, absX, absY)

            const endseg = drawnPath.createSVGPathSegClosePath()
            seglist.appendItem(newseg)
            seglist.appendItem(endseg)
          } else if (len < 3) {
            keep = false
            return keep
          }
          stretchy.remove()

          // This will signal to commit the path
          // const element = newpath; // Other event handlers define own `element`, so this was probably not meant to interact with them or one which shares state (as there were none); I therefore adding a missing `var` to avoid a global
          /* drawnPath = */ svgCanvas.setDrawnPath(null)
          svgCanvas.setStarted(false)

          if (this.#subpath) {
            if (path.matrix) {
              svgCanvas.remapElement(newpath, {}, path.matrix.inverse())
            }

            const newD = newpath.getAttribute('d')
            const { elem } = path
            // Adding a sub-path can also move the center of rotation.
            const changes = { d: elem.getAttribute('d'), transform: elem.getAttribute('transform') }
            elem.setAttribute('d', changes.d + newD)
            newpath.parentNode.removeChild(newpath)
            this.#subpath = false
            try {
              if (path.matrix) {
                svgCanvas.recalcRotatedPath()
              }
              pathActionsMethod.toEditMode(elem)
              path.selectPt()
            } finally {
              // Snapshot the resulting geometry even if refreshing the path fails.
              const cmd = new ChangeElementCommand(elem, changes, 'Add sub-path')
              svgCanvas.endChanges({ cmd, elem })
            }
            return false
          }
          // else, create a new point, update path element
        } else {
          // Checks if current target or parents are #svgcontent
          if (!(svgCanvas.getContainer() !== svgCanvas.getMouseTarget(evt) && svgCanvas.getContainer().contains(
            svgCanvas.getMouseTarget(evt)
          ))) {
            // Clicked outside canvas, so don't make point
            return false
          }

          const num = drawnPath.pathSegList.numberOfItems
          const last = drawnPath.pathSegList.getItem(num - 1)
          const lastx = last.x; const lasty = last.y

          if (evt.shiftKey) {
            const xya = snapToAngle(lastx, lasty, x, y);
            ({ x, y } = xya)
          }

          // Use the segment defined by stretchy
          sSeg = stretchy.pathSegList.getItem(1)
          newseg = sSeg.pathSegType === 4
            ? drawnPath.createSVGPathSegLinetoAbs(svgCanvas.round(x), svgCanvas.round(y))
            : drawnPath.createSVGPathSegCurvetoCubicAbs(
              svgCanvas.round(x),
              svgCanvas.round(y),
              sSeg.x1 / zoom,
              sSeg.y1 / zoom,
              sSeg.x2 / zoom,
              sSeg.y2 / zoom
            )

          drawnPath.pathSegList.appendItem(newseg)

          x *= zoom
          y *= zoom

          // set stretchy line to latest point
          stretchy.setAttribute('d', ['M', x, y, x, y].join(' '))
          index = num
          if (this.#subpath) { index += path.segs.length }
          svgCanvas.addPointGrip(index, x, y)
        }
        // keep = true;
      }

      return undefined
    }

    // TODO: Make sure currentPath isn't null at this point
    if (!path) { return undefined }

    path.storeD();

    ({ id } = evt.target)
    let curPt
    if (id.startsWith('pathpointgrip_')) {
      // Select this point
      curPt = path.cur_pt = Number.parseInt(id.slice(14))
      path.dragging = [startX, startY]
      const seg = path.segs[curPt]

      // only clear selection if shift is not pressed (otherwise, add
      // node to selection)
      if (!evt.shiftKey) {
        if (path.selected_pts.length <= 1 || !seg.selected) {
          path.clearSelection()
        }
        path.addPtsToSelection(curPt)
      } else if (seg.selected) {
        path.removePtFromSelection(curPt)
      } else {
        path.addPtsToSelection(curPt)
      }
    } else if (id.startsWith('ctrlpointgrip_')) {
      path.dragging = [startX, startY]

      const parts = id.split('_')[1].split('c')
      curPt = Number(parts[0])
      const ctrlNum = Number(parts[1])
      path.selectPt(curPt, ctrlNum)
    }

    // Start selection box
    if (!path.dragging) {
      let rubberBox = svgCanvas.getRubberBox()
      if (!rubberBox) {
        rubberBox = svgCanvas.setRubberBox(
          svgCanvas.selectorManager.getRubberBandBox()
        )
      }
      const zoom = svgCanvas.getZoom()
      assignAttributes(rubberBox, {
        x: startX * zoom,
        y: startY * zoom,
        width: 0,
        height: 0,
        display: 'inline'
      }, 100)
    }
    return undefined
  }

  /**
    * @param {Float} mouseX
    * @param {Float} mouseY
    * @returns {void}
    */
  mouseMove (mouseX, mouseY) {
    const zoom = svgCanvas.getZoom()
    this.#hasMoved = true
    const drawnPath = svgCanvas.getDrawnPath()
    if (svgCanvas.getCurrentMode() === 'path') {
      if (!drawnPath) { return }
      const seglist = drawnPath.pathSegList
      const index = seglist.numberOfItems - 1

      if (this.#newPoint) {
        // First point
        // if (!index) { return; }

        // Set control points
        const pointGrip1 = svgCanvas.addCtrlGrip('1c1')
        const pointGrip2 = svgCanvas.addCtrlGrip('0c2')

        // dragging pointGrip1
        pointGrip1.setAttribute('cx', mouseX)
        pointGrip1.setAttribute('cy', mouseY)
        pointGrip1.setAttribute('display', 'inline')

        const ptX = this.#newPoint[0]
        const ptY = this.#newPoint[1]

        // set curve
        // const seg = seglist.getItem(index);
        const curX = mouseX / zoom
        const curY = mouseY / zoom
        const altX = (ptX + (ptX - curX))
        const altY = (ptY + (ptY - curY))

        pointGrip2.setAttribute('cx', altX * zoom)
        pointGrip2.setAttribute('cy', altY * zoom)
        pointGrip2.setAttribute('display', 'inline')

        const ctrlLine = svgCanvas.getCtrlLine(1)
        assignAttributes(ctrlLine, {
          x1: mouseX,
          y1: mouseY,
          x2: altX * zoom,
          y2: altY * zoom,
          display: 'inline'
        })

        if (index === 0) {
          this.#firstCtrl = [mouseX, mouseY]
        } else {
          const last = seglist.getItem(index - 1)
          let lastX = last.x
          let lastY = last.y

          if (last.pathSegType === 6) {
            lastX += (lastX - last.x2)
            lastY += (lastY - last.y2)
          } else if (this.#firstCtrl) {
            lastX = this.#firstCtrl[0] / zoom
            lastY = this.#firstCtrl[1] / zoom
          }
          svgCanvas.replacePathSeg(6, index, [ptX, ptY, lastX, lastY, altX, altY], drawnPath)
        }
      } else {
        const stretchy = getElement('path_stretch_line')
        if (stretchy) {
          const prev = seglist.getItem(index)
          if (prev.pathSegType === 6) {
            const prevX = prev.x + (prev.x - prev.x2)
            const prevY = prev.y + (prev.y - prev.y2)
            svgCanvas.replacePathSeg(
              6,
              1,
              [mouseX, mouseY, prevX * zoom, prevY * zoom, mouseX, mouseY],
              stretchy
            )
          } else if (this.#firstCtrl) {
            svgCanvas.replacePathSeg(6, 1, [mouseX, mouseY, this.#firstCtrl[0], this.#firstCtrl[1], mouseX, mouseY], stretchy)
          } else {
            svgCanvas.replacePathSeg(4, 1, [mouseX, mouseY], stretchy)
          }
        }
      }
      return
    }
    // if we are dragging a point, let's move it
    if (path.dragging) {
      const pt = svgCanvas.getPointFromGrip({
        x: path.dragging[0],
        y: path.dragging[1]
      }, path)
      const mpt = svgCanvas.getPointFromGrip({
        x: mouseX,
        y: mouseY
      }, path)
      const diffX = mpt.x - pt.x
      const diffY = mpt.y - pt.y
      path.dragging = [mouseX, mouseY]

      if (path.dragctrl) {
        path.moveCtrl(diffX, diffY)
      } else {
        path.movePts(diffX, diffY)
      }
    } else {
      path.selected_pts = []
      path.eachSeg(function (_i) {
        const seg = this
        if (!seg.next && !seg.prev) return

        // const {item} = seg;
        const rubberBox = svgCanvas.getRubberBox()
        const rbb = getBBox(rubberBox)

        const pt = svgCanvas.getGripPt(seg)
        const ptBb = {
          x: pt.x,
          y: pt.y,
          width: 0,
          height: 0
        }

        const sel = rectsIntersect(rbb, ptBb)

        this.select(sel)
        // Note that addPtsToSelection is not being run
        if (sel) { path.selected_pts.push(seg.index) }
      })
    }
  }

  /**
     * @typedef module:path.keepElement
     * @type {PlainObject}
     * @property {boolean} keep
     * @property {Element} element
     */
  /**
    * @param {Event} evt
    * @param {Element} element
    * @param {Float} _mouseX
    * @param {Float} _mouseY
    * @returns {module:path.keepElement|void}
    */
  mouseUp (evt, element, _mouseX, _mouseY) {
    const drawnPath = svgCanvas.getDrawnPath()
    // Create mode
    if (svgCanvas.getCurrentMode() === 'path') {
      this.#newPoint = null
      if (!drawnPath) {
        element = getElement(svgCanvas.getId())
        svgCanvas.setStarted(false)
        this.#firstCtrl = null
      }

      return {
        keep: true,
        element
      }
    }

    // Edit mode
    const rubberBox = svgCanvas.getRubberBox()
    if (path.dragging) {
      const lastPt = path.cur_pt

      path.dragging = false
      path.dragctrl = false
      path.update()

      if (this.#hasMoved) {
        path.endChanges('Move path point(s)')
      }

      if (!evt.shiftKey && !this.#hasMoved) {
        path.selectPt(lastPt)
      }
    } else if (rubberBox?.getAttribute('display') !== 'none') {
      // Done with multi-node-select
      rubberBox.setAttribute('display', 'none')

      if (rubberBox.getAttribute('width') <= 2 && rubberBox.getAttribute('height') <= 2) {
        pathActionsMethod.toSelectMode(evt.target)
      }

      // else, move back to select mode
    } else {
      pathActionsMethod.toSelectMode(evt.target)
    }
    this.#hasMoved = false
    return undefined
  }

  /**
    * @param {Element} element
    * @returns {void}
    */
  toEditMode (element) {
    path = svgCanvas.getPath_(element)
    svgCanvas.setCurrentMode('pathedit')
    svgCanvas.clearSelection()
    path.setPathContext()
    path.show(true).update()
    path.oldbbox = getBBox(path.elem)
    this.#subpath = false
  }

  /**
    * @param {Element} elem
    * @fires module:svgcanvas.SvgCanvas#event:selected
    * @returns {void}
    */
  toSelectMode (elem) {
    const selPath = (elem === path.elem)
    svgCanvas.setCurrentMode('select')
    path.setPathContext()
    path.show(false)
    this.#currentPath = false
    svgCanvas.clearSelection()

    if (path.matrix) {
      // Rotated, so may need to re-calculate the center
      svgCanvas.recalcRotatedPath()
    }

    if (selPath) {
      svgCanvas.call('selected', [elem])
      svgCanvas.addToSelection([elem], true)
    }
  }

  /**
    * @param {boolean} on
    * @returns {void}
    */
  addSubPath (on) {
    if (on) {
      // Internally we go into "path" mode, but in the UI it will
      // still appear as if in "pathedit" mode.
      svgCanvas.setCurrentMode('path')
      this.#subpath = true
    } else {
      pathActionsMethod.clear(true)
      pathActionsMethod.toEditMode(path.elem)
    }
  }

  /**
    * @param {Element} target
    * @returns {void}
    */
  select (target) {
    if (this.#currentPath === target) {
      pathActionsMethod.toEditMode(target)
      svgCanvas.setCurrentMode('pathedit')
      // going into pathedit mode
    } else {
      this.#currentPath = target
    }
  }

  /**
    * @fires module:svgcanvas.SvgCanvas#event:changed
    * @returns {void}
    */
  reorient () {
    const elem = svgCanvas.getSelectedElements()[0]
    if (!elem) { return }
    if (elem.nodeName !== 'path') { return }
    const angl = getRotationAngle(elem)
    if (angl === 0) { return }

    const batchCmd = new BatchCommand('Reorient path')
    const changes = {
      d: elem.getAttribute('d'),
      transform: elem.getAttribute('transform'),
      style: elem.getAttribute('style'),
      fill: elem.getAttribute('fill'),
      stroke: elem.getAttribute('stroke')
    }
    svgCanvas.clearSelection()
    this.resetOrientation(elem)

    // The path gets turned copies of its gradients
    for (const type of ['fill', 'stroke']) {
      const paint = elem.getAttribute(type)
      if (paint !== changes[type]) batchCmd.addSubCommand(new InsertElementCommand(getRefElem(paint)))
    }
    // The command reads the new values, so create it after the change
    batchCmd.addSubCommand(new ChangeElementCommand(elem, changes))
    svgCanvas.addCommandToHistory(batchCmd)

    // Set matrix to null
    svgCanvas.getPath_(elem).show(false).matrix = null

    this.clear()

    svgCanvas.addToSelection([elem], true)
    svgCanvas.call('changed', svgCanvas.getSelectedElements())
  }

  /**
   * @param {module:svgcanvas.SvgCanvas} canvas Owner of the layer
   * @param {SVGGElement|null} group Layer being left
   * @returns {void}
   */
  leaveLayer (canvas, group) {
    if (canvas !== svgCanvas || !group) return
    const editing = this.#subpath || canvas.getCurrentMode() === 'pathedit'
    if (group.contains(canvas.getDrawnPath()) || (editing && group.contains(path?.elem))) {
      this.clear()
    }
  }

  /**
    * Goes back from adding a sub-path to the chosen tool, or to the select tool.
    * @param {module:svgcanvas.SvgCanvas} canvas The path tool is shared, so other canvases don't end it
    * @returns {void}
    */
  leaveSubPath (canvas) {
    if (!this.#subpath || canvas !== svgCanvas) { return }
    this.#subpath = false
    if (canvas.getCurrentMode() === 'path') { canvas.setMode('select') }
    path.setPathContext()
    // This also updates the panel with the button
    canvas.clearSelection()
    if (path.matrix) { canvas.recalcRotatedPath() }
  }

  /**
    * @param {boolean} [keepSubPath] Whether the next path is still added to the edited one
    * @returns {void}
    */
  clear (keepSubPath) {
    const drawnPath = svgCanvas.getDrawnPath()
    this.#currentPath = null
    if (drawnPath) {
      // Another tool may have allocated an ID after this path was started.
      getElement('path_stretch_line')?.remove()
      drawnPath.remove()
      const pathpointgripContainer = getElement('pathpointgrip_container')
      const elements = pathpointgripContainer.querySelectorAll('*')
      for (const el of elements) {
        el.setAttribute('display', 'none')
      }
      this.#firstCtrl = null
      svgCanvas.setDrawnPath(null)
      svgCanvas.setStarted(false)
    } else if (svgCanvas.getCurrentMode() === 'pathedit') {
      this.toSelectMode()
    }
    // A cached path can still be in use on another canvas.
    if (path && svgCanvas.getSvgRoot().contains(path.elem)) {
      path.init().show(false)
    }
    if (!keepSubPath) { this.leaveSubPath(svgCanvas) }
  }

  /**
    * @param {?(Element|SVGPathElement)} pth
    * @param {boolean} [updatePaint] Skip paint copies for temporary measurement paths.
    * @returns {false|void}
    */
  resetOrientation (pth, updatePaint = true) {
    if (pth?.nodeName !== 'path') { return false }
    const tlist = getTransformList(pth)
    const m = transformListToTransform(tlist).matrix
    const oldBox = getBBox(pth)
    tlist.clear()
    pth.removeAttribute('transform')
    const segList = pth.pathSegList

    // Opera/win/non-EN throws an error here.
    // TODO: Find out why!
    // Presumed fixed in Opera 10.5, so commented out for now

    // try {
    const len = segList.numberOfItems
    // } catch(err) {
    //   const fixed_d = pathActions.convertPath(pth);
    //   pth.setAttribute('d', fixed_d);
    //   segList = pth.pathSegList;
    //   const len = segList.numberOfItems;
    // }
    // let lastX, lastY;
    for (let i = 0; i < len; ++i) {
      const seg = segList.getItem(i)
      const type = seg.pathSegType
      if (type === 1) { continue }
      const pts = []
      for (const n of ['', 1, 2]) {
        const x = seg['x' + n]
        const y = seg['y' + n]
        if (x !== undefined && y !== undefined) {
          const pt = transformPoint(x, y, m)
          pts.push(pt.x, pt.y)
        }
      }
      if (type === 10) {
        const { r1, r2, angle, largeArcFlag, sweepFlag } = seg
        const ellipse = { r1, r2, angle }
        remapArcEllipse(ellipse, m)
        const isMirrored = m.a * m.d < m.b * m.c
        pts.push(ellipse.r1, ellipse.r2, ellipse.angle, largeArcFlag, isMirrored ? !sweepFlag : sweepFlag)
      }
      svgCanvas.replacePathSeg(type, i, pts, pth)
    }

    if (updatePaint) svgCanvas.reorientGrads(pth, m, oldBox)
    return undefined
  }

  /**
    * @returns {void}
    */
  zoomChange () {
    if (svgCanvas.getCurrentMode() === 'pathedit') {
      path.update()
    }
  }

  /**
    * @typedef {PlainObject} module:path.NodePoint
    * @property {Float} x
    * @property {Float} y
    * @property {Integer} type
    */
  /**
    * @returns {module:path.NodePoint}
    */
  getNodePoint () {
    const selPt = path.selected_pts.length ? path.selected_pts[0] : 1

    const seg = path.segs[selPt]
    return {
      x: seg.item.x,
      y: seg.item.y,
      type: seg.type
    }
  }

  /**
    * @param {boolean} linkPoints
    * @returns {void}
    */
  linkControlPoints (linkPoints) {
    svgCanvas.setLinkControlPoints(linkPoints)
  }

  /**
    * @returns {void}
    */
  clonePathNode () {
    // A move starts a sub-path and has no incoming segment to split.
    const selPts = path.selected_pts.filter(i => [4, 6, 8, 10, 16, 18].includes(path.segs[i]?.type))
    if (!selPts.length) return
    path.storeD()

    // Splitting changes the last control point. Resolve the smooth segment
    // and its successor first, including earlier controls they depend on.
    const smooth = i => [16, 18].includes(path.segs[i]?.type)
    let expanded = 0
    for (const index of selPts) {
      if (!smooth(index) && !smooth(index + 1)) continue
      let start = index
      while (start > expanded && smooth(start - 1)) start--
      const end = Math.min(path.segs.length, index + 2)
      expandSmoothCurves(Math.max(start, expanded), end)
      expanded = end
    }

    let i = selPts.length
    const nums = []

    while (i--) {
      const pt = selPts[i]
      path.addSeg(pt)

      nums.push(pt + i)
      nums.push(pt + i + 1)
    }
    path.init().addPtsToSelection(nums)

    path.endChanges('Clone path node(s)')
  }

  /**
    * @returns {void}
    */
  opencloseSubPath () {
    const selPts = path.selected_pts
    // Only allow one selected node for now
    if (selPts.length !== 1) { return }

    const { elem } = path
    const list = elem.pathSegList
    const index = selPts[0]

    // Where the sub-path starts and ends
    let start = 0
    let end = path.segs.length
    let isClosed = false
    path.eachSeg(function (i) {
      if (i <= index) {
        if (this.type === 2) { start = i }
        return true
      }
      // An open sub-path goes on until the next M, and a closed one until its Z
      if (this.type !== 1 && this.type !== 2) return true
      end = i
      isClosed = this.type === 1
      return false
    })

    path.storeD()

    if (!isClosed) {
      // Create a line going to the "M", and close it
      const { x, y } = path.segs[start].item
      list.insertItemBefore(elem.createSVGPathSegClosePath(), end)
      list.insertItemBefore(elem.createSVGPathSegLinetoAbs(x, y), end)

      path.init().selectPt(end)
      path.endChanges('Close sub-path')
      return
    }

    // The "Z" of a shape that was made in the editor can draw the last line itself
    const first = list.getItem(start)
    const last = list.getItem(end - 1)
    if (last.x !== first.x || last.y !== first.y) {
      list.insertItemBefore(elem.createSVGPathSegLinetoAbs(first.x, first.y), end)
      end++
      path.init()
    }

    // Remove the "Z" and the segment that goes to the selected node:
    // M 1,1 L 2,2 L 3,3 L 1,1 z // open at 2,2
    // M 2,2 L 3,3 L 1,1
    const { x, y } = path.segs[index].item
    list.removeItem(end)

    if (!path.segs[index].mate) {
      expandSmoothCurves(start + 1, end)
      // The nodes before the selected one come after the old "M" now
      for (let i = start + 1; i < index; i++) {
        const item = list.getItem(start + 1)
        list.removeItem(start + 1)
        list.insertItemBefore(item, end - 1)
      }
      // Make the selected node the new "M"
      svgCanvas.replacePathSeg(2, start, [x, y])
      list.removeItem(start + 1)
    } else {
      list.removeItem(index)
    }

    path.init().selectPt(end - 2)
    path.endChanges('Open sub-path')
  }

  /**
    * @returns {void}
    */
  deletePathNode () {
    if (!pathActionsMethod.canDeleteNodes || !path.selected_pts.length) { return }
    path.storeD()

    // Go from the last node to the first, so that the others keep their numbers.
    // The closing node of a sub-path takes the "M" with it, so it goes after
    // the other nodes of its sub-path.
    const starts = path.segs.map(({ mate, index }) => mate ? mate.index : index)
    const selPts = [...path.selected_pts].sort((a, b) => starts[b] - starts[a])

    // Deleting nodes shifts indices, and getItem can return a fresh object.
    // The Z commands stay in order until cleanup removes a closed sub-path.
    const keepLoop = path.segs.filter(seg => seg.type === 1).map(close => {
      const node = path.segs[close.index - 1]
      return node.prev === node && !selPts.includes(node.index)
    })

    for (const pt of selPts) {
      const seg = path.segs[pt - selPts.filter(other => other > starts[pt] && other < pt).length]
      // The cleanup removes a sub-path that has no other nodes
      if (seg.prev !== seg && (seg.prev || seg.next)) path.deleteSeg(seg.index)
      path.init()
    }

    // Cleanup
    const cleanup = () => {
      const segList = path.elem.pathSegList
      let len = segList.numberOfItems

      const remItems = (pos, count) => {
        while (count--) {
          segList.removeItem(pos)
        }
      }

      if (len <= 1) { return true }

      let closeIndex = keepLoop.length
      while (len--) {
        const item = segList.getItem(len)
        if (item.pathSegType === 1) {
          closeIndex--
          if (keepLoop[closeIndex]) continue
          // A point (M ... Z) has no selectable node, so it wasn't deleted.
          if (segList.getItem(len - 1).pathSegType === 2) continue
          if (segList.getItem(len - 2).pathSegType === 2) {
            keepLoop.splice(closeIndex, 1)
            remItems(len - 2, 3)
            cleanup()
            break
          }
        } else if (item.pathSegType === 2 && len > 0) {
          const prevType = segList.getItem(len - 1).pathSegType
          // Path has M M
          if (prevType === 2) {
            remItems(len - 1, 1)
            cleanup()
            break
            // Entire path ends with M
          } else if (segList.numberOfItems - 1 === len) {
            remItems(len, 1)
            cleanup()
            break
          }
        }
      }
      return false
    }

    cleanup()

    // Completely delete a path with 1 or 0 segments
    if (path.elem.pathSegList.numberOfItems <= 1) {
      // Undo has to bring back the whole path
      path.elem.setAttribute('d', path.last_d)
      pathActionsMethod.toSelectMode(path.elem)
      svgCanvas.deleteSelectedElements()
      return
    }

    path.init()
    path.clearSelection()

    // TODO: Find right way to select point now
    // path.selectPt(selPt);
    if (window.opera) { // Opera repaints incorrectly
      path.elem.setAttribute('d', path.elem.getAttribute('d'))
    }
    path.endChanges('Delete path node(s)')
  }

  // Can't seem to use `@borrows` here, so using `@see`
  /**
  * Smooth polyline into path.
  * @function module:path.pathActions.smoothPolylineIntoPath
  * @see module:path~smoothPolylineIntoPath
  */
  smoothPolylineIntoPath (element) {
    return this.#smoothPolylineIntoPath(element)
  }

  /* eslint-enable  */
  /**
  * @param {?Integer} v See {@link https://www.w3.org/TR/SVG/single-page.html#paths-InterfaceSVGPathSeg}
  * @returns {void}
  */
  setSegType (v) {
    path?.setSegType(v)
  }

  /**
    * Moves the selected nodes. Like for shapes, the distance is on the screen.
    * @param {Float} dx
    * @param {Float} dy
    * @returns {void}
    */
  moveSelectedNodes (dx, dy) {
    if (!path?.selected_pts.length) { return }
    // A path or its group can be rotated or scaled
    const start = svgCanvas.getPointFromGrip({ x: 0, y: 0 }, path)
    const end = svgCanvas.getPointFromGrip({ x: dx, y: dy }, path)
    const { elem } = path
    // Restoring only d would recenter a rotation around the changed bounds.
    const changes = { d: elem.getAttribute('d'), transform: elem.getAttribute('transform') }
    path.movePts(end.x - start.x, end.y - start.y)
    path.update()
    const cmd = new ChangeElementCommand(elem, changes, 'Move path point(s)')
    svgCanvas.endChanges({ cmd, elem })
  }

  /**
  * @param {string} attr
  * @param {Float} newValue
  * @returns {void}
  */
  moveNode (attr, newValue) {
    const selPts = path.selected_pts
    if (!selPts.length) { return }

    path.storeD()

    // Get first selected point
    const seg = path.segs[selPts[0]]
    const diff = { x: 0, y: 0 }
    diff[attr] = newValue - seg.item[attr]

    seg.move(diff.x, diff.y)
    path.endChanges('Move path point')
  }

  /**
  * @param {Element} elem
  * @returns {void}
  */
  fixEnd (elem) {
    // Adds an extra segment if the last seg before a Z doesn't end
    // at its M point
    // M0,0 L0,100 L100,100 z
    const segList = elem.pathSegList
    const len = segList.numberOfItems
    let lastM
    for (let i = 0; i < len; ++i) {
      const item = segList.getItem(i)
      if (item.pathSegType === 2) { // 2 => M segment type (move to)
        lastM = item
      } else if (i && segList.getItem(i - 1).pathSegType === 1) {
        // Drawing can go on after a Z without an M, but the nodes of a sub-path need one
        segList.insertItemBefore(elem.createSVGPathSegMovetoAbs(lastM.x, lastM.y), i)
        pathActionsMethod.fixEnd(elem)
        break
      }

      if (item.pathSegType === 1) { // 1 => Z segment type (close path)
        const prev = segList.getItem(i - 1)
        if (prev.x !== lastM.x || prev.y !== lastM.y) {
          // Add an L segment here
          const newseg = elem.createSVGPathSegLinetoAbs(lastM.x, lastM.y)
          segList.insertItemBefore(newseg, i)
          // Can this be done better?
          pathActionsMethod.fixEnd(elem)
          break
        }
      }
    }
  }

  // Can't seem to use `@borrows` here, so using `@see`
  /**
  * Convert a path to one with only absolute or relative values.
  * @function module:path.pathActions.convertPath
  * @see module:path.convertPath
  */
  convertPath (pth, toRel, digits, roundCoordinates) {
    return convertPath(pth, toRel, digits, roundCoordinates)
  }
}

// Export singleton instance for backward compatibility
export const pathActionsMethod = new PathActions()
// end pathActions
