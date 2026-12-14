import { generateOutputs } from './outputEngine'

self.onmessage = async ({ data }) => {
  try {
    self.postMessage({ artifacts: await generateOutputs(data.config) })
  } catch (error) {
    self.postMessage({ error: String(error) })
  }
}
