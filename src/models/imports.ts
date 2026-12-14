import { List, Record } from 'immutable'

export const acceptedDesignFiles = '.yaml,.yml,.json,.js,.zip,.ekb'

export type Extension = 'yaml' | 'yml' | 'json' | 'js' | 'zip' | 'ekb'
export type Source = Readonly<{ format: 'js' | 'json'; text: string }>
export type AssetKind = 'svg' | 'outline' | 'footprint' | 'template'
export type Asset = Readonly<{ name: string; path: string; kind: AssetKind; text: string }>
export type ArchivedFile = Readonly<{ path: string; base64: string; asset?: Asset }>

type BundleExtension = 'zip' | 'ekb'
const archive = Record({ extension: 'zip' as BundleExtension, files: List<ArchivedFile>() })
export type Bundle = ReturnType<typeof archive>
export { archive }

export function bundleExtension(name: string): BundleExtension | undefined {
  const extension = name.match(/\.(zip|ekb)$/i)?.[1].toLowerCase()
  if (extension === 'zip' || extension === 'ekb') return extension
}

export function designName(name: string) {
  return name.replace(/\.(ya?ml|json|js|zip|ekb)$/i, '')
}

export function designExtension(name: string): Extension {
  const suffix = name.match(/\.(ya?ml|json|js|zip|ekb)$/i)?.[1]
  if (!suffix) throw Error('Choose an Ergogen YAML, JSON, JavaScript, ZIP, or EKB file.')
  return suffix.toLowerCase() as Extension
}

export function assetsFor(bundle?: Bundle) {
  return bundle?.files.flatMap(({ asset }) => asset ? [asset] : []).toArray() ?? []
}

export function hasExecutableCode(source?: Source, assets: readonly Asset[] = []) {
  return source?.format === 'js' || assets.some(({ kind }) => kind !== 'svg')
}
