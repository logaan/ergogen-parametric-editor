import { previewPlacements, type PreviewInput } from './placementPreviewEngine'

self.onmessage = ({ data }: MessageEvent<PreviewInput>) => {
  try {
    self.postMessage(previewPlacements(data))
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) })
  }
}
