import { buildCasePreview } from './caseEngine'

self.onmessage = ({ data }: MessageEvent<Parameters<typeof buildCasePreview>>) => {
  try {
    const preview = buildCasePreview(...data)
    self.postMessage(preview)
  } catch (error) {
    self.postMessage({ solid: { name: data[0], error: String(error) }, operands: [] })
  }
}
