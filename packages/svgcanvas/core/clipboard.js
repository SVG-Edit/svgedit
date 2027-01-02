import { cssEscape, decodeEscape } from './css-escapes.js'
import { getLocalHrefId } from './utilities.js'

const CLIPBOARD_DATA_VERSION = 2
const documentIds = new WeakMap()
let documentSequence = 0

const hrefAttributeNames = new Set(['href', 'xlink:href'])
const ariaIdLists = new Set(['aria-labelledby', 'aria-describedby'])

// ARIA ID lists use ASCII whitespace. A non-breaking space is part of the ID.
export const labelIdPattern = /[^\t\n\f\r ]+/g
export const idListPattern = name => ariaIdLists.has(name) ? labelIdPattern : /\S+/g

export const addLabelReferences = (references, name, value) => {
  if (!ariaIdLists.has(name) || typeof value !== 'string') return
  for (const id of value.match(labelIdPattern) || []) addReference(references, id, 'visual')
}

export const urlAttributes = new Set([
  'style', 'fill', 'stroke', 'filter', 'mask', 'clip-path', 'cursor', 'color-profile',
  'marker', 'marker-start', 'marker-mid', 'marker-end', 'offset-path', 'shape-inside', 'shape-subtract'
])
// Consume comments and strings as whole tokens so their contents stay literal.
const cssLiteral = /\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'/
// Parentheses belong to the ID inside quotes, but delimit an unquoted URL.
// In a bare URL a space may also terminate a hex escape, as in url(#a\3a b).
const fragments = [
  /"#((?:\\[^\r\n\f]|[^"\\\r\n\f])+)"/,
  /'#((?:\\[^\r\n\f]|[^'\\\r\n\f])+)'/,
  /#((?:\\(?:[\da-f]{1,6}(?:\r\n|[ \t\r\n\f])|[^\r\n\f])|[^\\'"() \t\r\n\f])+)/
]
const localUrl = new RegExp(/(?<![\w-])url\([ \t\r\n\f]*/.source +
  '(?:' + fragments.map(pattern => pattern.source).join('|') + ')' + /[ \t\r\n\f]*\)/.source)
const localUrlReference = new RegExp([cssLiteral.source, localUrl.source].join('|'), 'gi')

// Compare the decoded fragment with DOM IDs, but keep the original spelling
// when there is no replacement. A hex escape consumes one optional space.
const decodeUrlId = id => id.replace(/\\(?:([\da-f]{1,6})(?:\r\n|[ \t\r\n\f])?|([^\r\n\f]))/gi, (_, hex, char) => {
  if (!hex) return char
  const code = parseInt(hex, 16)
  return code === 0 || code > 0x10FFFF || (code >= 0xD800 && code <= 0xDFFF)
    ? '\uFFFD'
    : String.fromCodePoint(code)
})

/**
 * Creates an identifier that is stable for the lifetime of one SVG document.
 * @returns {string}
 */
const createDocumentId = () => {
  const uuid = globalThis.crypto?.randomUUID?.()
  if (uuid) return uuid

  documentSequence++
  return `svg-document-${Date.now().toString(36)}-${documentSequence}-${Math.random().toString(36).slice(2)}`
}

/**
 * Returns the clipboard identity of an SVG document.
 * @param {Element} svgContent
 * @returns {string}
 */
export const getClipboardDocumentId = (svgContent) => {
  let id = documentIds.get(svgContent)
  if (!id) {
    id = createDocumentId()
    documentIds.set(svgContent, id)
  }
  return id
}

/**
 * Starts a new clipboard identity for an SVG root that is reused after clear.
 * @param {Element} svgContent
 * @returns {string}
 */
export const resetClipboardDocumentId = (svgContent) => {
  const id = createDocumentId()
  documentIds.set(svgContent, id)
  return id
}

/**
 * Normalizes both the legacy array clipboard and the versioned clipboard.
 * @param {unknown} data
 * @returns {{version: number, sourceDocumentId: string|null, elements: module:svgcanvas.SVGAsJSON[], dependencies: module:svgcanvas.SVGAsJSON[], useTargetIds: string[]}|null}
 */
export const normalizeClipboardData = (data) => {
  if (Array.isArray(data)) {
    return {
      version: 1,
      sourceDocumentId: null,
      elements: data,
      dependencies: [],
      useTargetIds: []
    }
  }

  if (
    !data ||
    typeof data !== 'object' ||
    data.version !== CLIPBOARD_DATA_VERSION ||
    !Array.isArray(data.elements)
  ) {
    return null
  }

  return {
    version: CLIPBOARD_DATA_VERSION,
    sourceDocumentId: typeof data.sourceDocumentId === 'string'
      ? data.sourceDocumentId
      : null,
    elements: data.elements,
    dependencies: Array.isArray(data.dependencies) ? data.dependencies : [],
    useTargetIds: Array.isArray(data.useTargetIds)
      ? data.useTargetIds.filter((id) => typeof id === 'string' && id)
      : []
  }
}

/**
 * Reports whether parsed clipboard data contains pasteable elements.
 * @param {unknown} data
 * @returns {boolean}
 */
export const hasClipboardElements = (data) => {
  const clipboard = normalizeClipboardData(data)
  return Boolean(clipboard?.elements.length)
}

/**
 * Adds all local url(#id) references found in a string.
 * @param {unknown} value
 * @param {Map<string, 'use'|'visual'>} references
 * @param {'use'|'visual'} kind
 * @returns {void}
 */
export const addUrlReferences = (value, references, kind = 'visual') => {
  if (typeof value !== 'string' || !value) return

  localUrlReference.lastIndex = 0
  let match
  while ((match = localUrlReference.exec(value))) {
    const id = match[1] ?? match[2] ?? match[3]
    if (!id) continue
    const fragment = decodeUrlId(id)
    addReference(references, fragment, kind)
    if (!fragment.includes('%')) continue

    // Browsers differ on UTF-8 escapes. Track both possible targets without
    // rewriting the URL or decoding a percent escape twice.
    let decoded = getLocalHrefId('#' + fragment)
    if (decoded === null) {
      try {
        decoded = decodeURIComponent(fragment)
      } catch {
        // Malformed escapes can still refer to the literal ID above.
        continue
      }
    }
    addReference(references, decoded, kind)
  }
}

/**
 * Adds or promotes a reference. A direct use target has stronger semantics.
 * @param {Map<string, 'use'|'visual'>} references
 * @param {string} id
 * @param {'use'|'visual'} kind
 * @returns {void}
 */
const addReference = (references, id, kind) => {
  if (!id) return
  if (kind === 'use' || !references.has(id)) references.set(id, kind)
}

/**
 * Collects local ID references from one DOM subtree.
 * @param {Element} root
 * @param {boolean} [renderingOnly] Exclude navigation links and accessible name references
 * @returns {Map<string, 'use'|'visual'>}
 */
export const getElementReferences = (root, renderingOnly = false) => {
  const references = new Map()
  const elements = [root, ...root.querySelectorAll('*')]

  elements.forEach((element) => {
    Array.from(element.attributes || []).forEach((attr) => {
      if (renderingOnly) {
        if (element.localName === 'a' && hrefAttributeNames.has(attr.name)) return
        if (attr.name === 'aria-labelledby' || attr.name === 'aria-describedby') return
      }
      const value = attr.value
      // Navigation does not require a hidden copy of its destination in defs.
      if (element.localName !== 'a' && hrefAttributeNames.has(attr.name) && value?.startsWith('#')) {
        addReference(
          references,
          value.slice(1),
          element.localName === 'use' ? 'use' : 'visual'
        )
      }
      addLabelReferences(references, attr.name, value)
      if (urlAttributes.has(attr.name)) addUrlReferences(value, references)
    })

    if (element.localName === 'style') {
      addUrlReferences(element.textContent, references)
    }
  })

  return references
}

/**
 * Walks JSON element nodes.
 * @param {module:svgcanvas.SVGAsJSON|string|null} node
 * @param {(node: module:svgcanvas.SVGAsJSON) => void} visit
 * @returns {void}
 */
export const walkJsonElements = (node, visit) => {
  if (!node || typeof node !== 'object') return
  visit(node)
  node.children?.forEach((child) => walkJsonElements(child, visit))
}

/**
 * Collects local ID references from one serialized SVG subtree.
 * @param {module:svgcanvas.SVGAsJSON} root
 * @returns {Map<string, 'use'|'visual'>}
 */
export const getJsonReferences = (root) => {
  const references = new Map()

  walkJsonElements(root, (node) => {
    Object.entries(node.attr || {}).forEach(([attrName, attrValue]) => {
      if (
        node.element !== 'a' && hrefAttributeNames.has(attrName) &&
        typeof attrValue === 'string' &&
        attrValue.startsWith('#')
      ) {
        addReference(
          references,
          attrValue.slice(1),
          node.element === 'use' ? 'use' : 'visual'
        )
      }
      addLabelReferences(references, attrName, attrValue)
      if (urlAttributes.has(attrName)) addUrlReferences(attrValue, references)
    })

    if (node.element === 'style') {
      const css = node.children?.filter(child => typeof child === 'string').join('')
      addUrlReferences(css, references)
    }
  })

  return references
}

/**
 * Returns all serialized element nodes indexed by ID.
 * @param {module:svgcanvas.SVGAsJSON[]} roots
 * @returns {Map<string, module:svgcanvas.SVGAsJSON>}
 */
export const getJsonNodesById = (roots) => {
  const nodes = new Map()
  roots.forEach((root) => {
    walkJsonElements(root, (node) => {
      const id = node.attr?.id
      if (typeof id === 'string' && id && !nodes.has(id)) nodes.set(id, node)
    })
  })
  return nodes
}

/**
 * Replaces local references in one attribute or CSS value.
 * @param {string} value
 * @param {{get: (id: string) => string|undefined}} idMap
 * @returns {string}
 */
export const remapUrlReferences = (value, idMap) => {
  localUrlReference.lastIndex = 0
  return value.replace(localUrlReference, (match, doubleQuoted, singleQuoted, bare) => {
    const id = doubleQuoted ?? singleQuoted ?? bare
    if (!id) return match
    const replacement = idMap.get(decodeUrlId(id))
    return replacement ? match.replace(`#${id}`, () => `#${replacement}`) : match
  })
}

export const escapeCssChar = c => '\\' + c.codePointAt(0).toString(16) + ' '
export const escapeCssId = id => id.replace(/^[\d-]|[^\w-]/gu, escapeCssChar)

// Append the zero-specificity condition to the subject of each selector,
// before any pseudo-element. A prefix would exclude selectors with an
// ancestor outside the copied subtree or change a selector for its root.
const scopeSelectorList = (prelude, scope) => {
  const tokens = new RegExp([cssLiteral.source, cssEscape.source,
    /::|:(?:before|after|first-line|first-letter)\b|[(),[\]]|\s+|[\s\S]/.source].join('|'), 'gi')
  let result = ''
  let start = 0
  let depth = 0
  let pseudo
  let subjectEnd = 0
  const append = end => {
    const at = pseudo ?? subjectEnd
    result += prelude.slice(start, at) + (subjectEnd > start ? scope : '') + prelude.slice(at, end)
    pseudo = undefined
  }
  for (const { 0: token, index } of prelude.matchAll(tokens)) {
    if (token === '(' || token === '[') depth++
    else if (token === ')' || token === ']') depth--
    else if (!depth && token === ',') {
      append(index)
      result += ','
      subjectEnd = start = index + 1
      continue
    } else if (!depth && token.startsWith(':') && token.length > 1) pseudo ??= index
    if (!token.startsWith('/*') && !/^\s+$/.test(token)) subjectEnd = index + token.length
  }
  append(prelude.length)
  return result
}

// Remapping a declaration in a cloned stylesheet must not make selectors
// such as ".tile" point the original artwork at the copied gradient.
// Scope only rules with remapped URLs; the other rules retain their normal
// document-wide cascade. IDs in the scope survive save/reopen and re-cloning.
export const remapCopiedStyleUrls = (css, idMap, roots) => {
  const scope = ':where(' + roots.flatMap(id => ['#' + escapeCssId(id), '#' + escapeCssId(id) + ' *']).join(', ') + ')'
  const tokens = new RegExp([cssLiteral.source, cssEscape.source, /[{};()[\]]/.source].join('|'), 'g')
  const stack = []
  let start = 0
  let depth = 0
  let result = ''
  let written = 0
  for (const { 0: token, index } of css.matchAll(tokens)) {
    if (token === '(' || token === '[') depth++
    else if (token === ')' || token === ']') depth--
    if (depth) continue
    if (token === '{') {
      const parent = stack.at(-1)
      if (parent) parent.nested = true
      const prelude = css.slice(start, index)
      const rule = prelude.replace(/\/\*[\s\S]*?\*\//g, '').trimStart()
      const inRuleList = !parent || parent.grouping
      const grouping = inRuleList && /^@(?:media|supports|container|layer|scope|starting-style|document)\b/i.test(rule)
      stack.push({ start, open: index, grouping, style: inRuleList && !rule.startsWith('@') })
      start = index + 1
    } else if (token === '}') {
      const rule = stack.pop()
      // Global at-rules such as keyframes cannot be scoped by selectors.
      // Leave their references alone, as well as nested style rules.
      if (rule?.style && !rule.nested) {
        const body = css.slice(rule.open + 1, index)
        const updated = remapUrlReferences(body, idMap)
        if (updated !== body) {
          result += css.slice(written, rule.start) +
            scopeSelectorList(css.slice(rule.start, rule.open), scope) + '{' + updated
          written = index
        }
      }
      start = index + 1
    } else if (token === ';') start = index + 1
  }
  return result + css.slice(written)
}

// Only rewrite hashes in rule selectors. The same token in a declaration
// can be a color, and braces inside strings or comments are literal text.
const identifier = '((?:[\\w-]|[^\\0-\\x7f]|' + cssEscape.source + ')+)'
// Match only exact ID and local href selectors. Other quoted values
// (such as data-name="#fff") and substring matches must stay literal.
const quotedValue = /(?<quote>["'])((?:\\[\s\S]|[^"'\\])*)\k<quote>/
const exactAttribute = String.raw`(\[\s*(id|href|xlink\|href)\s*=\s*)(?:${quotedValue.source}|${identifier})\s*\]`
const selectorTokens = new RegExp([cssLiteral.source, cssEscape.source, '[{};]', '#' + identifier, exactAttribute].join('|'), 'gi')

const isSelector = prelude => {
  const rule = prelude.replace(/\/\*[\s\S]*?\*\//g, '').trimStart()
  return !rule.startsWith('@') || /^@scope\b/i.test(rule)
}

export const remapStyleSelectors = (css, idMap, hrefMap = idMap, xlinkMap, suffix = '') => {
  let result = ''
  let start = 0
  let pending = []
  for (const match of css.matchAll(selectorTokens)) {
    const [token, id, prefix, name, quote = '', quoted, bare] = match
    const index = match.index
    if (id || prefix) {
      const href = name === 'href' || name === 'xlink|href'
      if (prefix && name !== 'id' && !href) continue
      const value = quoted ?? bare
      if (href && !value.startsWith('#')) continue
      const raw = id || (href ? value.slice(1) : value)
      const original = raw.replace(cssEscape, decodeEscape)
      const ids = name === 'xlink|href' ? xlinkMap : href ? hrefMap : idMap
      const mapped = ids?.get(original)
      if (!mapped) continue
      const offset = id ? 1 : prefix.length + quote.length + Number(href)
      if (mapped instanceof Set && mapped.size > 1) {
        // Preserve the specificity of one attribute selector, even when
        // matching its copies now requires several fragment spellings.
        const selectors = [...mapped].map(value => value === original
          ? token
          : token.slice(0, offset) + value + token.slice(offset + raw.length))
        pending.push({ index, length: token.length, replacement: ':is(' + selectors.join(', ') + ')' })
      } else {
        const replacement = mapped instanceof Set ? mapped.values().next().value : mapped
        if (replacement !== original || suffix) {
          pending.push({
            index: index + offset,
            length: token.length - offset,
            replacement: replacement + token.slice(offset + raw.length) + suffix
          })
        }
      }
    } else if (token === '{' || token === '}' || token === ';') {
      if (token === '{' && pending.length && isSelector(css.slice(start, index))) {
        for (const edit of pending) {
          result += css.slice(start, edit.index) + edit.replacement
          start = edit.index + edit.length
        }
      }
      result += css.slice(start, index + 1)
      start = index + 1
      pending = []
    }
  }
  return result + css.slice(start)
}

// The roots of all canvases on a page have the ID svgcontent. This attribute
// tells them apart, and exists only while a drawing is open.
export const rootScopeAttribute = 'data-se-root-scope'
const scopedRootId = new RegExp(String.raw`svgcontent(["']?\s*\]?):where\(\[${rootScopeAttribute}="[^"]*"\]\)`, 'g')

/**
 * Makes selectors with the document's root ID match the root of one canvas.
 * @param {string} css
 * @param {string} rootId - The document's own ID for its root
 * @param {SVGSVGElement} svgContent
 * @returns {string}
 */
export const scopeRootSelectors = (css, rootId, svgContent) => {
  // :where() adds no specificity, so the same rules win as in the document.
  const scope = `:where([${rootScopeAttribute}="${getClipboardDocumentId(svgContent)}"])`
  return remapStyleSelectors(css, new Map([[rootId, 'svgcontent']]), null, null, scope)
}

/**
 * Reverts scopeRootSelectors.
 * @param {string} css
 * @param {string} rootId
 * @returns {string}
 */
export const restoreRootSelectors = (css, rootId) =>
  css.replace(scopedRootId, (_, end) => escapeCssId(rootId) + end)

/**
 * Rewrites the style sheets in serialized SVG subtrees.
 * @param {module:svgcanvas.SVGAsJSON[]} roots
 * @param {(css: string) => string} rewrite
 * @returns {void}
 */
export const rewriteJsonStyles = (roots, rewrite) => {
  roots.forEach(root => walkJsonElements(root, node => {
    if (node.element !== 'style' || !node.children?.every(child => typeof child === 'string')) return
    const css = node.children.join('')
    const updated = rewrite(css)
    if (updated !== css) node.children = [updated]
  }))
}

/**
 * Remaps element IDs in serialized SVG subtrees.
 * @param {module:svgcanvas.SVGAsJSON[]} roots
 * @param {Map<string, string>} idMap
 * @returns {void}
 */
export const remapJsonElementIds = (roots, idMap) => {
  roots.forEach((root) => {
    walkJsonElements(root, (node) => {
      const id = node.attr?.id
      if (typeof id === 'string' && idMap.has(id)) {
        node.attr.id = idMap.get(id)
      }
    })
  })
}

/**
 * Remaps href and url(#id) references in serialized SVG subtrees.
 * @param {module:svgcanvas.SVGAsJSON[]} roots
 * @param {Map<string, string>} idMap
 * @param {SVGSVGElement} [source] - Original drawing for same-document paste
 * @returns {void}
 */
export const remapJsonReferences = (roots, idMap, source) => {
  // URL fragments decode percent escapes once. ARIA lists and ID selectors
  // use literal IDs, even when they contain the same percent signs.
  const urlIds = {
    get (id) {
      const target = getLocalHrefId('#' + id) ?? id
      const replacement = idMap.get(target)
      // A shared ID can itself contain an escape. Keep its URL spelling.
      return replacement === target ? undefined : replacement
    }
  }
  const hrefs = new Map(idMap)
  const sheets = []
  roots.forEach((root) => {
    walkJsonElements(root, (node) => {
      Object.entries(node.attr || {}).forEach(([attrName, attrValue]) => {
        if (typeof attrValue !== 'string' || !attrValue) return

        if (hrefAttributeNames.has(attrName) && attrValue.startsWith('#')) {
          const fragment = attrValue.slice(1)
          let replacement = idMap.get(fragment)
          // Prefer a literal destination. Navigation links can also refer to
          // a copied shape by a percent-encoded ASCII or UTF-8 fragment.
          if (!replacement && node.element === 'a' && fragment.includes('%') && !source?.getElementById(fragment)) {
            try {
              replacement = idMap.get(decodeURIComponent(fragment))
            } catch {
              // An invalid escape is not a reason to abort the entire paste.
            }
          }
          if (replacement) {
            hrefs.set(fragment, replacement)
            node.attr[attrName] = `#${replacement}`
          }
        }

        // The connector extension handles top-level lines in IDsUpdated.
        // Nested lines need the same mapping as other lists of local IDs.
        if (ariaIdLists.has(attrName) || (node !== root && attrName === 'se:connector')) {
          node.attr[attrName] = attrValue.replace(idListPattern(attrName), id => idMap.get(id) ?? id)
        }
        // A label of a form field in a foreignObject
        if (attrName === 'for' && node.element === 'label') node.attr[attrName] = idMap.get(attrValue) ?? attrValue
        if (urlAttributes.has(attrName)) node.attr[attrName] = remapUrlReferences(attrValue, urlIds)
      })

      if (node.element === 'style' && Array.isArray(node.children)) {
        // Text and CDATA can split a single selector across multiple nodes.
        if (!node.children.every(child => typeof child === 'string')) return
        sheets.push(node)
      }
    })
  })
  // A style block may precede a link with a percent-encoded destination.
  // Only href selectors should follow that spelling, not other ID selectors.
  for (const node of sheets) {
    const css = node.children.join('')
    const updated = remapStyleSelectors(remapUrlReferences(css, urlIds), idMap, hrefs)
    if (updated !== css) node.children = [updated]
  }
}

/**
 * Produces a stable representation for structural comparison.
 * @param {module:svgcanvas.SVGAsJSON|string|null} node
 * @returns {unknown}
 */
const canonicalizeJson = (node) => {
  if (!node || typeof node !== 'object') return node

  const attr = {}
  Object.keys(node.attr || {}).sort().forEach((name) => {
    attr[name] = node.attr[name]
  })

  return {
    element: node.element,
    namespace: node.namespace,
    attr,
    children: (node.children || []).map(canonicalizeJson)
  }
}

/**
 * Compares serialized SVG elements without depending on attribute order.
 * @param {module:svgcanvas.SVGAsJSON} first
 * @param {module:svgcanvas.SVGAsJSON} second
 * @returns {boolean}
 */
export const areJsonElementsEquivalent = (first, second) => {
  return JSON.stringify(canonicalizeJson(first)) === JSON.stringify(canonicalizeJson(second))
}

/**
 * Creates the versioned clipboard payload and its recursive defs closure.
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @param {Element[]} selectedElements
 * @returns {{version: number, sourceDocumentId: string, elements: module:svgcanvas.SVGAsJSON[], dependencies: module:svgcanvas.SVGAsJSON[], useTargetIds: string[]}}
 */
export const createClipboardPayload = (svgCanvas, selectedElements) => {
  const svgContent = svgCanvas.getSvgContent()
  const elements = selectedElements
    .map((element) => svgCanvas.getJsonFromSvgElements(element))
    .filter(Boolean)
  // A partial hyperlink can be a detached copy. Its IDs still belong to
  // the clipboard payload even though it no longer contains the live nodes.
  const copiedById = getJsonNodesById(elements)
  const sourceElementsById = new Map()
  const dependencyRoots = []
  const scannedRoots = new Set()
  const pendingReferences = []
  const useTargetIds = new Set()

  if (svgContent.id) sourceElementsById.set(svgContent.id, svgContent)
  svgContent.querySelectorAll('[id]').forEach((element) => {
    if (!sourceElementsById.has(element.id)) sourceElementsById.set(element.id, element)
  })

  const isInsideSelection = (element) => selectedElements.some((selected) => (
    selected === element || selected.contains(element)
  ))

  const enqueueReferences = (root) => {
    getElementReferences(root).forEach((kind, id) => {
      pendingReferences.push({ id, kind })
    })
  }

  selectedElements.forEach(enqueueReferences)

  while (pendingReferences.length) {
    const { id, kind } = pendingReferences.shift()
    const target = sourceElementsById.get(id)
    if (!target || copiedById.has(id) || isInsideSelection(target)) continue
    // A label can refer to a containing group. Never copy the selection
    // twice or bring the entire source document along as a dependency.
    if (selectedElements.some(element => target.contains(element))) continue

    if (kind === 'use') useTargetIds.add(id)

    const containingRoot = dependencyRoots.find((root) => (
      root === target || root.contains(target)
    ))
    if (containingRoot) continue

    for (let index = dependencyRoots.length - 1; index >= 0; index--) {
      if (target.contains(dependencyRoots[index])) dependencyRoots.splice(index, 1)
    }
    dependencyRoots.push(target)

    if (!scannedRoots.has(target)) {
      scannedRoots.add(target)
      enqueueReferences(target)
    }
  }

  const dependencies = dependencyRoots
    .map((element) => svgCanvas.getJsonFromSvgElements(element))
    .filter(Boolean)
  const dependencyIds = getJsonNodesById(dependencies)
  const rootId = svgCanvas.getCurrentDrawing().getOutputRootId()
  rewriteJsonStyles([...elements, ...dependencies], css => restoreRootSelectors(css, rootId))

  return {
    version: CLIPBOARD_DATA_VERSION,
    sourceDocumentId: getClipboardDocumentId(svgContent),
    elements,
    dependencies,
    useTargetIds: [...useTargetIds].filter((id) => dependencyIds.has(id))
  }
}
