import { resolve } from 'node:path'
import { build, type Plugin } from 'vite'

const moduleName = 'virtual:ergogen-sandbox'
const moduleId = '\0' + moduleName

export function sandbox(): Plugin {
  let root: string
  return {
    name: 'ergogen-sandbox',
    configResolved(config) {
      root = config.root
    },
    resolveId(id) {
      if (id === moduleName) return moduleId
    },
    async load(id) {
      if (id !== moduleId) return
      const entry = resolve(root, 'src/controllers/sandbox.worker.ts')
      const result = await build({
        root,
        configFile: false,
        logLevel: 'error',
        build: {
          write: false,
          lib: { entry, formats: ['iife'], name: 'ergogenSandbox' },
          sourcemap: false,
        },
      })
      const [bundle] = Array.isArray(result) ? result : [result]
      if (!('output' in bundle)) throw Error('Unable to bundle isolated Ergogen.')
      const script = bundle.output.find((output) => output.type === 'chunk')
      if (!script) throw Error('Unable to bundle isolated Ergogen.')
      Object.keys(script.modules).forEach((path) => this.addWatchFile(path))
      const encoded = Buffer.from(script.code).toString('base64')
      return `export default new TextDecoder().decode(Uint8Array.from(atob("${encoded}"), x => x.charCodeAt(0)))`
    },
  }
}
