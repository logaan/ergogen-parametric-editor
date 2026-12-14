const frameSource = `<!doctype html>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-ergogen-worker' 'unsafe-eval' blob:; worker-src blob:; base-uri 'none'; form-action 'none'">
<script nonce="ergogen-worker">
addEventListener('message', function start(event) {
  if (event.source !== parent || !event.ports[0]) return
  removeEventListener('message', start)
  const reply = event.ports[0]
  const { script, request } = event.data
  const url = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }))
  try {
    const worker = new Worker(url)
    const channel = new MessageChannel()
    const close = () => {
      worker.terminate()
      channel.port1.close()
      URL.revokeObjectURL(url)
    }
    channel.port1.onmessage = ({ data }) => {
      reply.postMessage(data)
      close()
    }
    worker.onerror = (event) => {
      reply.postMessage({ error: event.message || 'Unable to start isolated Ergogen.' })
      close()
    }
    worker.postMessage(request, [channel.port2])
  } catch {
    URL.revokeObjectURL(url)
    reply.postMessage({ error: 'This browser could not start isolated Ergogen.' })
  }
})
</script>`

export function isolatedWorker<Request, Reply>(
  request: Request,
  receive: (message: Reply | { error: string }) => void,
) {
  const frame = document.createElement('iframe')
  const channel = new MessageChannel()
  frame.sandbox.add('allow-scripts')
  frame.hidden = true
  frame.srcdoc = frameSource
  let active = true
  channel.port1.onmessage = ({ data }) => receive(data)
  void import('virtual:ergogen-sandbox').then(({ default: script }) => {
    if (!active) return
    frame.addEventListener('load', () => {
      frame.contentWindow?.postMessage({ request, script }, '*', [channel.port2])
    }, { once: true })
    document.body.append(frame)
  }).catch(() => {
    if (active) receive({ error: 'Unable to load isolated Ergogen.' })
  })
  return () => {
    active = false
    channel.port1.close()
    channel.port2.close()
    frame.remove()
  }
}
