/**
 * @file ext-polystar.js
 *
 *
 * @copyright 2010 CloudCanvas, Inc. All rights reserved
 * @copyright 2021 Optimistik SAS, Inc. All rights reserved
 * @license MIT
 *
 */

const name = 'polystar'
const defaultRadiusMultiplier = 3

const loadExtensionTranslation = async function (svgEditor) {
  let translationModule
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
    const { svgCanvas } = svgEditor
    const { BatchCommand, ChangeElementCommand } = svgCanvas.history
    const addToHistory = (cmd) => { svgCanvas.undoMgr.addCommandToHistory(cmd) }
    const { $id, $click } = svgCanvas
    let selElems
    let started
    let newFO
    await loadExtensionTranslation(svgEditor)

    /**
     * @param {boolean} on true=display
     * @param {string} tool "star" or "polygone"
     * @returns {void}
     */
    const showPanel = (on, tool) => {
      if (on) {
        $id(`${tool}_panel`).style.removeProperty('display')
      } else {
        $id(`${tool}_panel`).style.display = 'none'
      }
    }

    const updateStar = (attribute, value) => {
      const star = selElems?.[0]
      if (star?.getAttribute('shape') !== 'star' || selElems[1]) return

      const oldValues = {
        [attribute]: star.getAttribute(attribute),
        points: star.getAttribute('points'),
        r2: star.getAttribute('r2')
      }
      if (Number(oldValues[attribute]) === Number(value)) return

      // Older stars repeat their first two vertices at the end of the polygon.
      const previousCount = Number(star.getAttribute('point'))
      const outer = Array.from(star.points).slice(0, previousCount * 2).filter((_, index) => index % 2 === 0)
      if (!outer.length || outer.length !== previousCount) return

      const parameter = (name, fallback) => Number(attribute === name ? value : (star.getAttribute(name) ?? fallback))
      const pointCount = parameter('point')
      const multiplier = parameter('starRadiusMultiplier', defaultRadiusMultiplier)
      const shift = parameter('radialshift', 0)
      if (!Number.isSafeInteger(pointCount) || pointCount < 1 || !Number.isFinite(multiplier) || multiplier < 1 || !Number.isFinite(shift)) return

      const center = outer.reduce(({ x, y }, vertex) => ({
        x: x + vertex.x / previousCount,
        y: y + vertex.y / previousCount
      }), { x: 0, y: 0 })
      if (previousCount === 1) {
        center.x = Number(star.getAttribute('cx'))
        center.y = Number(star.getAttribute('cy'))
      }
      const firstAxis = { x: outer[0].x - center.x, y: outer[0].y - center.y }
      let secondAxis

      // Recover both axes from the outer vertices so editing also keeps
      // the shape of a star that has been stretched.
      if (previousCount > 2) {
        const step = 2 * Math.PI / previousCount
        const sin = Math.sin(step)
        const cos = Math.cos(step)
        secondAxis = {
          x: (outer[1].x - center.x - firstAxis.x * cos) / sin,
          y: (outer[1].y - center.y - firstAxis.y * cos) / sin
        }
      } else {
        // With only one or two tips, the inner vertex carries the stretch
        // along the other axis. Undo its saved scale and angular offset.
        const inner = star.points[1]
        if (!inner) return
        const angle = Math.PI / previousCount + Number(star.getAttribute('radialshift'))
        const radiusRatio = Number(star.getAttribute('starRadiusMultiplier') ?? defaultRadiusMultiplier)
        const sin = Math.sin(angle)
        const cos = Math.cos(angle)
        // Collinear vertices carry no information about the other axis.
        secondAxis = Math.abs(sin) < 1e-8
          ? { x: -firstAxis.y, y: firstAxis.x }
          : {
              x: ((inner.x - center.x) * radiusRatio - firstAxis.x * cos) / sin,
              y: ((inner.y - center.y) * radiusRatio - firstAxis.y * cos) / sin
            }
      }
      const vertexAt = (angle, scale) => {
        const cos = Math.cos(angle) * scale
        const sin = Math.sin(angle) * scale
        const x = center.x + firstAxis.x * cos + secondAxis.x * sin
        const y = center.y + firstAxis.y * cos + secondAxis.y * sin
        return `${x},${y}`
      }

      const points = []
      for (let index = 0; index < pointCount; index++) {
        const angle = 2 * Math.PI * index / pointCount
        points.push(vertexAt(angle, 1), vertexAt(angle + Math.PI / pointCount + shift, 1 / multiplier))
      }
      star.setAttribute(attribute, value)
      svgCanvas.changeSelectedAttributeNoUndo('points', points.join(' '), [star])
      star.setAttribute('r2', Number(star.getAttribute('r')) / multiplier)
      addToHistory(new ChangeElementCommand(star, oldValues))
      svgCanvas.call('changed', selElems)
    }

    /**
     * @param {Float} n angle
     * @return {Float} cotangeante
     */
    const cot = (n) => 1 / Math.tan(n)

    /**
     * @param {Float} n angle
     * @returns {Float} sec
     */
    const sec = (n) => 1 / Math.cos(n)

    return {
      name: svgEditor.i18next.t(`${name}:name`),
      // The callback should be used to load the DOM with the appropriate UI items
      callback () {
        // Add the button and its handler(s)
        // Note: the star extension needs to be loaded before the polygon extension
        const fbtitle = `${name}:title`
        const titleStar = `${name}:buttons.0.title`
        const titlePolygon = `${name}:buttons.1.title`
        const buttonTemplate = `
            <se-flyingbutton id="tools_polygon" title="${fbtitle}">
              <se-button id="tool_star" title="${titleStar}" src="star.svg">
              </se-button>
              <se-button id="tool_polygon" title="${titlePolygon}" src="polygon.svg">
              </se-button>
            </se-flyingbutton>
          `
        svgCanvas.insertChildAtIndex($id('tools_left'), buttonTemplate, 10)
        // handler
        $click($id('tool_star'), () => {
          if (this.leftPanel.updateLeftPanel('tool_star')) {
            svgCanvas.setMode('star')
            showPanel(true, 'star')
            showPanel(false, 'polygon')
          }
        })
        $click($id('tool_polygon'), () => {
          if (this.leftPanel.updateLeftPanel('tool_polygon')) {
            svgCanvas.setMode('polygon')
            showPanel(true, 'polygon')
            showPanel(false, 'star')
          }
        })
        const label0 = `${name}:contextTools.0.label`
        const title0 = `${name}:contextTools.0.title`
        const label1 = `${name}:contextTools.1.label`
        const title1 = `${name}:contextTools.1.title`
        const label2 = `${name}:contextTools.2.label`
        const title2 = `${name}:contextTools.2.title`
        const label3 = `${name}:contextTools.3.label`
        const title3 = `${name}:contextTools.3.title`
        // Add the context panel and its handler(s)
        const panelTemplate = document.createElement('template')
        panelTemplate.innerHTML = `
          <div id="star_panel">
            <se-spin-input id="starNumPoints" label="${label0}" min=1 step=1 value=5 title="${title0}">
            </se-spin-input>
            <se-spin-input id="RadiusMultiplier" label="${label1}" min=1 step=2.5 value=${defaultRadiusMultiplier} title="${title1}">
            </se-spin-input>
            <se-spin-input id="radialShift" min=0 step=1 value=0 label="${label2}" title="${title2}">
            </se-spin-input>
          </div>
          <div id="polygon_panel">
            <se-spin-input size="3" id="polySides" min=3 step=1 value=5 label="${label3}" title="${title3}">
            </se-spin-input>
          </div>
        `
        // add handlers for the panel
        $id('tools_top').appendChild(panelTemplate.content.cloneNode(true))
        // don't display the panels on start
        showPanel(false, 'star')
        showPanel(false, 'polygon')
        $id('starNumPoints').addEventListener('change', (event) => {
          const count = Math.round(event.target.value)
          event.target.value = count
          updateStar('point', count)
        })
        $id('RadiusMultiplier').addEventListener('change', (event) => {
          updateStar('starRadiusMultiplier', event.target.value)
        })
        $id('radialShift').addEventListener('change', (event) => {
          updateStar('radialshift', event.target.value)
        })
        $id('polySides').addEventListener('change', (event) => {
          // A fraction would leave a gap in the outline
          const sides = Math.round(event.target.value)
          event.target.value = sides
          // Typing 12 starts with 1. Such an outline has no area and would lose the size.
          if (sides < 3) return
          const batchCmd = new BatchCommand('Change polygon sides')
          let i = selElems.length
          while (i--) {
            const elem = selElems[i]
            if (elem?.hasAttribute('edge') && elem.points) {
              const oldSides = elem.getAttribute('sides')
              const oldPoints = elem.getAttribute('points')
              // The spin input can report the same value more than once
              if (oldSides === String(sides)) continue
              // The first vertex is repeated at the end to close the outline, so leave it out of the center
              const vertices = Array.from(elem.points)
              const [first, last] = [vertices[0], vertices.at(-1)]
              if (vertices.length > 1 && Math.hypot(first.x - last.x, first.y - last.y) < 0.01) vertices.pop()
              const cx = vertices.reduce((sum, { x }) => sum + x, 0) / vertices.length
              const cy = vertices.reduce((sum, { y }) => sum + y, 0) / vertices.length
              const edg = elem.getAttribute('edge')
              const inradius = (edg / 2) * cot(Math.PI / sides)
              const circumradius = inradius * sec(Math.PI / sides)
              let firstAxis = { x: circumradius, y: 0 }
              let secondAxis = { x: 0, y: circumradius }
              const previousCount = vertices.length
              if (previousCount > 2 && previousCount === Number(oldSides) && sides > 2) {
                // Recover both axes from the first two vertices, as resizing or
                // flipping changes the outline but not the saved edge length.
                const step = 2 * Math.PI / previousCount
                const [cos, sin] = [Math.cos(step), Math.sin(step)]
                const scale = Math.sin(Math.PI / previousCount) / Math.sin(Math.PI / sides)
                const second = vertices[1]
                firstAxis = { x: (first.x - cx) * scale, y: (first.y - cy) * scale }
                secondAxis = {
                  x: ((second.x - cx) * scale - firstAxis.x * cos) / sin,
                  y: ((second.y - cy) * scale - firstAxis.y * cos) / sin
                }
              }
              let points = ''
              for (let s = 0; sides >= s; s++) {
                const angle = (2.0 * Math.PI * s) / sides
                const x = firstAxis.x * Math.cos(angle) + secondAxis.x * Math.sin(angle) + cx
                const y = firstAxis.y * Math.cos(angle) + secondAxis.y * Math.sin(angle) + cy
                points += x + ',' + y + ' '
              }
              elem.setAttribute('sides', sides)
              elem.setAttribute('points', points)
              batchCmd.addSubCommand(new ChangeElementCommand(elem, { sides: oldSides, points: oldPoints }))
              svgCanvas.selectorManager.requestSelector(elem).resize()
            }
          }
          if (!batchCmd.isEmpty()) {
            addToHistory(batchCmd)
            svgCanvas.call('changed', selElems)
          }
        })
      },
      mouseDown (opts) {
        if (svgCanvas.getMode() === 'star') {
          const fill = svgCanvas.getColor('fill')
          const stroke = svgCanvas.getColor('stroke')
          const strokeWidth = svgCanvas.getStrokeWidth()
          started = true
          newFO = svgCanvas.addSVGElementsFromJson({
            element: 'polygon',
            attr: {
              cx: opts.start_x,
              cy: opts.start_y,
              id: svgCanvas.getNextId(),
              shape: 'star',
              point: $id('starNumPoints').value,
              r: 0,
              radialshift: $id('radialShift').value,
              r2: 0,
              orient: 'point',
              fill,
              stroke,
              'stroke-width': strokeWidth
            }
          })
          return {
            started: true
          }
        }
        if (svgCanvas.getMode() === 'polygon') {
          const fill = svgCanvas.getColor('fill')
          const stroke = svgCanvas.getColor('stroke')
          const strokeWidth = svgCanvas.getStrokeWidth()
          started = true
          newFO = svgCanvas.addSVGElementsFromJson({
            element: 'polygon',
            attr: {
              cx: opts.start_x,
              cy: opts.start_y,
              id: svgCanvas.getNextId(),
              shape: 'regularPoly',
              sides: $id('polySides').value,
              orient: 'x',
              edge: 0,
              fill,
              stroke,
              'stroke-width': strokeWidth
            }
          })

          return {
            started: true
          }
        }
        return undefined
      },
      mouseMove (opts) {
        if (!started) {
          return undefined
        }
        if (svgCanvas.getMode() === 'star') {
          const cx = Number(newFO.getAttribute('cx'))
          const cy = Number(newFO.getAttribute('cy'))
          const point = Number(newFO.getAttribute('point'))
          const orient = newFO.getAttribute('orient')
          const fill = newFO.getAttribute('fill')
          const stroke = newFO.getAttribute('stroke')
          const strokeWidth = Number(newFO.getAttribute('stroke-width'))
          const radialshift = Number(newFO.getAttribute('radialshift'))

          // The pointer is in screen pixels, the center in drawing units
          const zoom = svgCanvas.getZoom()
          let x = opts.mouse_x / zoom
          let y = opts.mouse_y / zoom

          const circumradius =
            Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy)) / 1.5
          const RadiusMultiplier = document.getElementById('RadiusMultiplier').value
          const inradius =
            circumradius / RadiusMultiplier
          newFO.setAttribute('r', circumradius)
          newFO.setAttribute('r2', inradius)
          newFO.setAttribute('starRadiusMultiplier', RadiusMultiplier)

          let polyPoints = ''
          for (let s = 0; point >= s; s++) {
            let angle = 2.0 * Math.PI * (s / point)
            if (orient === 'point') {
              angle -= Math.PI / 2
            } else if (orient === 'edge') {
              angle = angle + Math.PI / point - Math.PI / 2
            }

            x = circumradius * Math.cos(angle) + cx
            y = circumradius * Math.sin(angle) + cy

            polyPoints += x + ',' + y + ' '

            if (!isNaN(inradius)) {
              angle = 2.0 * Math.PI * (s / point) + Math.PI / point
              if (orient === 'point') {
                angle -= Math.PI / 2
              } else if (orient === 'edge') {
                angle = angle + Math.PI / point - Math.PI / 2
              }
              angle += radialshift

              x = inradius * Math.cos(angle) + cx
              y = inradius * Math.sin(angle) + cy

              polyPoints += x + ',' + y + ' '
            }
          }
          newFO.setAttribute('points', polyPoints)
          newFO.setAttribute('fill', fill)
          newFO.setAttribute('stroke', stroke)
          newFO.setAttribute('stroke-width', strokeWidth)
          /* const shape = */ newFO.getAttribute('shape')

          return {
            started: true
          }
        }
        if (svgCanvas.getMode() === 'polygon') {
          const cx = Number(newFO.getAttribute('cx'))
          const cy = Number(newFO.getAttribute('cy'))
          const sides = Number(newFO.getAttribute('sides'))
          // const orient = newFO.getAttribute('orient');
          const fill = newFO.getAttribute('fill')
          const stroke = newFO.getAttribute('stroke')
          const strokeWidth = Number(newFO.getAttribute('stroke-width'))

          // The pointer is in screen pixels, the center in drawing units
          const zoom = svgCanvas.getZoom()
          let x = opts.mouse_x / zoom
          let y = opts.mouse_y / zoom

          const edg =
            Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy)) / 1.5
          newFO.setAttribute('edge', edg)

          const inradius = (edg / 2) * cot(Math.PI / sides)
          const circumradius = inradius * sec(Math.PI / sides)
          let points = ''
          for (let s = 0; sides >= s; s++) {
            const angle = (2.0 * Math.PI * s) / sides
            x = circumradius * Math.cos(angle) + cx
            y = circumradius * Math.sin(angle) + cy

            points += x + ',' + y + ' '
          }

          // const poly = newFO.createElementNS(NS.SVG, 'polygon');
          newFO.setAttribute('points', points)
          newFO.setAttribute('fill', fill)
          newFO.setAttribute('stroke', stroke)
          newFO.setAttribute('stroke-width', strokeWidth)
          return {
            started: true
          }
        }
        return undefined
      },
      mouseUp () {
        if (svgCanvas.getMode() === 'star') {
          const r = newFO.getAttribute('r')
          return {
            keep: r !== '0',
            element: newFO
          }
        }
        if (svgCanvas.getMode() === 'polygon') {
          const edge = newFO.getAttribute('edge')
          const keep = edge !== '0'
          // svgCanvas.addToSelection([newFO], true);
          return {
            keep,
            element: newFO
          }
        }
        return undefined
      },
      elementChanged ({ elems }) {
        const star = svgCanvas.getSelectedElements()[0]
        if (star?.getAttribute('shape') === 'star' && elems.includes(star)) {
          svgCanvas.selectorManager.requestSelector(star).resize()
        }
      },
      selectedChanged (opts) {
        // Use this to update the current selected elements
        selElems = opts.elems
        let i = selElems.length
        // Hide panels if nothing is selected
        if (!i) {
          showPanel(false, 'star')
          showPanel(false, 'polygon')
          return
        }
        while (i--) {
          const elem = selElems[i]
          if (elem?.getAttribute('shape') === 'star') {
            if (opts.selectedElement && !opts.multiselected) {
              $id('starNumPoints').value = elem.getAttribute('point')
              $id('radialShift').value = elem.getAttribute('radialshift')
              $id('RadiusMultiplier').value = elem.getAttribute('starRadiusMultiplier') ?? defaultRadiusMultiplier
              showPanel(true, 'star')
            } else {
              showPanel(false, 'star')
            }
          } else if (elem?.getAttribute('shape') === 'regularPoly') {
            if (opts.selectedElement && !opts.multiselected) {
              $id('polySides').value = elem.getAttribute('sides')
              showPanel(true, 'polygon')
            } else {
              showPanel(false, 'polygon')
            }
          } else {
            showPanel(false, 'star')
            showPanel(false, 'polygon')
          }
        }
      }
    }
  }
}
