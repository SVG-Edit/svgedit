import { getStrokedBBoxDefaultVisible } from './utilities.js'
import * as hstry from './history.js'
import {
  areJsonElementsEquivalent,
  getClipboardDocumentId,
  getJsonNodesById,
  getJsonReferences,
  normalizeClipboardData,
  remapJsonElementIds,
  remapJsonReferences,
  rewriteJsonStyles,
  scopeRootSelectors,
  walkJsonElements
} from './clipboard.js'

const {
  InsertElementCommand,
  RemoveElementCommand,
  BatchCommand
} = hstry

const conflictPolicies = new Set([
  'use-existing',
  'replace-existing',
  'keep-both',
  'cancel'
])

/**
 * Returns every target-document element indexed by ID.
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @returns {Map<string, Element>}
 */
const getTargetElementsById = (svgCanvas) => {
  const svgContent = svgCanvas.getSvgContent()
  const elements = new Map()

  if (svgContent.id) elements.set(svgContent.id, svgContent)
  svgContent.querySelectorAll('[id]').forEach((element) => {
    if (!elements.has(element.id)) elements.set(element.id, element)
  })

  return elements
}

/**
 * Creates unique IDs while also reserving not-yet-inserted clipboard IDs.
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @param {Set<string>} reservedIds
 * @returns {() => string}
 */
const createIdGenerator = (svgCanvas, reservedIds) => {
  return () => {
    let id
    do {
      id = svgCanvas.getNextId()
    } while (reservedIds.has(id))
    reservedIds.add(id)
    return id
  }
}

/**
 * Records fresh IDs for every serialized element ID.
 * @param {module:svgcanvas.SVGAsJSON[]} elements
 * @param {() => string} getNextId
 * @returns {Map<string, string>}
 */
const createFreshIdMap = (elements, getNextId) => {
  const idMap = new Map()
  elements.forEach((element) => {
    walkJsonElements(element, (node) => {
      const id = node.attr?.id
      if (typeof id === 'string' && id && !idMap.has(id)) {
        idMap.set(id, getNextId())
      }
    })
  })
  return idMap
}

/**
 * Converts an ID map to the legacy extension event shape.
 * @param {Map<string, string>} idMap
 * @returns {module:svgcanvas.ChangedIDs}
 */
const toChangedIds = (idMap) => Object.fromEntries(idMap)

/**
 * Gives extensions a chance to update IDs or discard pasted top-level nodes.
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @param {module:svgcanvas.SVGAsJSON[]} elements
 * @param {module:svgcanvas.ChangedIDs} changedIDs
 * @returns {module:svgcanvas.SVGAsJSON[]}
 */
const runIdUpdatedExtensions = (svgCanvas, elements, changedIDs) => {
  let filtered = elements

  svgCanvas.runExtensions(
    'IDsUpdated',
    /** @type {module:svgcanvas.SvgCanvas#event:ext_IDsUpdated} */
    { elems: filtered, changes: changedIDs },
    true
  ).forEach((extChanges) => {
    if (!extChanges || !('remove' in extChanges)) return

    extChanges.remove.forEach((removeID) => {
      filtered = filtered.filter((clipboardItem) => (
        clipboardItem?.attr?.id !== removeID
      ))
    })
  })

  return filtered
}

/**
 * Adds serialized visible elements to the current layer.
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @param {module:svgcanvas.SVGAsJSON[]} elements
 * @param {module:history.BatchCommand} batchCmd
 * @returns {Element[]}
 */
const insertVisibleElements = (svgCanvas, elements, batchCmd) => {
  const pasted = []
  let index = elements.length

  while (index--) {
    const element = elements[index]
    if (!element) continue

    const copy = svgCanvas.addSVGElementsFromJson(element)
    if (!copy) continue

    pasted.push(copy)
    batchCmd.addSubCommand(new InsertElementCommand(copy))
    svgCanvas.restoreRefElements(copy)
  }

  return pasted
}

// Resolve the centre after any conflict dialog, but before changing the drawing.
const pasteTarget = (type, x, y) => {
  if (typeof type === 'function') {
    const point = type()
    return { x: point.x, y: point.y }
  }
  return type === 'point' ? { x, y } : type
}

/**
 * Positions pasted elements, records history, and announces the change.
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @param {Element[]} pasted
 * @param {module:history.BatchCommand} batchCmd
 * @param {'in_place'|module:math.XYObject|void} target
 * @returns {void}
 */
const finishPaste = (svgCanvas, pasted, batchCmd, target) => {
  if (!pasted.length) return
  svgCanvas.selectOnly(pasted)

  if (target !== 'in_place') {
    const ctrX = target ? target.x : svgCanvas.getLastClickPoint('x')
    const ctrY = target ? target.y : svgCanvas.getLastClickPoint('y')

    const bbox = getStrokedBBoxDefaultVisible(pasted, svgCanvas)
    if (bbox && Number.isFinite(ctrX) && Number.isFinite(ctrY)) {
      const cx = ctrX - (bbox.x + bbox.width / 2)
      const cy = ctrY - (bbox.y + bbox.height / 2)
      const dx = pasted.map(() => cx)
      const dy = pasted.map(() => cy)
      const cmd = svgCanvas.moveSelectedElements(dx, dy, false)
      if (cmd) batchCmd.addSubCommand(cmd)
    }
  }

  svgCanvas.addCommandToHistory(batchCmd)
  svgCanvas.call('changed', pasted)
}

/**
 * Preserves the established same-document and legacy clipboard behavior.
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @param {module:svgcanvas.SVGAsJSON[]} clipboardElements
 * @param {'in_place'|'point'|function():module:math.XYObject|void} type
 * @param {Integer|void} x
 * @param {Integer|void} y
 * @returns {void}
 */
const pasteInSameDocument = (svgCanvas, clipboardElements, type, x, y) => {
  const target = pasteTarget(type, x, y)
  let elements = clipboardElements
  const batchCmd = new BatchCommand('Paste elements')
  /** @type {module:svgcanvas.ChangedIDs} */
  const changedIDs = Object.create(null)

  const checkIDs = (element) => {
    if (element.attr?.id) {
      changedIDs[element.attr.id] = svgCanvas.getNextId()
      element.attr.id = changedIDs[element.attr.id]
    }
    element.children?.forEach((child) => checkIDs(child))
  }
  elements.forEach((element) => checkIDs(element))

  remapJsonReferences(elements, new Map(Object.entries(changedIDs)), svgCanvas.getSvgContent())

  elements = runIdUpdatedExtensions(svgCanvas, elements, changedIDs)
  if (!elements.length) return

  const pasted = insertVisibleElements(svgCanvas, elements, batchCmd)
  svgCanvas.setUseData(svgCanvas.getSvgContent())
  finishPaste(svgCanvas, pasted, batchCmd, target)
}

/**
 * Builds dependency indexes for conflict detection and insertion.
 * @param {module:svgcanvas.SVGAsJSON[]} dependencyRoots
 * @returns {{nodesById: Map<string, module:svgcanvas.SVGAsJSON>, rootById: Map<string, module:svgcanvas.SVGAsJSON>, idsByRoot: Map<module:svgcanvas.SVGAsJSON, Set<string>>, referencesByRoot: Map<module:svgcanvas.SVGAsJSON, Map<string, 'use'|'visual'>>}}
 */
const indexDependencies = (dependencyRoots) => {
  const nodesById = getJsonNodesById(dependencyRoots)
  const rootById = new Map()
  const idsByRoot = new Map()
  const referencesByRoot = new Map()

  dependencyRoots.forEach((root) => {
    const ids = new Set(getJsonNodesById([root]).keys())
    idsByRoot.set(root, ids)
    referencesByRoot.set(root, getJsonReferences(root))
    ids.forEach((id) => rootById.set(id, root))
  })

  return { nodesById, rootById, idsByRoot, referencesByRoot }
}

/**
 * Collects dependency roots reachable from the visible clipboard nodes.
 * @param {module:svgcanvas.SVGAsJSON[]} elements
 * @param {ReturnType<indexDependencies>} dependencyIndex
 * @param {(id: string) => boolean} shouldReuse
 * @returns {Set<module:svgcanvas.SVGAsJSON>}
 */
const collectReachableRoots = (elements, dependencyIndex, shouldReuse) => {
  const { nodesById, rootById, idsByRoot, referencesByRoot } = dependencyIndex
  const roots = new Set()
  const visitedIds = new Set()

  const visit = (id) => {
    if (visitedIds.has(id) || !nodesById.has(id)) return
    visitedIds.add(id)
    if (shouldReuse(id)) return

    const root = rootById.get(id)
    if (!root || roots.has(root)) return
    roots.add(root)

    const internalIds = idsByRoot.get(root)
    referencesByRoot.get(root)?.forEach((_kind, referencedId) => {
      if (!internalIds.has(referencedId)) visit(referencedId)
    })
  }

  elements.forEach((element) => {
    getJsonReferences(element).forEach((_kind, id) => visit(id))
  })

  return roots
}

/**
 * Creates a graph-aware equivalence checker for incoming dependencies.
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @param {ReturnType<indexDependencies>} dependencyIndex
 * @param {Map<string, Element>} targetElementsById
 * @returns {(id: string) => boolean}
 */
const createEquivalenceChecker = (svgCanvas, dependencyIndex, targetElementsById) => {
  const { nodesById } = dependencyIndex
  const memo = new Map()
  const visiting = new Set()
  const targetJson = new Map()

  const isEquivalent = (id) => {
    if (memo.has(id)) return memo.get(id)
    if (visiting.has(id)) return true

    const incoming = nodesById.get(id)
    const target = targetElementsById.get(id)
    if (!incoming || !target) {
      memo.set(id, false)
      return false
    }

    let targetNode = targetJson.get(id)
    if (!targetNode) {
      targetNode = svgCanvas.getJsonFromSvgElements(target)
      targetJson.set(id, targetNode)
    }
    if (!areJsonElementsEquivalent(incoming, targetNode)) {
      memo.set(id, false)
      return false
    }

    visiting.add(id)
    const internalIds = new Set(getJsonNodesById([incoming]).keys())
    let equivalent = true
    getJsonReferences(incoming).forEach((_kind, referencedId) => {
      if (
        equivalent &&
        !internalIds.has(referencedId) &&
        nodesById.has(referencedId) &&
        !isEquivalent(referencedId)
      ) {
        equivalent = false
      }
    })
    visiting.delete(id)
    memo.set(id, equivalent)
    return equivalent
  }

  return isEquivalent
}

/**
 * Resolves direct use-target conflicts through the host editor.
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @param {string[]} conflicts
 * @returns {Promise<'use-existing'|'replace-existing'|'keep-both'|'cancel'>}
 */
const resolveUseConflicts = async (svgCanvas, conflicts) => {
  if (!conflicts.length) return 'keep-both'

  const response = await svgCanvas.call('resolveClipboardConflicts', { conflicts })
  return conflictPolicies.has(response) ? response : 'keep-both'
}

/**
 * Pastes elements and restores the dependencies missing from the destination.
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @param {{elements: module:svgcanvas.SVGAsJSON[], dependencies: module:svgcanvas.SVGAsJSON[], useTargetIds: string[]}} clipboard
 * @param {'in_place'|'point'|function():module:math.XYObject|void} type
 * @param {Integer|void} x
 * @param {Integer|void} y
 * @param {boolean} sameDocument
 * @returns {Promise<void>}
 */
const pasteWithDependencies = async (svgCanvas, clipboard, type, x, y, sameDocument) => {
  let elements = clipboard.elements
  const dependencyRoots = clipboard.dependencies.filter((root) => (
    root && typeof root === 'object'
  ))
  const dependencyIndex = indexDependencies(dependencyRoots)
  const allReachableRoots = collectReachableRoots(
    elements,
    dependencyIndex,
    () => false
  )
  const reachableRootIds = new Set()
  allReachableRoots.forEach((root) => {
    dependencyIndex.idsByRoot.get(root)?.forEach((id) => reachableRootIds.add(id))
  })

  const useTargetIds = new Set(sameDocument ? [] : clipboard.useTargetIds)
  const destination = svgCanvas.getSvgContent()
  const documentId = getClipboardDocumentId(destination)
  const existing = getTargetElementsById(svgCanvas)
  const matches = createEquivalenceChecker(svgCanvas, dependencyIndex, existing)
  const conflicts = [...useTargetIds].filter((id) => (
    reachableRootIds.has(id) &&
    existing.has(id) &&
    !matches(id)
  )).sort()
  const policy = sameDocument ? 'use-existing' : await resolveUseConflicts(svgCanvas, conflicts)
  if (policy === 'cancel' || destination !== svgCanvas.getSvgContent()) return
  // Clear reuses the SVG root for a new drawing while a conflict prompt can still be open.
  if (getClipboardDocumentId(destination) !== documentId) return

  // A second paste can finish while the conflict dialog is waiting.
  // Allocate IDs and resolve replacements against the current document.
  const targetElementsById = getTargetElementsById(svgCanvas)
  const allIncomingIds = new Set([
    ...getJsonNodesById(elements).keys(),
    ...dependencyIndex.nodesById.keys()
  ])
  const reservedIds = new Set([
    ...targetElementsById.keys(),
    ...allIncomingIds
  ])
  const getNextId = createIdGenerator(svgCanvas, reservedIds)

  const selectedIdMap = createFreshIdMap(elements, getNextId)
  remapJsonReferences(elements, selectedIdMap)
  remapJsonElementIds(elements, selectedIdMap)
  elements = runIdUpdatedExtensions(svgCanvas, elements, toChangedIds(selectedIdMap))
  if (!elements.length) return

  const isEquivalent = createEquivalenceChecker(
    svgCanvas,
    dependencyIndex,
    targetElementsById
  )
  const target = pasteTarget(type, x, y)

  const conflictIds = new Set(conflicts)
  const getDependencyAction = (id) => {
    if (!targetElementsById.has(id)) return 'import'
    if (sameDocument || isEquivalent(id)) return 'reuse'
    if (!conflictIds.has(id)) return 'keep-both'
    if (policy === 'use-existing') return 'reuse'
    if (policy === 'replace-existing') return 'replace-existing'
    return 'keep-both'
  }

  const rootsToImport = collectReachableRoots(
    elements,
    dependencyIndex,
    (id) => getDependencyAction(id) === 'reuse'
  )
  const importedIds = new Set()
  rootsToImport.forEach((root) => {
    dependencyIndex.idsByRoot.get(root)?.forEach((id) => importedIds.add(id))
  })

  const dependencyElementIdMap = new Map()
  importedIds.forEach((id) => {
    const action = getDependencyAction(id)
    if (!targetElementsById.has(id) || action === 'replace-existing') {
      dependencyElementIdMap.set(id, id)
    } else {
      dependencyElementIdMap.set(id, getNextId())
    }
  })

  const dependencyReferenceIdMap = new Map()
  dependencyIndex.nodesById.forEach((_node, id) => {
    const action = getDependencyAction(id)
    if (
      !targetElementsById.has(id) ||
      action === 'reuse' ||
      action === 'replace-existing'
    ) {
      dependencyReferenceIdMap.set(id, id)
    } else {
      dependencyReferenceIdMap.set(
        id,
        dependencyElementIdMap.get(id) || id
      )
    }
  })

  const roots = dependencyRoots.filter((root) => rootsToImport.has(root))
  const rootReplacementPositions = new Map()
  roots.forEach((root) => {
    const rootId = root.attr?.id
    if (getDependencyAction(rootId) !== 'replace-existing') return
    const target = targetElementsById.get(rootId)
    if (target?.parentNode) {
      rootReplacementPositions.set(root, {
        parent: target.parentNode,
        nextSibling: target.nextSibling
      })
    }
  })

  const replacementElements = [...importedIds]
    .filter((id) => getDependencyAction(id) === 'replace-existing')
    .map((id) => targetElementsById.get(id))
    .filter(Boolean)
    .filter((element, _index, all) => !all.some((candidate) => (
      candidate !== element && candidate.contains(element)
    )))

  remapJsonReferences(roots, dependencyReferenceIdMap)
  remapJsonElementIds(roots, dependencyElementIdMap)

  const visibleReferenceIdMap = new Map(dependencyReferenceIdMap)
  selectedIdMap.forEach((newId, oldId) => visibleReferenceIdMap.set(oldId, newId))
  remapJsonReferences(elements, visibleReferenceIdMap)

  const batchCmd = new BatchCommand('Paste elements')
  if (replacementElements.length) batchCmd.refreshUseData = true

  replacementElements.forEach((element) => {
    const parent = element.parentNode
    if (!parent) return
    const nextSibling = element.nextSibling
    batchCmd.addSubCommand(
      new RemoveElementCommand(element, nextSibling, parent)
    )
    element.remove()
  })

  const defs = svgCanvas.findDefs()
  const insertedDependencies = []
  roots.forEach((root) => {
    const copy = svgCanvas.addSVGElementsFromJson(root)
    if (!copy) return

    const replacementPosition = rootReplacementPositions.get(root)
    const parent = replacementPosition?.parent?.isConnected
      ? replacementPosition.parent
      : defs
    const nextSibling = replacementPosition?.nextSibling?.parentNode === parent
      ? replacementPosition.nextSibling
      : null
    parent.insertBefore(copy, nextSibling)
    insertedDependencies.push(copy)
    batchCmd.addSubCommand(new InsertElementCommand(copy))
  })

  insertedDependencies.forEach((element) => {
    svgCanvas.restoreRefElements(element)
    svgCanvas.setUseData(element)
  })

  const pasted = insertVisibleElements(svgCanvas, elements, batchCmd)
  svgCanvas.setUseData(svgCanvas.getSvgContent())
  finishPaste(svgCanvas, pasted, batchCmd, target)
}

/**
 * Pastes clipboard elements and, across documents, their required defs.
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @function module:svgcanvas.SvgCanvas#pasteElements
 * @param {'in_place'|'point'|function():module:math.XYObject|void} type
 * @param {Integer|void} x Expected if type is "point"
 * @param {Integer|void} y Expected if type is "point"
 * @fires module:svgcanvas.SvgCanvas#event:changed
 * @fires module:svgcanvas.SvgCanvas#event:ext_IDsUpdated
 * @returns {Promise<void>}
 */
export const pasteElementsMethod = async (svgCanvas, type, x, y) => {
  const rawClipboard = svgCanvas.getClipboardData()
  let parsed
  try {
    parsed = JSON.parse(rawClipboard)
  } catch {
    return
  }

  const clipboard = normalizeClipboardData(parsed)
  if (!clipboard?.elements.length) return

  const content = svgCanvas.getSvgContent()
  const isSameDocument = clipboard.version === 2 &&
    clipboard.sourceDocumentId === getClipboardDocumentId(content)

  const rootId = svgCanvas.getCurrentDrawing().getOutputRootId()
  if (rootId) {
    rewriteJsonStyles([...clipboard.elements, ...clipboard.dependencies], css => scopeRootSelectors(css, rootId, content))
  }

  // A cut can outlive a referenced shape or paint server. Prefer live
  // definitions, but recover missing ones from the clipboard snapshot.
  const canReuse = isSameDocument && [...getJsonNodesById(clipboard.dependencies).keys()]
    .every(id => content.getElementById(id))
  if (!clipboard.dependencies.length || canReuse) {
    pasteInSameDocument(svgCanvas, clipboard.elements, type, x, y)
    return
  }

  await pasteWithDependencies(svgCanvas, clipboard, type, x, y, isSameDocument)
}
