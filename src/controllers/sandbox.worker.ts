import { execute } from './isolatedExecute'
import { outputsRequest, renderRequest, type EngineRequest } from './engineRequests'

self.onmessage = async ({ data, ports }: MessageEvent<EngineRequest>) => {
  self.onmessage = null
  const reply = ports[0].postMessage.bind(ports[0])
  try {
    if (data.kind === 'render') reply(await renderRequest(data.input, execute))
    else reply(await outputsRequest(data.input, execute))
  } catch (error) {
    reply({ error: String(error) })
  }
}
