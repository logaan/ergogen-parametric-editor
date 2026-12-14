import { fake_require } from 'ergogen/src/io.js'

export function execute(source: string, path: string) {
  const module = { exports: {} as unknown }
  const run = new Function('require', 'module', 'exports', '"use strict";\n' + source)
  return run(fake_require(path), module, module.exports) ?? module.exports
}
