import { print, type Config } from '../models/design'
import { bundleExtension, type Bundle } from '../models/imports'
import { writeArchive } from './designArchive'

export type DiskFile = Readonly<{
  handle: FileSystemFileHandle
  text: string
}>

export type ImportFile = DiskFile | Readonly<{ archive: File }>

type PickerOptions = {
  excludeAcceptAllOption: boolean
  types: { description: string; accept: Record<string, string[]> }[]
}

type FileWindow = Window & {
  showOpenFilePicker?(options: PickerOptions): Promise<FileSystemFileHandle[]>
}

type WritableHandle = FileSystemFileHandle & {
  requestPermission?(options: { mode: 'readwrite' }): Promise<PermissionState>
}

const pickerOptions: PickerOptions = {
  excludeAcceptAllOption: true,
  types: [
    {
      description: 'Ergogen configuration',
      accept: {
        'application/yaml': ['.yaml', '.yml'],
        'application/json': ['.json'],
        'text/javascript': ['.js'],
        'application/zip': ['.zip', '.ekb'],
      },
    },
  ],
}

const unsupported =
  'This browser does not support editing local files. Use a browser that supports local file access, such as Chrome or Edge.'

export function fileSupportError() {
  if (typeof window === 'undefined') return unsupported
  if (!window.isSecureContext)
    return 'Editing local files requires HTTPS or localhost. Open the editor in a secure browser context.'
  if (
    typeof (window as FileWindow).showOpenFilePicker !== 'function' ||
    typeof globalThis.FileSystemFileHandle?.prototype.createWritable !==
      'function'
  )
    return unsupported
  return ''
}

function errorName(error: unknown) {
  return error instanceof Error ? error.name : ''
}

async function fileText(handle: FileSystemFileHandle) {
  return (await handle.getFile()).text()
}

export async function openFile(): Promise<ImportFile | undefined> {
  const unsupported = fileSupportError()
  if (unsupported) throw Error(unsupported)

  try {
    const [handle] = await (window as FileWindow)
      .showOpenFilePicker!(pickerOptions)
      .catch((error: unknown) => {
        if (errorName(error) === 'AbortError') return []
        throw error
      })
    if (!handle) return
    const file = await handle.getFile()
    if (bundleExtension(handle.name)) return { archive: file }
    return { handle, text: await file.text() }
  } catch (error) {
    const name = errorName(error)
    if (name === 'SecurityError' || name === 'NotAllowedError')
      throw Error(
        'The browser blocked access to the file. Open it from the editor and allow access when asked.',
        { cause: error },
      )
    throw Error(
      'The configuration file could not be opened. Check that it is available and try again.',
      { cause: error },
    )
  }
}

class FileChanged extends Error {}

async function checkOriginal(file: DiskFile) {
  if ((await fileText(file.handle)) !== file.text)
    throw new FileChanged(
      `${file.handle.name} changed on disk. Download your edits to keep a copy, then reopen the original file.`,
    )
}

async function requestWriteAccess(handle: WritableHandle) {
  if (!handle.requestPermission) return
  const permission = await handle.requestPermission({ mode: 'readwrite' })
  if (permission !== 'granted') throw new DOMException('', 'NotAllowedError')
}

function saveError(file: DiskFile, error: unknown) {
  if (error instanceof FileChanged) return error
  const name = errorName(error)
  if (name === 'SecurityError' || name === 'NotAllowedError')
    return Error(
      `Write access to ${file.handle.name} was denied. Try Save again and allow access, or download your edits.`,
      { cause: error },
    )
  if (name === 'NotFoundError')
    return Error(
      `${file.handle.name} is no longer available. Download your edits to keep a copy.`,
      { cause: error },
    )
  return Error(
    `Could not save ${file.handle.name}. Check that the file is writable and try again, or download your edits.`,
    { cause: error },
  )
}

export async function saveFile(
  file: DiskFile,
  config: Config,
): Promise<DiskFile> {
  const { handle } = file
  if (!/\.(ya?ml|json)$/i.test(handle.name))
    throw Error('Download an editable copy of this configuration.')
  const text = /\.json$/i.test(handle.name)
    ? JSON.stringify(config.toJS(), null, 2) + '\n'
    : print(config)
  try {
    await requestWriteAccess(handle)
    await checkOriginal(file)
    const options = { keepExistingData: false, mode: 'exclusive' }
    const writable = await handle.createWritable(options)
    try {
      await writable.write(text)
      await checkOriginal(file)
      await writable.close()
    } catch (error) {
      await writable.abort().catch(() => undefined)
      throw error
    }
  } catch (error) {
    throw saveError(file, error)
  }
  return { handle, text }
}

export function download(name: string, config: Config) {
  downloadText(name + '.yaml', print(config), 'application/yaml')
}

export async function downloadDesign(name: string, config: Config, bundle?: Bundle) {
  if (!bundle) return download(name, config)
  const archive = await writeArchive(bundle, config)
  downloadBlob(name + '.' + bundle.extension, new Blob([archive], { type: 'application/zip' }))
}

export function downloadText(name: string, text: string, type: string) {
  downloadBlob(name, new Blob([text], { type }))
}

function downloadBlob(name: string, content: Blob) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(content)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
