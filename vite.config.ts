import { isAbsolute, resolve } from 'node:path'
import { build, defineConfig, type Plugin } from 'vite'

const moduleName = 'virtual:ergogen-sandbox'
const moduleId = '\0' + moduleName

function sandbox(): Plugin {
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
      Object.keys(script.modules).filter(isAbsolute).forEach((path) => this.addWatchFile(path))
      return 'export default ' + JSON.stringify(script.code)
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [sandbox()],
  optimizeDeps: {
    include: [
      'ergogen',
      'makerjs',
      'ergogen/src/templates/index.js',
      ...[
        'anchor',
        'assert',
        'filter',
        'outlines',
        'pcbs',
        'point',
        'points',
        'units',
        'prepare',
        'kle',
        'svg',
        'utils',
      ].map((name) => 'ergogen/src/' + name + '.js'),
    ],
  },
  build: { license: true },
})
