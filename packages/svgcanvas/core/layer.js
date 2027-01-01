/**
 * Provides tools for the layer concept.
 * @module layer
 * @license MIT
 *
 * @copyright 2011 Jeff Schiller, 2016 Flint O'Brien
 */

import { NS } from './namespaces.js'
import { walkTree } from './utilities.js'
import { parseOpacity } from './units.js'

/**
 * This class encapsulates the concept of a layer in the drawing. It can be constructed with
 * an existing group element or, with three parameters, will create a new layer group element.
 *
 * @example
 * const l1 = new Layer('name', group); // Use the existing group for this layer.
 * const l2 = new Layer('name', group, svgElem); // Create a new group and add it to the DOM after group.
 * const l3 = new Layer('name', null, svgElem); // Create a new group and add it to the DOM as the last layer.
 * @memberof module:layer
 */
class Layer {
  /**
  * @param {string} name - Layer name
  * @param {SVGGElement|null} group - An existing SVG group element or null.
  *     If group and no svgElem, use group for this layer.
  *     If group and svgElem, create a new group element and insert it in the DOM after group.
  *     If no group and svgElem, create a new group element and insert it in the DOM as the last layer.
  * @param {SVGGElement} [svgElem] - The SVG DOM element. If defined, use this to add
  *     a new layer to the document.
  * @param {object} [options] - Layer creation options.
  * @param {boolean} [options.preservePointerEvents=false] - Keep the artwork's pointer styles when duplicating a layer.
  */
  constructor (name, group, svgElem, { preservePointerEvents = false } = {}) {
    this.name_ = name
    this.group_ = svgElem ? null : group

    if (svgElem) {
      // Create a group element with title and add it to the DOM.
      const svgdoc = svgElem.ownerDocument
      this.group_ = svgdoc.createElementNS(NS.SVG, 'g')
      const layerTitle = svgdoc.createElementNS(NS.SVG, 'title')
      layerTitle.textContent = name
      this.group_.append(layerTitle)

      group ? group.insertAdjacentElement('afterend', this.group_) : svgElem.append(this.group_)
    }

    addLayerClass(this.group_)
    if (!preservePointerEvents) {
      walkTree(this.group_, function (e) {
        e.style.pointerEvents = 'inherit'
      })
    }

    this.group_.style.pointerEvents = svgElem ? 'all' : 'none'
  }

  /**
   * Get the layer's name.
   * @returns {string} The layer name
   */
  getName () {
    return this.name_
  }

  /**
   * Get the group element for this layer.
   * @returns {SVGGElement} The layer SVG group
   */
  getGroup () {
    return this.group_
  }

  /**
   * Active this layer so it takes pointer events.
   * @returns {void}
   */
  activate () {
    this.group_.style.pointerEvents = 'all'
  }

  /**
   * Deactive this layer so it does NOT take pointer events.
   * @returns {void}
   */
  deactivate () {
    this.group_.style.pointerEvents = 'none'
  }

  /**
   * Set this layer visible or hidden based on 'visible' parameter.
   * @param {boolean} visible - If true, make visible; otherwise, hide it.
   * @returns {void}
   */
  setVisible (visible = true) {
    const expected = visible ? 'inline' : 'none'
    const group = this.group_
    if (group.style.display && this.isVisible() === visible) return
    if (group.getAttribute('display') !== expected) group.setAttribute('display', expected)
    // A stylesheet can outrank the presentation attribute. Only override it
    // where necessary, keeping the rule for other layers intact.
    if (group.style.display) group.style.removeProperty('display')
    if (this.isVisible() === visible) return
    group.style.display = expected
    if (this.isVisible() !== visible) group.style.setProperty('display', expected, 'important')
  }

  /**
   * Is this layer visible?
   * @returns {boolean} True if visible.
   */
  isVisible () {
    const group = this.group_
    const display = group.isConnected ? getComputedStyle(group).display : group.style.display
    return (display || group.getAttribute('display')) !== 'none'
  }

  /**
   * Get layer opacity.
   * @returns {Float} Opacity value.
   */
  getOpacity () {
    const group = this.group_
    const computed = group.isConnected && getComputedStyle(group).opacity
    return parseOpacity(computed || group.style.opacity || group.getAttribute('opacity'))
  }

  /**
   * Sets the opacity of this layer. If opacity is not a value between 0.0 and 1.0,
   * nothing happens.
   * @param {Float} opacity - A float value in the range 0.0-1.0
   * @returns {void}
   */
  setOpacity (opacity) {
    if (typeof opacity === 'number' && opacity >= 0.0 && opacity <= 1.0) {
      const { style } = this.group_
      if (style.opacity) style.setProperty('opacity', String(opacity), style.getPropertyPriority('opacity'))
      else this.group_.setAttribute('opacity', opacity)
      // A style sheet can override the attribute or an ordinary inline declaration.
      if (this.group_.isConnected && Math.abs(this.getOpacity() - opacity) > 1e-6) {
        style.opacity = String(opacity)
        if (Math.abs(this.getOpacity() - opacity) > 1e-6) style.setProperty('opacity', String(opacity), 'important')
      }
    }
  }

  /**
   * Append children to this layer.
   * @param {SVGGElement} children - The children to append to this layer.
   * @returns {void}
   */
  appendChildren (children) {
    for (const child of children) {
      this.group_.append(child)
    }
  }

  /**
  * @returns {SVGTitleElement|null}
  */
  getTitleElement () {
    const len = this.group_.childNodes.length
    for (let i = 0; i < len; ++i) {
      const child = this.group_.childNodes.item(i)
      if (child?.tagName === 'title') {
        return child
      }
    }
    return null
  }

  /**
   * Set the name of this layer.
   * @param {string} name - The new name.
   * @param {module:history.HistoryRecordingService} hrService - History recording service
   * @returns {string|null} The new name if changed; otherwise, null.
   */
  setName (name, hrService) {
    // Reject empty names before changing the title or the layer lookup.
    if (!name || !name.trim()) return null
    const title = this.getTitleElement()
    if (title) {
      // A duplicate layer's display name may differ from its saved title.
      const previousName = title.textContent
      while (title.firstChild) { title.removeChild(title.firstChild) }
      title.textContent = name
      this.name_ = name
      if (hrService) {
        hrService.changeElement(title, { '#text': previousName })
      }
      return this.name_
    }
    const created = this.group_.ownerDocument.createElementNS(NS.SVG, 'title')
    created.textContent = name
    this.group_.prepend(created)
    this.name_ = name
    if (hrService) hrService.insertElement(created)
    return this.name_
  }

  /**
   * Remove this layer's group from the DOM. No more functions on group can be called after this.
   * @returns {SVGGElement} The layer SVG group that was just removed.
   */
  removeGroup () {
    const group = this.group_
    this.group_.remove()
    this.group_ = undefined
    return group
  }

  /**
   * Test whether an element is a layer or not.
   * @param {SVGGElement} elem - The SVGGElement to test.
   * @returns {boolean} True if the element is a layer
   */
  static isLayer (elem) {
    return elem && elem.tagName === 'g' && Layer.CLASS_REGEX.test(elem.getAttribute('class'))
  }
}
/**
 * @property {string} CLASS_NAME - class attribute assigned to all layer groups.
 */
Layer.CLASS_NAME = 'layer'

/**
 * @property {RegExp} CLASS_REGEX - Used to test presence of class Layer.CLASS_NAME
 */
Layer.CLASS_REGEX = new RegExp(`(\\s|^)${Layer.CLASS_NAME}(\\s|$)`)

/**
 * Add class `Layer.CLASS_NAME` to the element (usually `class='layer'`).
 *
 * @param {SVGGElement} elem - The SVG element to update
 * @returns {void}
 */
const addLayerClass = (elem) => {
  const classes = elem.getAttribute('class')
  if (!classes || !classes.length) {
    elem.setAttribute('class', Layer.CLASS_NAME)
  } else if (!Layer.CLASS_REGEX.test(classes)) {
    elem.setAttribute('class', `${classes} ${Layer.CLASS_NAME}`)
  }
}

export default Layer
