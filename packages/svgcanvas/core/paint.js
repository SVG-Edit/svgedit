import { NS } from './namespaces.js'
import { getHref } from './utilities.js'

/**
 *
 */
export default class Paint {
  static #normalizeAlpha (alpha) {
    const numeric = Number(alpha)
    if (!Number.isFinite(numeric)) return 100
    return Math.min(100, Math.max(0, numeric))
  }

  static #normalizeSolidColor (color) {
    if (color === null || color === undefined) return null
    const str = String(color).trim()
    if (!str) return null
    if (str === 'none') return 'none'
    return str.startsWith('#') ? str.slice(1) : str
  }

  static #getGradientReferenceId (gradient) {
    // Also accept the unnamespaced spelling created by setAttribute('xlink:href', ...).
    const hrefAttr = getHref(gradient) ?? gradient.getAttribute('xlink:href')
    if (!hrefAttr) return null
    const href = String(hrefAttr).trim()
    if (!href) return null
    if (href.startsWith('#')) return href.slice(1)
    const urlMatch = href.match(/url\(\s*['"]?#([^'")\s]+)['"]?\s*\)/)
    if (urlMatch?.[1]) return urlMatch[1]
    const hashIndex = href.lastIndexOf('#')
    if (hashIndex >= 0 && hashIndex < href.length - 1) {
      return href.slice(hashIndex + 1)
    }
    return null
  }

  static #resolveGradient (gradient, onStops) {
    if (!gradient?.cloneNode) return null
    // Linked gradients in separate drawings can share the same IDs. A missing
    // stop template in one drawing must not resolve against another drawing.
    const root = gradient.closest?.('svg#svgroot > svg#svgcontent') || gradient.ownerDocument || document
    const visited = new Set()
    const clone = gradient.cloneNode(true)

    let source = gradient
    let refId = Paint.#getGradientReferenceId(gradient)

    while (refId && !visited.has(refId)) {
      visited.add(refId)

      const referenced = root.getElementById(refId)
      if (!referenced?.getAttribute) break

      const cloneTag = String(clone.tagName || '').toLowerCase()
      const referencedTag = String(referenced.tagName || '').toLowerCase()
      if (!['lineargradient', 'radialgradient'].includes(referencedTag)) break

      // Copy missing attributes from referenced gradient (matches SVG href inheritance).
      for (const attr of referenced.attributes || []) {
        const name = attr.name
        // A gradient doesn't take `color-interpolation` from the one it links to.
        if (['id', 'href', 'xlink:href', 'color-interpolation'].includes(name) ||
          (attr.namespaceURI === NS.XLINK && attr.localName === 'href')) continue
        // Linear and radial gradients can share stops and common attributes, not geometry.
        if (referencedTag !== cloneTag &&
          !['gradientUnits', 'gradientTransform', 'spreadMethod'].includes(name)) continue
        const current = clone.getAttribute(name)
        if (current === null || current === '') {
          clone.setAttribute(name, attr.value)
        }
      }

      // If the referencing gradient has no stops, inherit stops from the referenced gradient.
      if (clone.querySelectorAll('stop').length === 0) {
        source = referenced
        for (const stop of referenced.querySelectorAll?.('stop') || []) {
          clone.append(stop.cloneNode(true))
        }
      }

      // Prepare to continue resolving deeper links if present.
      refId = Paint.#getGradientReferenceId(referenced)
    }

    // The clone is now self-contained; remove any href.
    clone.removeAttribute('href')
    clone.removeAttributeNS(NS.XLINK, 'href')
    clone.removeAttribute('xlink:href')

    onStops?.(source.querySelectorAll('stop'), source !== gradient)
    return clone
  }

  /**
   * @param {module:jGraduate.jGraduatePaintOptions} [opt]
   */
  constructor (opt) {
    const options = opt || {}
    this.alpha = Paint.#normalizeAlpha(options.alpha)
    // copy paint object
    if (options.copy) {
      /**
       * @name module:jGraduate~Paint#type
       * @type {"none"|"solidColor"|"linearGradient"|"radialGradient"}
       */
      this.type = options.copy.type
      /**
       * Represents opacity (0-100).
       * @name module:jGraduate~Paint#alpha
       * @type {Float}
       */
      this.alpha = Paint.#normalizeAlpha(options.copy.alpha)
      /**
       * Represents #RRGGBB hex of color.
       * @name module:jGraduate~Paint#solidColor
       * @type {string}
       */
      this.solidColor = null
      /**
       * @name module:jGraduate~Paint#linearGradient
       * @type {SVGLinearGradientElement}
       */
      this.linearGradient = null
      /**
       * @name module:jGraduate~Paint#radialGradient
       * @type {SVGRadialGradientElement}
       */
      this.radialGradient = null

      switch (this.type) {
        case 'none':
          break
        case 'solidColor':
          this.solidColor = Paint.#normalizeSolidColor(options.copy.solidColor)
          break
        case 'linearGradient':
          this.linearGradient = options.copy.linearGradient?.cloneNode
            ? options.copy.linearGradient.cloneNode(true)
            : null
          break
        case 'radialGradient':
          this.radialGradient = options.copy.radialGradient?.cloneNode
            ? options.copy.radialGradient.cloneNode(true)
            : null
          break
      }
      // create linear gradient paint
    } else if (options.linearGradient) {
      this.type = 'linearGradient'
      this.solidColor = null
      this.radialGradient = null
      this.linearGradient = Paint.#resolveGradient(options.linearGradient, options.onStops)
      // create linear gradient paint
    } else if (options.radialGradient) {
      this.type = 'radialGradient'
      this.solidColor = null
      this.linearGradient = null
      this.radialGradient = Paint.#resolveGradient(options.radialGradient, options.onStops)
      // create solid color paint
    } else if (options.solidColor) {
      this.type = 'solidColor'
      this.solidColor = Paint.#normalizeSolidColor(options.solidColor)
      // create empty paint
    } else {
      this.type = 'none'
      this.solidColor = null
      this.linearGradient = null
      this.radialGradient = null
    }
  }
}
