import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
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
