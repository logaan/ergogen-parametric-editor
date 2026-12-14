import { generate } from './engine'
import { constrain } from './constraints'

self.onmessage = async ({ data }) => {
  try {
    const { config, targets } = data
    const corrected = targets.length
      ? await constrain(config, targets)
      : undefined
    const result = await generate(corrected ?? config)
    self.postMessage({ ...result, corrected })
  } catch (error) {
    self.postMessage({ error: String(error) })
  }
}
