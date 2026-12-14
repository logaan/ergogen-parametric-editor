import { afterEach, describe, expect, it, vi } from 'vitest'
import { fileSupportError, openFile, saveFile } from '../src/controllers/files'
import { print, read } from '../src/models/design'

const original = 'points: {}\n'
const config = read('points.zones.matrix: {}')

function mockFile(name = 'board.yaml') {
  const writable = {
    write: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
    abort: vi.fn().mockResolvedValue(undefined),
  }
  const text = vi.fn().mockResolvedValue(original)
  const handle = {
    name,
    getFile: vi.fn().mockResolvedValue({ text }),
    requestPermission: vi.fn().mockResolvedValue('granted'),
    createWritable: vi.fn().mockResolvedValue(writable),
  }
  const file = {
    handle: handle as unknown as FileSystemFileHandle,
    text: original,
  }
  return { handle, file, text, writable }
}

function mockPicker(secure = true) {
  const picker = vi.fn()
  vi.stubGlobal('window', {
    isSecureContext: secure,
    showOpenFilePicker: picker,
  })
  vi.stubGlobal('FileSystemFileHandle', {
    prototype: { createWritable: vi.fn() },
  })
  return picker
}

afterEach(() => vi.unstubAllGlobals())

describe('Local configuration files', () => {
  it('reports why the native file picker is unavailable', () => {
    expect(fileSupportError()).toMatch(/browser/)
    mockPicker(false)
    expect(fileSupportError()).toMatch(/HTTPS/)
    mockPicker()
    vi.stubGlobal('FileSystemFileHandle', undefined)
    expect(fileSupportError()).toMatch(/browser/)
  })

  it('opens the original file with YAML and JSON filters', async () => {
    const { file } = mockFile()
    const picker = mockPicker().mockResolvedValue([file.handle])
    expect(fileSupportError()).toBe('')
    await expect(openFile()).resolves.toEqual(file)
    expect(picker).toHaveBeenCalledWith({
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
    })
  })

  it('silently handles picker cancellation', async () => {
    mockPicker().mockRejectedValue(new DOMException('', 'AbortError'))
    await expect(openFile()).resolves.toBeUndefined()
  })

  it('explains why the original file could not be opened', async () => {
    mockPicker().mockRejectedValue(new DOMException('', 'SecurityError'))
    await expect(openFile()).rejects.toThrow('The browser blocked access')
  })

  it('reports a file read failure after a successful selection', async () => {
    const { handle } = mockFile()
    handle.getFile.mockRejectedValue(new DOMException('', 'AbortError'))
    mockPicker().mockResolvedValue([handle])
    await expect(openFile()).rejects.toThrow('could not be opened')
  })

  it('writes YAML and returns the saved contents after closing the original file', async () => {
    const { file, handle, writable } = mockFile('board.yml')
    const saved = saveFile(file, config)
    expect(handle.requestPermission).toHaveBeenCalledWith({ mode: 'readwrite' })
    expect(handle.getFile).not.toHaveBeenCalled()
    await expect(saved).resolves.toEqual({
      handle: file.handle,
      text: print(config),
    })
    expect(writable.write).toHaveBeenCalledWith(print(config))
    expect(writable.close).toHaveBeenCalledOnce()
    expect(writable.abort).not.toHaveBeenCalled()
  })

  it('preserves JSON format for a JSON file', async () => {
    const { file, writable } = mockFile('board.JSON')
    const saved = await saveFile(file, config)
    expect(JSON.parse(saved.text)).toEqual(config.toJS())
    expect(writable.write).toHaveBeenCalledWith(saved.text)
  })

  it('leaves an externally edited original alone', async () => {
    const { file, handle, text } = mockFile()
    text.mockResolvedValue('points.zones.thumb: {}\n')
    await expect(saveFile(file, config)).rejects.toThrow('changed on disk')
    expect(handle.createWritable).not.toHaveBeenCalled()
  })

  it('aborts a staged write when the original changes before closing', async () => {
    const { file, text, writable } = mockFile()
    text
      .mockResolvedValueOnce(original)
      .mockResolvedValue('points.zones.thumb: {}\n')
    await expect(saveFile(file, config)).rejects.toThrow('changed on disk')
    expect(writable.write).toHaveBeenCalledOnce()
    expect(writable.close).not.toHaveBeenCalled()
    expect(writable.abort).toHaveBeenCalledOnce()
  })

  it('reports denied write permission without opening a stream', async () => {
    const { file, handle } = mockFile()
    handle.requestPermission.mockResolvedValue('denied')
    await expect(saveFile(file, config)).rejects.toThrow('was denied')
    expect(handle.createWritable).not.toHaveBeenCalled()
  })

  it.each(['write', 'close'] as const)(
    'reports and aborts a failed %s',
    async (action) => {
      const { file, writable } = mockFile()
      writable[action].mockRejectedValue(Error('I/O failed'))
      await expect(saveFile(file, config)).rejects.toThrow(
        'Could not save board.yaml',
      )
      expect(writable.abort).toHaveBeenCalledOnce()
    },
  )
})
