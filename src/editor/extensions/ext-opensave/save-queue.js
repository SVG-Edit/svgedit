import { supported } from 'browser-fs-access'

// The picker callback in fileSave cannot wait for a previous stream to close.
// Pick during the user gesture, then order writes once the destination is known.
export const pickSaveTarget = (fileName, type) => supported
  ? window.showSaveFilePicker({
    suggestedName: fileName || 'Untitled',
    types: [{ description: 'Files', accept: { [type]: ['.svg'] } }]
  })
  : null // Use the library's download fallback.

// Different handles may point to the same file, even across two pickers.
const sameFile = (a, b) => a === b || a.isSameEntry?.(b)

// Register in request order, before any picker or file check can yield.
export const beginSave = pending => {
  const save = { newer: new Set() }
  pending.add(save)

  const writeInOrder = async (target, write) => {
    const earlier = []
    for (const other of pending) {
      if (other === save) break
      if (other.target) earlier.push(other)
      else other.newer.add(target)
    }
    save.target = target
    // A newer write can finish before our picker returns. Skip an obsolete
    // snapshot for that file, but still save a copy to another destination.
    for (const newer of save.newer) {
      if (await sameFile(target, newer)) return null
    }
    for (const other of earlier) {
      if (await sameFile(target, other.target)) {
        // A failed close reports its own error and releases the queue.
        await other.result.catch(() => {})
      }
    }
    return write()
  }

  return {
    write (target, write) {
      save.result = writeInOrder(target, write)
      return save.result
    },
    finish () {
      pending.delete(save)
    }
  }
}
