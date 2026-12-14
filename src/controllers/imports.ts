import { OrderedMap } from 'immutable'
import { read } from '../models/design'
import { bundleExtension, designExtension, designName, type Bundle } from '../models/imports'
import { readArchive } from './designArchive'
import type { ImportFile } from './files'

function documentFrom(name: string, filename: string, text: string, bundle?: Bundle) {
  const format = designExtension(filename)
  const source = format === 'js' || format === 'json' ? { format, text } : undefined
  const config = source ? OrderedMap<string, unknown>() : read(text)
  return { name: designName(name), config, source, bundle, opened: true }
}

async function importArchive(file: File, extension: NonNullable<ReturnType<typeof bundleExtension>>) {
  const { filename, text, bundle } = await readArchive(await file.arrayBuffer(), extension)
  return documentFrom(file.name, filename, text, bundle)
}

export async function importUpload(file: File) {
  const extension = bundleExtension(file.name)
  if (extension) return importArchive(file, extension)
  return documentFrom(file.name, file.name, await file.text())
}

export async function importDisk(file: ImportFile) {
  if ('archive' in file) return importUpload(file.archive)
  const { name } = file.handle
  const document = documentFrom(name, name, file.text)
  return { ...document, disk: document.source?.format === 'js' ? undefined : file }
}
