import JSZip from 'jszip'
import { List } from 'immutable'
import { print, type Config } from '../models/design'
import { archive, type ArchivedFile, type AssetKind, type Bundle } from '../models/imports'

const configPath = /^config\.(ya?ml|json|js)$/
type Format = Bundle['extension']

function assetType(path: string) {
  const [directory, ...segments] = path.split('/')
  const relative = segments.join('/')
  if (!relative) return
  if (directory === 'outlines' && relative.endsWith('.svg'))
    return { kind: 'svg' as const, name: relative.slice(0, -4) }
  if (!relative.endsWith('.js')) return
  if (directory === 'outlines')
    return { kind: 'outline' as const, name: relative.slice(0, -3) }
  const kinds: { [key: string]: AssetKind } = { footprints: 'footprint', templates: 'template' }
  if (Object.hasOwn(kinds, directory))
    return { kind: kinds[directory], name: relative.split('.')[0] }
}

async function archiveFile(entry: JSZip.JSZipObject): Promise<ArchivedFile> {
  const path = entry.name
  const type = assetType(path)
  const base64 = await entry.async('base64')
  if (!type) return { path, base64 }
  if (!type.name || type.name in Object.prototype)
    throw Error('Invalid custom asset name in ' + path)
  const text = await entry.async('string')
  return { path, base64, asset: { path, text, ...type } }
}

function validateAssets(files: List<ArchivedFile>) {
  const seen = new Set<string>()
  files.forEach(({ asset }) => {
    if (!asset) return
    const kind = asset.kind === 'svg' ? 'outline' : asset.kind
    const key = kind + '/' + asset.name
    if (seen.has(key)) throw Error('Duplicate custom asset ' + asset.name)
    seen.add(key)
  })
}

export async function readArchive(data: ArrayBuffer, extension: Format) {
  const zip = await JSZip.loadAsync(data).catch((cause: unknown) => {
    throw Error('This file is not a readable Ergogen archive.', { cause })
  })
  const config = zip.file(configPath)
  if (config.length !== 1)
    throw Error('An Ergogen archive needs exactly one config.yaml, config.yml, config.json, or config.js at its root.')
  const entries = zip.file(/.*/).filter((entry) => entry !== config[0])
  const files = List(await Promise.all(entries.map(archiveFile)))
  validateAssets(files)
  return {
    filename: config[0].name,
    text: await config[0].async('string'),
    bundle: archive({ extension, files }),
  }
}

export function writeArchive(bundle: Bundle, config: Config) {
  const zip = new JSZip()
  zip.file('config.yaml', print(config))
  bundle.files.forEach(({ path, base64 }) => {
    zip.file(path, base64, { base64: true })
  })
  return zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' })
}
