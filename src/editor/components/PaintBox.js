import { jGraduate } from './jgraduate/jQuery.jGraduate.js'
import { getDrawnShapes, getDrawnStyle, withoutWireframe } from '../drawnStyle.js'

/**
 * @param {Element} elem
 * @param {"fill"|"stroke"} type
 * @returns {Array} The drawn color and its opacity
 */
const getDrawnPaint = (elem, type) =>
  [getDrawnStyle(elem, type), Number.parseFloat(getDrawnStyle(elem, type + '-opacity'))]

/**
 * @param {string} color - A computed color, such as `rgba(255, 0, 0, 0.5)` or `color(display-p3 1 0 0)`
 * @returns {number[]} Red, green and blue from 0 to 255, and alpha from 0 to 1
 */
const toRgba = color => {
  const parts = color.match(/^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/)
  if (parts) return parts.slice(1).map(Number)
  // The picker only has sRGB colors, so let the browser find the nearest one
  const context = document.createElement('canvas').getContext('2d')
  context.fillStyle = color
  context.fillRect(0, 0, 1, 1)
  const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data
  return [r, g, b, Math.round(a / 2.55) / 100]
}

/**
 *
 */
class PaintBox {
  /**
     * @param {string|Element|external:jQuery} container
     * @param {"fill"} type
     */
  constructor (container, type) {
    // set up gradients to be used for the buttons
    const svgdocbox = new DOMParser().parseFromString(
      `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14">
          <rect
            fill="#000000" opacity="1" width="14" height="14"/>
          <defs><linearGradient id="gradbox_${PaintBox.ctr++}"/></defs>
        </svg>`,
      'text/xml'
    )

    let docElem = svgdocbox.documentElement
    docElem = document.importNode(docElem, true)
    container.appendChild(docElem)

    this.rect = docElem.firstElementChild
    this.defs = docElem.getElementsByTagName('defs')[0]
    this.grad = this.defs.firstElementChild
    // this.paint = new $.jGraduate.Paint({solidColor: color});
    this.type = type
  }

  /**
     * @param {module:jGraduate~Paint} paint
     * @returns {void}
     */
  setPaint (paint) {
    this.paint = paint

    const ptype = paint.type
    const opac = paint.alpha / 100

    let fillAttr = 'none'
    switch (ptype) {
      case 'solidColor':
        fillAttr = (paint[ptype] !== 'none') ? '#' + paint[ptype] : paint[ptype]
        break
      case 'linearGradient':
      case 'radialGradient': {
        this.grad.remove()
        this.grad = paint[ptype]
        this.defs.appendChild(this.grad)
        const id = this.grad.id = 'gradbox_' + this.type
        fillAttr = 'url(#' + id + ')'
        break
      }
    }

    this.rect.setAttribute('fill', fillAttr)
    this.rect.setAttribute('opacity', opac)
  }

  /**
   * @param {PlainObject} svgCanvas
  * @param {string} color
  * @param {Float} opac
  * @param {string} type
  * @returns {module:jGraduate~Paint}
  */
  static getPaint (svgCanvas, color, opac, type) {
    // update the editor's fill paint
    const opts = { alpha: opac }
    if (svgCanvas.getUrlFromAttr(color)?.startsWith('#')) {
      // Paint resolves linked stops in the original drawing before cloning.
      let refElem = svgCanvas.getRefElem(color, svgCanvas.getSvgContent())
      if (!refElem) {
        // Computed paint can include a fallback after the closing URL.
        const fallback = color.match(/\)\s+(none|[a-z-]+\(.+\))$/i)
        if (fallback) return PaintBox.getPaint(svgCanvas, fallback[1], opac, type)
        refElem = document.querySelector('#' + type + '_color defs *')
      }
      if (!refElem) {
        console.error(`the color ${color} is referenced by an url that can't be identified - using 'none'`)
        opts.solidColor = 'none'
      } else {
        opts[refElem.tagName] = refElem
      }
    } else if (color.startsWith('#')) {
      opts.solidColor = color.substr(1)
    } else if (/^(?!url)[a-z-]+\(/.test(color)) {
      const [r, g, b, a] = toRgba(color)
      // `transparent` has no color to show, like `none`
      if (a) {
        opts.solidColor = [r, g, b].map(n => n.toString(16).padStart(2, '0')).join('')
        opts.alpha = opac * a
      }
    }
    // Read the live stops selected by Paint's href traversal before their
    // clones move outside the drawing's style sheets into the shadow root.
    let stopStyles
    opts.onStops = (stops, inherited) => {
      stopStyles = Array.from(stops, stop => {
        const { stopColor, stopOpacity } = getComputedStyle(stop)
        return { stopColor, stopOpacity, inherited }
      })
    }
    const paint = new jGraduate.Paint(opts)
    if (stopStyles) paint.stopStyles = stopStyles
    return paint
  }

  /**
     * @param {PlainObject} svgcanvas
     * @param {PlainObject} selectedElement
     * @returns {any}
     */
  update (svgcanvas, selectedElement) {
    // The styles of a deleted element are empty
    if (!selectedElement?.isConnected) { return null }

    const { type } = this
    switch (selectedElement.tagName) {
      case 'use':
      case 'image':
      case 'foreignObject':
      // These elements don't have fill or stroke, so don't change
      // the current value
        return null
      case 'g':
      case 'a': {
        const shapes = getDrawnShapes(selectedElement)
          .filter(shape => !(type === 'fill' && shape.tagName === 'line'))
        let common
        const agree = withoutWireframe(selectedElement, () => shapes.every(shape => {
          const paint = getDrawnPaint(shape, type)
          common ??= paint
          return paint.join() === common.join()
        }))
        if (!common || !agree) {
        // No common color, don't update anything
          this._paintColor = null
          return null
        }
        ;[this._paintColor, this._paintOpacity] = common
        break
      } default:
        [this._paintColor, this._paintOpacity] = getDrawnPaint(selectedElement, type)
    }

    this._paintOpacity *= 100

    const paint = PaintBox.getPaint(svgcanvas, this._paintColor, this._paintOpacity, type)
    // update the rect inside #fill_color/#stroke_color
    this.setPaint(paint)
    return (paint)
  }
}
PaintBox.ctr = 0

export default PaintBox
