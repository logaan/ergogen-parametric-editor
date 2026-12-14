import { renderRequest, type EngineRequest } from './engineRequests'

self.onmessage = async ({ data }: MessageEvent<EngineRequest>) => {
  try {
    if (data.kind === 'render') self.postMessage(await renderRequest(data.input))
  } catch (error) {
    self.postMessage({ error: String(error) })
  }
}
