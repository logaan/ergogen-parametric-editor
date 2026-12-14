import { defineConfig } from 'vite'
import { sandbox } from './scripts/sandbox'

export default defineConfig({
  base: './',
  plugins: [sandbox()],
  optimizeDeps: {
    include: [
      'ergogen',
      'makerjs',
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
      ].map((name) => 'ergogen/src/' + name + '.js'),
    ],
  },
  build: { license: true },
})
