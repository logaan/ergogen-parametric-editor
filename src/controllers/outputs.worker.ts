import { outputsRequest, type EngineRequest } from './engineRequests'

self.onmessage = async ({ data }: MessageEvent<EngineRequest>) => {
  try {
    if (data.kind === 'outputs') self.postMessage(await outputsRequest(data.input))
  } catch (error) {
    self.postMessage({ error: String(error) })
  }
}
