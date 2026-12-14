import { convert } from 'ergogen/src/kle.js'
import { extract, outline } from 'ergogen/src/svg.js'
import { print, read } from '../models/design'
import type { Asset, Source } from '../models/imports'
import engine from './stockEngine'

export type Execute = (source: string, path: string) => unknown

function javascript(source: string, path: string, execute?: Execute) {
  if (!execute) throw Error('JavaScript inputs require isolated Ergogen.')
  return execute(source, path)
}

export function prepareConfig(source: Source, execute?: Execute) {
  const isScript = source.format === 'js'
  const value: unknown = isScript
    ? structuredClone(javascript(source.text, 'config.js', execute))
    : JSON.parse(source.text)
  const kle = Array.isArray(value)
  const text = kle || isScript
    ? print(kle ? convert(value, () => {}) : value)
    : source.text
  return { config: read(text).toJS(), converted: kle || isScript }
}

export function registerAssets(assets: readonly Asset[], execute?: Execute) {
  for (const asset of assets) {
    const { kind, name, path, text } = asset
    try {
      if (kind === 'svg') engine.inject('outline', name, outline(extract(text, name)))
      else engine.inject(kind, name, javascript(text, path, execute))
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      throw Error(path + ' — ' + reason)
    }
  }
}
