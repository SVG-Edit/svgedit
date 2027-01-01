import { trace } from './trace.js'

self.onmessage = ({ data }) => {
  try {
    self.postMessage(trace(data.image, data.options))
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    self.postMessage({ error: 'complex' })
  }
}
