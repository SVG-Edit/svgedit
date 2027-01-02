// Read dimensions from a bounded header before handing the file to the
// browser. A small compressed file can still expand to a huge bitmap.
function dimensions (header) {
  const bytes = new Uint8Array(header)
  const view = new DataView(header)
  const tag = offset => String.fromCharCode(...bytes.subarray(offset, offset + 4))
  if (view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a && tag(12) === 'IHDR') {
    return [view.getUint32(16), view.getUint32(20)]
  }
  if (tag(0) === 'RIFF' && tag(8) === 'WEBP') {
    switch (tag(12)) {
      case 'VP8 ':
        return [view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff]
      case 'VP8L': {
        const packed = view.getUint32(21, true)
        return [(packed & 0x3fff) + 1, ((packed >>> 14) & 0x3fff) + 1]
      }
      case 'VP8X': {
        const size = i => 1 + view.getUint16(i, true) + bytes[i + 2] * 65536
        return [size(24), size(27)]
      }
    }
  }
  if (view.getUint16(0) === 0xffd8) {
    // Skip JPEG metadata segments to the first Start of Frame.
    let i = 2
    while (bytes[i] === 0xff) {
      while (bytes[i] === 0xff) i++
      const marker = bytes[i++]
      if (marker === 0xda || marker === 0xd9) break
      const length = view.getUint16(i)
      if (length < 2) break
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return [view.getUint16(i + 5), view.getUint16(i + 3)]
      }
      i += length
    }
  }
  throw new Error('Unsupported image')
}

export async function decode (file) {
  if (file.size > 32 * 1024 * 1024) throw new RangeError('Image too large')
  let width, height
  try {
    [width, height] = dimensions(await file.slice(0, 1024 * 1024).arrayBuffer())
  } catch {
    throw new Error('Invalid image header')
  }
  if (!width || !height) throw new Error('Invalid image size')
  // Some decoders allocate the source pixels internally even when asked
  // to resize. Limit that allocation too, and return only a preview bitmap.
  if (width * height > 16000000 || Math.max(width, height) > 8192) throw new RangeError('Image too large')
  const options = {}
  if (Math.max(width, height) > 640) {
    if (width >= height) options.resizeWidth = 640
    else options.resizeHeight = 640
  }
  const bitmap = await createImageBitmap(file, options)
  return { bitmap, width, height }
}
