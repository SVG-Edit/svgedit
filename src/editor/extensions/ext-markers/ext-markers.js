/**
 * @file ext-markers.js
 *
 * @license Apache-2.0
 *
 * @copyright 2010 Will Schleter based on ext-arrows.js by Copyright(c) 2010 Alexis Deveria
 * @copyright 2021 OptimistikSAS
 *
 * This extension provides for the addition of markers to the either end
 * or the middle of a line, polyline, path, polygon.
 *
 * Markers are graphics
 *
 * to simplify the coding and make the implementation as robust as possible,
 * markers are not shared - every object has its own set of markers.
 * this relationship is maintained by a naming convention between the
 * ids of the markers and the ids of the object
 *
 * The following restrictions exist for simplicty of use and programming
 *    objects and their markers to have the same color
 *    marker size is fixed
 *    an application specific attribute - se_type - is added to each marker element
 *        to store the type of marker
 *
 * @todo
 *    remove some of the restrictions above
 *
*/
import { getDrawnStyle } from '../../drawnStyle.js'

const name = 'markers'

const loadExtensionTranslation = async function (svgEditor) {
  let translationModule
  // The preferred language can be one the editor does not have; it then runs in English
  const lang = svgEditor.i18next.language
  try {
    translationModule = await import(`./locale/${lang}.js`)
  } catch (_error) {
    console.warn(`Missing translation (${lang}) for ${name} - using 'en'`)
    translationModule = await import('./locale/en.js')
  }
  svgEditor.i18next.addResourceBundle(lang, name, translationModule.default)
}

export default {
  name,
  async init () {
    const svgEditor = this
    await loadExtensionTranslation(svgEditor)
    const { svgCanvas } = svgEditor
    const { BatchCommand, ChangeElementCommand, RemoveElementCommand, InsertElementCommand } = svgCanvas.history
    const { $id, addSVGElementsFromJson: addElem } = svgCanvas
    const mtypes = ['start', 'mid', 'end']
    const markerElems = ['line', 'path', 'polyline', 'polygon']
    let settingMarker = false
    // Keep track of channels switched off by the editor, including across save/reopen.
    const pendingPaints = 'data-se-marker-pending-paints'

    // note - to add additional marker types add them below with a unique id
    // and add the associated icon(s) to marker-icons.svg
    // the geometry is normalized to a 100x100 box with the origin at lower left
    // Safari did not like negative values for low left of viewBox
    // remember that the coordinate system has +y downward
    const markerTypes = {
      nomarker: {},
      leftarrow:
        { element: 'path', attr: { d: 'M0,50 L100,90 L70,50 L100,10 Z' } },
      rightarrow:
        { element: 'path', attr: { d: 'M100,50 L0,90 L30,50 L0,10 Z' } },
      box:
        { element: 'path', attr: { d: 'M20,20 L20,80 L80,80 L80,20 Z' } },
      mcircle:
        { element: 'circle', attr: { r: 30, cx: 50, cy: 50 } }
    };

    // duplicate shapes to support unfilled (open) marker types with an _o suffix
    ['leftarrow', 'rightarrow', 'box', 'mcircle'].forEach((v) => {
      markerTypes[v + '_o'] = markerTypes[v]
    })

    /**
    * @param {Element} elem - A graphic element will have an attribute like marker-start
    * @param {"marker-start"|"marker-mid"|"marker-end"} attr
    * @returns {Element} The marker element that is linked to the graphic element
    */
    const getLinked = (elem, attr) => {
      const str = elem.getAttribute(attr)
      if (!str) { return null }
      const m = str.match(/\(#(.*)\)/)
      // "url(#mkr_end_svg_1)" would give m[1] = "mkr_end_svg_1"
      if (!m || m.length !== 2) {
        return null
      }
      return svgCanvas.getElement(m[1])
    }

    /**
     * Toggles context tool panel off/on.
     * @param {boolean} on
     * @returns {void}
    */
    const showPanel = (on, elem) => {
      $id('marker_panel').style.display = (on) ? 'block' : 'none'
      if (on && elem) {
        mtypes.forEach((pos) => {
          const marker = getLinked(elem, 'marker-' + pos)
          if (marker?.attributes?.se_type) {
            $id(`${pos}_marker_list_opts`).setAttribute('value', marker.attributes.se_type.value)
          } else {
            $id(`${pos}_marker_list_opts`).setAttribute('value', 'nomarker')
          }
        })
      }
    }

    /**
     * The undo history can still refer to a marker that a shape no longer uses,
     * even after saving took it out, so a new marker never reuses its id.
     * @param {"start"|"mid"|"end"} pos
     * @param {Element} el - The shape that gets the marker
     * @returns {string}
     */
    const getNewMarkerId = (pos, el) => {
      let id = `mkr_${pos}_${el.id}`
      for (let i = 2; svgCanvas.getElement(id) || svgCanvas.removedElements.has(id); i++) {
        // The number comes first, as the id of another shape can start with one
        id = `mkr${i}_${pos}_${el.id}`
      }
      return id
    }

    /**
     * @param {SVGMarkerElement} marker
     * @param {"start"|"mid"|"end"} pos
     * @param {Element} el - A shape that uses the marker
     * @returns {boolean} Whether the marker was made for this shape
     */
    const isOwnMarker = (marker, pos, el) => {
      return marker.id.replace(/^mkr\d+_/, 'mkr_') === `mkr_${pos}_${el.id}`
    }

    /**
    * @param {string} id
    * @param {""|"nomarker"|"nomarker"|"leftarrow"|"rightarrow"|"textmarker"|"forwardslash"|"reverseslash"|"verticalslash"|"box"|"star"|"xmark"|"triangle"|"mcircle"} seType
    * @param {Element} el - The shape that gets the marker
    * @returns {SVGMarkerElement}
    */
    const addMarker = (id, seType, el) => {
      if (seType === '' || seType === 'nomarker') { return undefined }
      const color = getDrawnStyle(el, 'stroke')
      const strokeWidth = 10
      const refX = 50
      const refY = 50
      const viewBox = '0 0 100 100'
      const markerWidth = 5
      const markerHeight = 5

      if (!markerTypes[seType]) {
        console.error(`unknown marker type: ${seType}`)
        return undefined
      }

      // create a generic marker
      const marker = addElem({
        element: 'marker',
        attr: {
          id,
          markerUnits: 'strokeWidth',
          orient: 'auto',
          style: 'pointer-events:none',
          se_type: seType
        }
      })

      const mel = addElem(markerTypes[seType])
      const fillcolor = (seType.substr(-2) === '_o')
        ? 'none'
        : color

      mel.setAttribute('fill', fillcolor)
      mel.setAttribute('stroke', color)
      mel.setAttribute('stroke-width', strokeWidth)
      if (color === 'none') {
        mel.setAttribute(pendingPaints, seType.endsWith('_o') ? 'stroke' : 'fill stroke')
      }
      marker.append(mel)

      marker.setAttribute('viewBox', viewBox)
      marker.setAttribute('markerWidth', markerWidth)
      marker.setAttribute('markerHeight', markerHeight)
      marker.setAttribute('refX', refX)
      marker.setAttribute('refY', refY)
      svgCanvas.findDefs().append(marker)

      return marker
    }

    // What a stylesheet can set on a line but not on the polyline replacing it
    const lineStyles = [
      'clip-path', 'color', 'display', 'filter', 'marker-end', 'marker-start', 'mask',
      'mix-blend-mode', 'opacity', 'paint-order', 'stroke', 'stroke-dasharray',
      'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit',
      'stroke-opacity', 'stroke-width', 'vector-effect', 'visibility'
    ]

    /**
    * @param {Element} elem
    * @returns {SVGPolylineElement}
    */
    const convertline = (elem) => {
      // this routine came from the connectors extension
      // it is needed because midpoint markers don't work with line elements
      if (elem.tagName !== 'line') { return elem }

      // Polyline points need numbers in user units, even for 1in or 50%.
      const x1 = elem.x1.baseVal.value
      const x2 = elem.x2.baseVal.value
      const y1 = elem.y1.baseVal.value
      const y2 = elem.y2.baseVal.value
      const { id } = elem

      const midPt = (' ' + ((x1 + x2) / 2) + ',' + ((y1 + y2) / 2) + ' ')
      const pline = addElem({
        element: 'polyline',
        attr: {
          points: (x1 + ',' + y1 + midPt + x2 + ',' + y2)
        }
      })
      // Keep the transform, dashes, markers and any other styling of the line
      for (const { namespaceURI, name, value } of elem.attributes) {
        if (!['id', 'x1', 'y1', 'x2', 'y2'].includes(name)) {
          pline.setAttributeNS(namespaceURI, name, value)
        }
      }
      // Keep the title and description with the replacement. Undo needs
      // the originals to stay on the line.
      for (const child of elem.children) {
        pline.append(child.cloneNode(true))
      }
      // A line has no inside to fill, but a polyline does
      pline.setAttribute('fill', 'none')

      const batchCmd = new BatchCommand()
      elem.insertAdjacentElement('afterend', pline)
      batchCmd.addSubCommand(new InsertElementCommand(pline))
      batchCmd.addSubCommand(new RemoveElementCommand(elem, elem.nextSibling, elem.parentNode))
      const lineStyle = getComputedStyle(elem)
      const styles = lineStyles.map(name => [name, lineStyle.getPropertyValue(name)])
      elem.remove()
      svgCanvas.clearSelection()
      pline.id = id
      // A rule such as `line { stroke: red }` no longer applies
      const plineStyle = getComputedStyle(pline)
      for (const [name, value] of [...styles, ['fill', 'none']]) {
        if (plineStyle.getPropertyValue(name) === value) continue
        pline.style.setProperty(name, value)
        // An important rule for polylines can still override a normal inline style.
        if (plineStyle.getPropertyValue(name) !== value) pline.style.setProperty(name, value, 'important')
      }
      svgCanvas.addToSelection([pline])
      svgCanvas.addCommandToHistory(batchCmd)
      return pline
    }

    /**
    *
    * @returns {void}
    */
    const setMarker = (pos, markerType) => {
      const selElems = svgCanvas.getSelectedElements()
      if (selElems.length === 0) return
      const markerName = 'marker-' + pos
      const el = selElems[0]
      const oldValue = el.getAttribute(markerName)
      const batchCmd = new BatchCommand('Change ' + markerName)
      // Leave the old marker, as other shapes can use it. Saving takes out unused ones.
      if (markerType === '' || markerType === 'nomarker') {
        el.removeAttribute(markerName)
      } else if (getLinked(el, markerName)?.getAttribute('se_type') !== markerType) {
        const marker = addMarker(getNewMarkerId(pos, el), markerType, el)
        if (!marker) return
        batchCmd.addSubCommand(new InsertElementCommand(marker))
        el.setAttribute(markerName, `url(#${marker.id})`)
      }
      if (el.getAttribute(markerName) !== oldValue) {
        batchCmd.addSubCommand(new ChangeElementCommand(el, { [markerName]: oldValue }))
        svgCanvas.addCommandToHistory(batchCmd)
      }
      if (el.tagName === 'line' && pos === 'mid' && el.hasAttribute(markerName)) {
        convertline(el)
      }
      // A marker edit already updated its position. Leave the other markers alone.
      settingMarker = true
      try {
        svgCanvas.call('changed', selElems)
      } finally {
        settingMarker = false
      }
    }

    /**
     * Called when the main system modifies an object. This routine changes
     *   the associated markers to be the same color.
     * @param {Element} elem
     * @returns {void}
    */
    const colorChanged = (elem) => {
      const color = getDrawnStyle(elem, 'stroke')
      // A deleted shape has no computed stroke. Keep its marker color for undo.
      if (!color) return

      mtypes.forEach((pos) => {
        const marker = getLinked(elem, 'marker-' + pos)
        if (!marker) { return }
        const type = marker.getAttribute('se_type')
        if (type === null) return // not created by this extension
        if (!isOwnMarker(marker, pos, elem)) { return } // made for another shape
        const ch = marker.lastElementChild
        if (!ch) { return }
        const known = Object.hasOwn(markerTypes, type) && type !== 'nomarker'
        const waiting = known && ch.getAttribute(pendingPaints)?.split(' ')
        const channels = ['fill', 'stroke'].filter(attr => {
          const paint = ch.getAttribute(attr)
          return (paint && paint !== 'none') || (waiting && waiting.includes(attr))
        })
        for (const attr of channels) ch.setAttribute(attr, color)
        if (known) {
          if (color === 'none' && channels.length) ch.setAttribute(pendingPaints, channels.join(' '))
          else ch.removeAttribute(pendingPaints)
        }
      })
    }

    /**
    * Called when the main system creates or modifies an object.
    * Its primary purpose is to create new markers for cloned objects.
    * @param {Element} el
    * @returns {void}
    */
    const updateReferences = (el) => {
      const selElems = svgCanvas.getSelectedElements()
      // Undo and redo clear the selection and bring back the markers themselves
      if (!selElems.includes(el)) return
      mtypes.forEach((pos) => {
        const markerName = 'marker-' + pos
        const marker = getLinked(el, markerName)
        if (!marker || !marker.attributes.se_type) { return } // not created by this extension
        if (!isOwnMarker(marker, pos, el)) {
          const newMarkerId = getNewMarkerId(pos, el)
          addMarker(newMarkerId, marker.attributes.se_type.value, el)
          svgCanvas.changeSelectedAttribute(markerName, 'url(#' + newMarkerId + ')')
          svgCanvas.call('changed', selElems)
        }
      })
    }

    return {
      name: svgEditor.i18next.t(`${name}:name`),
      // The callback should be used to load the DOM with the appropriate UI items
      callback () {
        // Add the context panel and its handler(s)
        const panelTemplate = document.createElement('template')
        // create the marker panel
        let innerHTML = '<div id="marker_panel">'
        const markerIds = svgEditor.i18next.t(`${name}:langList`, { returnObjects: true }).map(({ id }) => id)
        mtypes.forEach((pos, index) => {
          innerHTML += `<se-list id="${pos}_marker_list_opts" title="${name}:contextTools.${index * 2 + 1}.title" label="" width="22px" height="22px">`
          Object.entries(markerTypes).forEach(([marker, _mkr]) => {
            innerHTML += `<se-list-item id="mkr_${pos}_${marker}" value="${marker}" title="${name}:langList.${markerIds.indexOf(marker)}.title" src="${marker}.svg" img-height="22px"></se-list-item>`
          })
          innerHTML += '</se-list>'
        })
        innerHTML += '</div>'
        panelTemplate.innerHTML = innerHTML
        $id('tools_top').appendChild(panelTemplate.content.cloneNode(true))
        // don't display the panels on start
        showPanel(false)
        mtypes.forEach((pos) => {
          $id(`${pos}_marker_list_opts`).addEventListener('change', (evt) => {
            setMarker(pos, evt.detail.value)
          })
        })
      },
      selectedChanged (opts) {
        // Use this to update the current selected elements
        if (opts.elems.length === 0) showPanel(false)
        opts.elems.forEach((elem) => {
          if (elem && markerElems.includes(elem.tagName)) {
            if (opts.selectedElement && !opts.multiselected) {
              showPanel(true, elem)
            } else {
              showPanel(false)
            }
          } else {
            showPanel(false)
          }
        })
      },
      elementChanged (opts) {
        if (settingMarker) return
        opts.elems.forEach((elem, index) => {
          if (!elem || !(elem.getAttribute('marker-start') ||
            elem.getAttribute('marker-mid') || elem.getAttribute('marker-end'))) return
          // Reference updates can change the selection. Don't repeat them for a batch.
          if (index === 0) updateReferences(elem)
          colorChanged(elem)
        })
      }
    }
  }
}
