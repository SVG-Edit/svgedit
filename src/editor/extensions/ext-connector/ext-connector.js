/**
 * @file ext-connector.js
 *
 * @license MIT
 *
 * @copyright 2010 Alexis Deveria
 * @copyright 2023 Optimistik SAS
 *
 */

import { determinant } from '@svgedit/svgcanvas/core/recalculate.js'
import { transformPoint } from '@svgedit/svgcanvas/core/math.js'
import { strokeLength } from '@svgedit/svgcanvas/core/stroke-length.js'
import { withoutWireframe } from '../../drawnStyle.js'
import { widenZeroDrawingStroke } from '@svgedit/svgcanvas/core/stroke-width.js'

const name = 'connector'

const loadExtensionTranslation = async function (svgEditor) {
  let translationModule
  const lang = svgEditor.i18next.language
  try {
    translationModule = await import(`./locale/${lang}.js`)
  } catch (_error) {
    // eslint-disable-next-line no-console
    console.warn(`Missing translation (${lang}) for ${name} - using 'en'`)
    translationModule = await import('./locale/en.js')
  }
  svgEditor.i18next.addResourceBundle(lang, name, translationModule.default)
}

export default {
  name,
  async init (S) {
    const svgEditor = this
    const { svgCanvas } = svgEditor
    const { getElement, $id, $click, addSVGElementsFromJson } = svgCanvas
    const { svgroot, selectorManager } = S
    const seNs = svgCanvas.getEditorNS()
    await loadExtensionTranslation(svgEditor)

    let curLine
    let startElem
    let endElem

    let started = false
    let connections = []

    const parseEndpoints = value => value?.match(/\S+/g) ?? []
    const connectorLines = () => svgCanvas.getSvgContent().querySelectorAll('polyline[*|connector]')

    // A copied or renamed connector can have any ID. Both ends need a point to update.
    const endpointIds = line => {
      const ids = parseEndpoints(line.getAttributeNS(seNs, 'connector'))
      return ids.length === 2 && line.points?.numberOfItems >= 2 ? ids : null
    }

    const getConnectors = () => Array.from(connectorLines()).filter(endpointIds)

    // Save the original groupSelectedElements method
    const originalGroupSelectedElements = svgCanvas.groupSelectedElements

    // Override the original groupSelectedElements to exclude connectors
    svgCanvas.groupSelectedElements = function (...args) {
      // Remove connectors from selection
      svgCanvas.removeFromSelection(getConnectors())

      // Call the original method
      return originalGroupSelectedElements.apply(this, args)
    }

    // Save the original moveSelectedElements method
    const originalMoveSelectedElements = svgCanvas.moveSelectedElements

    // Override the original moveSelectedElements to handle connectors
    svgCanvas.moveSelectedElements = function (...args) {
      // Call the original method and store its result
      const cmd = originalMoveSelectedElements.apply(this, args)

      // Update connectors
      updateConnectors(svgCanvas.getSelectedElements())

      // Return the result of the original method
      return cmd
    }

    // Save the original deleteSelectedElements method
    const originalDeleteSelectedElements = svgCanvas.deleteSelectedElements

    // Override the original deleteSelectedElements to delete the connectors of
    // the shapes with them, so that one undo brings everything back
    svgCanvas.deleteSelectedElements = function (...args) {
      const selected = svgCanvas.getSelectedElements().filter(Boolean)
      const connectors = getConnectors().filter(connector => {
        const ids = endpointIds(connector)
        return !selected.some(elem => elem.contains(connector)) && ids.some(id => {
          const shape = getElement(id)
          return shape && selected.some(elem => elem.contains(shape))
        })
      })
      if (connectors.length) svgCanvas.addToSelection(connectors)

      return originalDeleteSelectedElements.apply(this, args)
    }

    /**
     * getBBintersect
     * @param {Float} x
     * @param {Float} y
     * @param {module:utilities.BBoxObject} bb
     * @param {{x: number, y: number}|null} offset
     * @returns {module:math.XYObject}
     */
    const getBBintersect = (x, y, bb, offset) => {
      // Adjust bounding box if offset is provided
      if (offset) {
        bb = { ...bb } // Create a shallow copy
        bb.width += offset.x
        bb.height += offset.y
        bb.x -= offset.x / 2
        bb.y -= offset.y / 2
      }

      // Calculate center of bounding box
      const midX = bb.x + bb.width / 2
      const midY = bb.y + bb.height / 2

      // Calculate lengths from (x, y) to center
      const lenX = x - midX
      const lenY = y - midY

      // Calculate slope of line from (x, y) to center
      const slope = Math.abs(lenY / lenX)

      // Calculate ratio to find intersection point
      let ratio
      if (slope < bb.height / bb.width) {
        ratio = bb.width / 2 / Math.abs(lenX)
      } else {
        ratio = lenY ? bb.height / 2 / Math.abs(lenY) : 0
      }

      // Calculate intersection point
      return {
        x: midX + lenX * ratio,
        y: midY + lenY * ratio
      }
    }

    /**
     * getOffset
     * @param {"start"|"end"} side - The side of the line ("start" or "end") where the marker may be present.
     * @param {Element} line - The line element to check for a marker.
     * @param {SVGMatrix} [toLine] - From the parent to the line's coordinates.
     * @returns {{x: number, y: number}|null} Marker clearance along each axis.
     */
    const getOffset = (side, line, toLine) => withoutWireframe(line, () => {
      const style = getComputedStyle(line)
      const marker = style.getPropertyValue('marker-' + side)
      if (!marker || marker === 'none') return null
      // TODO: Measure the marker geometry and reference point instead of assuming five stroke widths.
      const size = strokeLength(line, style.strokeWidth) * 5
      if (!Number.isFinite(size) || !size) return null
      // The clearance is measured in the parent, the stroke in the line or on screen.
      const frame = style.vectorEffect === 'non-scaling-stroke' ? line.parentElement?.getScreenCTM?.() : toLine
      if (frame && determinant(frame)) {
        const inverse = frame.inverse()
        const x = size * Math.hypot(inverse.a, inverse.c)
        const y = size * Math.hypot(inverse.b, inverse.d)
        if (Number.isFinite(x) && Number.isFinite(y)) return { x, y }
      }
      return { x: size, y: size }
    })

    /**
     * showPanel
     * @param {boolean} on - Determines whether to show or hide the elements.
     * @returns {void}
     */
    const showPanel = on => {
      // Find the 'connector_rules' or create it if it doesn't exist.
      let connRules = $id('connector_rules')
      if (!connRules) {
        connRules = document.createElement('style')
        connRules.setAttribute('id', 'connector_rules')
        document.getElementsByTagName('head')[0].appendChild(connRules)
      }

      // Update the content of <style> element to either hide or show certain elements.
      connRules.textContent = !on
        ? ''
        : '#tool_clone, #tool_topath, #tool_angle, #xy_panel { display: none !important; }'

      // Update the display property of the <style> element itself based on the 'on' value.
      if ($id('connector_rules')) {
        $id('connector_rules').style.display = on ? 'block' : 'none'
      }
    }

    /**
     * setPoint
     * @param {Element} elem - The SVG element.
     * @param {Integer|"end"} pos - The position index or "end".
     * @param {Float} x - The x-coordinate.
     * @param {Float} y - The y-coordinate.
     * @param {boolean} [setMid] - Whether to set the midpoint.
     * @returns {void}
     */
    const setPoint = (elem, pos, x, y, setMid) => {
      // Create a new SVG point
      const pts = elem.points
      const pt = svgroot.createSVGPoint()
      pt.x = x
      pt.y = y

      // If position is "end", set it to the last index
      if (pos === 'end') {
        pos = pts.numberOfItems - 1
      }

      // Try replacing the point at the specified position
      pts.replaceItem(pt, pos)

      // Optionally, set the midpoint
      if (setMid && pts.numberOfItems === 3) {
        const ptStart = pts.getItem(0)
        const ptEnd = pts.getItem(pts.numberOfItems - 1)
        setPoint(elem, 1, (ptEnd.x + ptStart.x) / 2, (ptEnd.y + ptStart.y) / 2)
      }
    }

    const connectorFrame = (line, boxRelative) => {
      const screen = line.getScreenCTM()
      const parent = line.parentElement?.getScreenCTM?.()
      if (!screen || !parent || !determinant(screen) || !determinant(parent)) return
      if (boxRelative) {
        // Firefox can report the right rotation but the wrong origin for
        // fill-box. Anchor the matrix to the visible center in both browsers.
        const box = line.getBBox()
        const rect = line.getBoundingClientRect()
        const center = transformPoint(box.x + box.width / 2, box.y + box.height / 2, screen)
        screen.e += rect.left + rect.width / 2 - center.x
        screen.f += rect.top + rect.height / 2 - center.y
      }
      return parent.inverse().multiply(screen)
    }

    const updatePoints = (line, conn, bb, altBB, pre, altPre) => {
      if (!altBB) return
      // Both boxes are in the parent. Map just the endpoints into the line,
      // including any CSS that overrides the SVG transform.
      const style = getComputedStyle(line)
      let toLine
      let boxRelative = false
      const transforms = [style.transform, style.scale, style.rotate, style.translate]
      if (line.hasAttribute('transform') || transforms.some(value => value && value !== 'none')) {
        // Firefox can return an identity screen matrix for a singular transform.
        if (style.transform !== 'none' && !determinant(new DOMMatrix(style.transform))) return
        if (style.scale?.split(' ').some(factor => parseFloat(factor) === 0)) return
        boxRelative = style.transformBox !== 'view-box'
        const frame = connectorFrame(line, boxRelative)
        if (!frame) return
        toLine = frame.inverse()
      }
      const srcX = altBB.x + altBB.width / 2
      const srcY = altBB.y + altBB.height / 2
      const pt = getBBintersect(srcX, srcY, bb, getOffset(pre, line, toLine))
      const pt2 = getBBintersect(pt.x, pt.y, altBB, getOffset(altPre, line, toLine))
      const first = toLine ? transformPoint(pt.x, pt.y, toLine) : pt
      const second = toLine ? transformPoint(pt2.x, pt2.y, toLine) : pt2
      setPoint(line, conn.is_start ? 0 : 'end', first.x, first.y)
      setPoint(line, conn.is_start ? 'end' : 0, second.x, second.y, true)

      // With a box-relative origin the new points can also move the transform
      // itself. Translating the entire polyline moves its box by the same
      // amount, so the correction is in parent units, even under rotation.
      if (boxRelative) {
        const frame = connectorFrame(line, true)
        if (!frame) return
        const actual = transformPoint(first.x, first.y, frame)
        const dx = pt.x - actual.x
        const dy = pt.y - actual.y
        if (dx || dy) {
          for (const point of line.points) {
            point.x += dx
            point.y += dy
          }
        }
      }
    }

    const updateLine = (diffX, diffY) => {
      const dataStorage = svgCanvas.getDataStorage()
      const parent = svgCanvas.getCurrentGroup?.() || svgCanvas.getCurrentDrawing().getCurrentLayer()

      for (const conn of connections) {
        const {
          connector: line,
          is_start: isStart,
          start_x: startX,
          start_y: startY
        } = conn

        const pre = isStart ? 'start' : 'end'
        const altPre = isStart ? 'end' : 'start'

        // The drag delta is local to the active group or layer. A connector
        // in a different container needs the moved shape in its own coordinates.
        const bb = line.parentElement === parent
          ? { ...dataStorage.get(line, `${pre}_bb`), x: startX + diffX, y: startY + diffY }
          : svgCanvas.getStrokedBBox([conn.elem], line.parentElement)
        if (!bb) continue

        dataStorage.put(line, `${pre}_bb`, bb)

        // Get center point of connected element
        const altBB = dataStorage.get(line, `${altPre}_bb`)

        updatePoints(line, conn, bb, altBB, pre, altPre)
      }
    }

    // Finds connectors associated with selected elements
    const findConnectors = (elems = []) => {
      // Fetch data storage object from svgCanvas
      const dataStorage = svgCanvas.getDataStorage()

      const connectors = getConnectors()
      // Reset connections array
      connections = []

      // Loop through each connector
      for (const connector of connectors) {
        const parts = [] // To hold the starting and ending elements connected by the connector

        // The names in the drawing can change on rename, undo or redo.
        // Refresh the cached bounds only when an endpoint changes.
        const ids = endpointIds(connector)
        for (const [i, pos] of ['start', 'end'].entries()) {
          const id = ids[i]
          const part = id && getElement(id)
          if (part && dataStorage.get(connector, `c_${pos}`) !== id) {
            dataStorage.put(connector, `c_${pos}`, id)
            dataStorage.put(connector, `${pos}_bb`, svgCanvas.getStrokedBBox([part], connector.parentElement))
          }
          parts.push(part)
        }

        // A shape can be gone, for example with its layer. Leave the connector alone.
        if (!parts.every(Boolean)) continue

        // Loop through the starting and ending elements connected by the connector
        for (let i = 0; i < 2; i++) {
          const cElem = parts[i]
          const parents = svgCanvas.getParents(cElem.parentNode)

          // Test each end independently. Moving the start's group need not move the end.
          if (elems.includes(cElem) || parents?.some(el => elems.includes(el))) {
            const bb = svgCanvas.getStrokedBBox([cElem], connector.parentElement)

            // Add connection information to the connections array
            connections.push({
              elem: cElem,
              connector,
              is_start: i === 0,
              start_x: bb.x,
              start_y: bb.y
            })
          }
        }
      }
    }

    /**
     * Updates the connectors based on selected elements.
     * @param {Element[]} [elems] - Optional array of selected elements.
     * @returns {void}
     */
    const updateConnectors = elems => {
      const dataStorage = svgCanvas.getDataStorage()

      // Find connectors associated with selected elements
      findConnectors(elems)

      if (connections.length) {
        // Iterate through each connection to update its state
        for (const conn of connections) {
          const {
            elem,
            connector: line,
            is_start: isStart,
            start_x: startX,
            start_y: startY
          } = conn

          // Determine whether the connection starts or ends with this element
          const pre = isStart ? 'start' : 'end'

          // Update the bounding box for this element
          const bb = svgCanvas.getStrokedBBox([elem], line.parentElement)
          bb.x = startX
          bb.y = startY
          dataStorage.put(line, `${pre}_bb`, bb)

          // Determine the opposite end ('start' or 'end') of the connection
          const altPre = isStart ? 'end' : 'start'

          // Retrieve the bounding box for the connected element at the opposite end
          const bb2 = dataStorage.get(line, `${altPre}_bb`)

          updatePoints(line, conn, bb, bb2, pre, altPre)
        }
      }
    }

    /**
     * Do on reset.
     * @returns {void}
     */
    const reset = () => {
      const dataStorage = svgCanvas.getDataStorage()
      for (const element of connectorLines()) {
        const connData = endpointIds(element)
        if (connData) {
          const [start, end] = connData.map(id => getElement(id))
          // A shape can be missing, for example after its layer was deleted
          const sbb = start && svgCanvas.getStrokedBBox([start], element.parentElement)
          const ebb = end && svgCanvas.getStrokedBBox([end], element.parentElement)
          dataStorage.put(element, 'c_start', connData[0])
          dataStorage.put(element, 'c_end', connData[1])
          dataStorage.put(element, 'start_bb', sbb)
          dataStorage.put(element, 'end_bb', ebb)
          svgCanvas.getEditorNS(true)
        }
      }
    }

    reset()

    return {
      name: svgEditor.i18next.t(`${name}:name`),
      callback () {
        // Add the button and its handler(s)
        const buttonTemplate = document.createElement('template')
        const title = `${name}:buttons.0.title`
        buttonTemplate.innerHTML = `
         <se-button id="tool_connect" title="${title}" src="conn.svg"></se-button>
         `
        $id('tools_left').append(buttonTemplate.content.cloneNode(true))
        $click($id('tool_connect'), () => {
          if (this.leftPanel.updateLeftPanel('tool_connect')) {
            svgCanvas.setMode('connector')
          }
        })
      },
      mouseDown (opts) {
        // Retrieve necessary data from the SVG canvas and the event object
        const dataStorage = svgCanvas.getDataStorage()
        const svgContent = svgCanvas.getSvgContent()
        const { event: e, start_x: startX, start_y: startY } = opts
        const mode = svgCanvas.getMode()

        if (mode === 'connector') {
          // Return if the line is already started
          if (started) return undefined

          const mouseTarget = e.target
          const parents = svgCanvas.getParents(mouseTarget.parentNode)

          // Check if the target is a child of the main SVG content
          if (parents.includes(svgContent)) {
            // Identify the connectable element, considering foreignObject elements
            const fo = svgCanvas.getClosest(
              mouseTarget.parentNode,
              'foreignObject'
            )
            startElem = fo || mouseTarget

            // Retrieve the bounding box and calculate the center of the start element
            const parent = svgCanvas.getCurrentGroup?.() || svgCanvas.getCurrentDrawing().getCurrentLayer()
            const bb = svgCanvas.getStrokedBBox([startElem], parent)
            const x = bb.x + bb.width / 2
            const y = bb.y + bb.height / 2

            // Set the flag to indicate the line has started
            started = true

            // A connector has only its stroke to show
            widenZeroDrawingStroke(svgCanvas)

            // Create a new polyline element
            curLine = addSVGElementsFromJson({
              element: 'polyline',
              curStyles: true,
              attr: {
                id: 'conn_' + svgCanvas.getNextId(),
                points: `${x},${y} ${x},${y} ${startX},${startY}`,
                fill: 'none',
                style: 'pointer-events:none'
              }
            })

            // Store the bounding box of the start element
            dataStorage.put(curLine, 'start_bb', bb)
          }

          return { started }
        }

        if (mode === 'select') {
          findConnectors(svgCanvas.getSelectedElements())
        }

        return undefined
      },
      mouseMove (opts) {
        const dataStorage = svgCanvas.getDataStorage()
        const zoom = svgCanvas.getZoom()
        // const e = opts.event;
        const x = opts.mouse_x / zoom
        const y = opts.mouse_y / zoom

        const mode = svgCanvas.getMode()
        if (mode === 'connector' && started) {
          // const sw = curLine.getAttribute('stroke-width') * 3;
          // Set start point (adjusts based on bb)
          const pt = getBBintersect(
            x,
            y,
            dataStorage.get(curLine, 'start_bb'),
            getOffset('start', curLine)
          )
          setPoint(curLine, 0, pt.x, pt.y, true)

          // Set end point
          setPoint(curLine, 'end', x, y, true)
        } else if (mode === 'select' && connections.length && opts.selectionDelta) {
          for (const elem of svgCanvas.getSelectedElements()) {
            if (elem && dataStorage.has(elem, 'c_start')) {
              svgCanvas.removeFromSelection([elem])
              elem.transform.baseVal.clear()
            }
          }
          updateLine(opts.selectionDelta.x, opts.selectionDelta.y)
        }
      },
      mouseUp (opts) {
        // Get necessary data and initial setups
        const dataStorage = svgCanvas.getDataStorage()
        const svgContent = svgCanvas.getSvgContent()
        const { event: e } = opts
        let mouseTarget = e.target

        // Early exit if not in connector mode
        if (svgCanvas.getMode() !== 'connector' || !started) return undefined

        // Check for a foreignObject parent and update mouseTarget if found
        const fo = svgCanvas.getClosest(mouseTarget.parentNode, 'foreignObject')
        if (fo) mouseTarget = fo

        // Check if the target is a child of the main SVG content
        const parents = svgCanvas.getParents(mouseTarget.parentNode)
        const isInSvgContent = parents.includes(svgContent)

        if (mouseTarget === startElem) {
          // Case: Started drawing line via click
          started = true
          return {
            keep: true,
            element: null,
            started
          }
        }

        if (!isInSvgContent) {
          // Case: Invalid target element; remove the line
          curLine?.remove()
          started = false
          return {
            keep: false,
            element: null,
            started
          }
        }

        // Valid target element for the end of the line
        endElem = mouseTarget

        const startId = startElem?.id || ''
        const endId = endElem?.id || ''
        const connStr = `${startId} ${endId}`
        const altStr = `${endId} ${startId}`

        // Prevent duplicate connectors
        const dupe = getConnectors().filter(
          conn =>
            conn.getAttributeNS(seNs, 'connector') === connStr ||
            conn.getAttributeNS(seNs, 'connector') === altStr
        )

        if (dupe.length) {
          curLine.remove()
          started = false
          return {
            keep: false,
            element: null,
            started: false
          }
        }

        // Snap both ends to the shapes, even when no preview move was delivered.
        const bb = svgCanvas.getStrokedBBox([endElem], curLine.parentElement)
        updatePoints(curLine, { is_start: true }, dataStorage.get(curLine, 'start_bb'), bb, 'start', 'end')

        // Save metadata to the connector
        dataStorage.put(curLine, 'c_start', startId)
        dataStorage.put(curLine, 'c_end', endId)
        dataStorage.put(curLine, 'end_bb', bb)
        curLine.setAttributeNS(seNs, 'se:connector', connStr)
        curLine.setAttribute('opacity', svgCanvas.getOpacity())

        // Finalize the connector
        svgCanvas.addToSelection([curLine])
        svgCanvas.moveToBottomSelectedElement()
        selectorManager.requestSelector(curLine).showGrips(false)

        started = false
        return {
          keep: true,
          element: curLine,
          started
        }
      },
      selectedChanged (opts) {
        // Get necessary data storage and SVG content
        const dataStorage = svgCanvas.getDataStorage()

        // Exit early if there are no connectors
        if (!getConnectors().length) return

        // If the current mode is 'connector', switch to 'select'
        if (svgCanvas.getMode() === 'connector') {
          svgCanvas.setMode('select')
        }

        // Get currently selected elements
        const { elems: selElems } = opts

        // Iterate through selected elements
        for (const elem of selElems) {
          // If the element has a connector start, handle it
          if (elem && dataStorage.has(elem, 'c_start')) {
            selectorManager.requestSelector(elem).showGrips(false)

            // Show panel depending on selection state
            showPanel(opts.selectedElement && !opts.multiselected)
          } else {
            // Hide panel if no connector start
            showPanel(false)
          }
        }

        // Update connectors based on selected elements
        updateConnectors(svgCanvas.getSelectedElements())
      },
      elementChanged (opts) {
        // Get the necessary data storage
        const dataStorage = svgCanvas.getDataStorage()

        // Get the first element from the options; exit early if it's null
        let [elem] = opts.elems
        if (!elem) return

        // Reinitialize if it's the main SVG content
        if (elem.tagName === 'svg' && elem.id === 'svgcontent') {
          reset()
        }

        // Check for marker attributes and update offsets
        const { markerStart, markerMid, markerEnd } = elem.attributes
        if (markerStart || markerMid || markerEnd) {
          curLine = elem
          dataStorage.put(elem, 'start_off', Boolean(markerStart))
          dataStorage.put(elem, 'end_off', Boolean(markerEnd))

          // Convert lines to polyline if there's a mid-marker
          if (elem.tagName === 'line' && markerMid) {
            const { x1, x2, y1, y2, id } = elem.attributes

            const midPt = `${(Number(x1.value) + Number(x2.value)) / 2},${
              (Number(y1.value) + Number(y2.value)) / 2
            }`
            const pline = addSVGElementsFromJson({
              element: 'polyline',
              attr: {
                points: `${x1.value},${y1.value} ${midPt} ${x2.value},${y2.value}`,
                stroke: elem.getAttribute('stroke'),
                'stroke-width': elem.getAttribute('stroke-width'),
                'marker-mid': markerMid.value,
                fill: 'none',
                opacity: elem.getAttribute('opacity') || 1
              }
            })

            elem.insertAdjacentElement('afterend', pline)
            elem.remove()
            svgCanvas.clearSelection()
            pline.id = id.value
            svgCanvas.addToSelection([pline])
            elem = pline
          }
        }

        // Update connectors based on the current element
        if (getConnectors().includes(elem)) {
          const start = getElement(dataStorage.get(elem, 'c_start'))
          updateConnectors([start])
        } else {
          // Undo and redo clear the selection before dispatching the change.
          updateConnectors(opts.elems)
        }
      },
      IDsUpdated (input) {
        const remove = []
        for (const elem of input.elems) {
          if (!('se:connector' in elem.attr)) continue

          // A pasted line needs both shapes in the copy, regardless of the
          // whitespace between their IDs in the original drawing.
          const ids = parseEndpoints(elem.attr['se:connector'])
          if (ids.length === 2 && ids.every(id => Object.hasOwn(input.changes, id))) {
            elem.attr['se:connector'] = ids.map(id => input.changes[id]).join(' ')
          } else {
            remove.push(elem.attr.id)
          }
        }
        return { remove }
      },
      toolButtonStateUpdate (opts) {
        const button = document.getElementById('tool_connect')
        if (opts.nostroke && button.pressed === true) {
          if (started) {
            curLine.remove()
            started = false
          }
          svgEditor.leftPanel.clickSelect()
        }
        button.disabled = opts.nostroke
      }
    }
  }
}
