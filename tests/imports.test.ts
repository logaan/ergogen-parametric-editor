import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { readArchive, writeArchive } from '../src/controllers/designArchive'
import { renderRequest } from '../src/controllers/engineRequests'
import { execute } from '../src/controllers/isolatedExecute'
import { importDisk } from '../src/controllers/imports'
import { assetsFor, hasExecutableCode, type Source } from '../src/models/imports'
import { print, read } from '../src/models/design'

const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><path d="M0 0 L8 0 L8 8 L0 8 Z"/></svg>'
const config = read(`
points.zones.original: {}
outlines:
  profile:
    - { what: panel, where: true }
  badge:
    - { what: custom, where: true }
pcbs:
  board:
    template: fixture
    footprints:
      one: { what: fixtures/mark, where: true }
`)
const outline = `const maker = require('makerjs');
module.exports = (config, name, points, outlines, units) => [
  () => {
    const model = new maker.models.Rectangle(8, 4);
    return [model, maker.measure.modelExtents(model)];
  }, units,
];`

async function fixture(label: string, extra: Record<string, string> = {}) {
  const zip = new JSZip()
  zip.file('config.yaml', 'points.zones.original: {}')
  zip.file('outlines/panel.svg', svg)
  zip.file('outlines/custom.js', outline)
  zip.file('footprints/fixtures/mark.js', `module.exports = {
    params: {},
    body: () => '(footprint "${label}" (layer "F.Cu") (at 0 0) (fp_line (start 0 0) (end 3 3) (layer "F.SilkS") (width 0.2)))',
  }`)
  zip.file('templates/fixture.js', "module.exports = { body: (pcb) => '(kicad_pcb ' + pcb.footprints.join(' ') + ')' }")
  zip.file('assets/photo.bin', Uint8Array.from([255, 3, 75, 90]))
  for (const [path, content] of Object.entries(extra)) zip.file(path, content)
  return zip.generateAsync({ type: 'arraybuffer' })
}

describe('design and bundle imports', () => {
  it('rejects corrupted archives and ambiguous config and outline names', async () => {
    await expect(readArchive(new ArrayBuffer(0), 'zip')).rejects.toThrow('not a readable')
    await expect(readArchive(await fixture('INVALID', { 'config.js': '' }), 'zip'))
      .rejects.toThrow('exactly one')
    await expect(readArchive(await fixture('INVALID', { 'outlines/panel.js': '' }), 'zip'))
      .rejects.toThrow('Duplicate custom asset panel')
  })

  it('round trips custom assets and other archive files with the applied config', async () => {
    const { bundle } = await readArchive(await fixture('ORIGINAL'), 'ekb')
    expect(hasExecutableCode(undefined, assetsFor(bundle))).toBe(true)
    const updated = config.setIn(['points', 'zones', 'original', 'anchor', 'shift'], [2, 3])
    const copy = await readArchive(await writeArchive(bundle, updated), 'ekb')
    expect(copy.filename).toBe('config.yaml')
    expect(copy.text).toBe(print(updated))
    expect(copy.bundle).toEqual(bundle)
  })

  it('uses custom outlines, footprints and templates for each supplied bundle', async () => {
    const one = await readArchive(await fixture('ONE'), 'zip')
    const two = await readArchive(await fixture('TWO'), 'zip')
    const input = { config: config.toJS(), targets: [], assets: assetsFor(one.bundle) }
    await expect(renderRequest(input)).rejects.toThrow('JavaScript inputs require isolated')
    const first = await renderRequest(input, execute)
    expect(first.outlines.map(([name]) => name)).toEqual(['profile', 'badge'])
    expect(first.shapes.outlines.every((part) => part.instances.length === 1)).toBe(true)
    expect(first.pcb[0].footprints[0].shapes.length).toBeGreaterThan(0)
    const second = await renderRequest({ ...input, assets: assetsFor(two.bundle) }, execute)
    expect(second.pcbs).toEqual(['board'])
    expect(await renderRequest(input, execute)).toEqual(first)
  })

  it('normalizes native Ergogen JSON, KLE arrays and standalone JavaScript', async () => {
    const input = { config: {}, targets: [], assets: [] }
    const source = (format: Source['format'], text: string) => ({ format, text })
    const json = await renderRequest({ ...input, source: source('json', '{"points":{"zones":{"matrix":{}}}}') })
    expect(json.converted).toBe(false)
    expect(json.keys.map(({ name }) => name)).toEqual(['matrix'])
    const kle = await renderRequest({ ...input, source: source('json', '[["A",{"w":2},"0_1"]]') })
    expect(kle.converted).toBe(true)
    expect(kle.keys.map(({ name, width }) => [name, width])).toEqual([['key1_key1col_key1row', 19], ['key2_key2col_key2row', 38]])
    const js = await renderRequest({ ...input, source: source('js', 'return { points: { zones: { script: {} } } };') }, execute)
    expect(js.converted).toBe(true)
    expect(js.keys.map(({ name }) => name)).toEqual(['script'])
  })

  it('opens JavaScript from disk as a copy', async () => {
    const disk = { handle: { name: 'source.js' } as FileSystemFileHandle, text: 'return {}' }
    expect(await importDisk(disk)).toMatchObject({
      name: 'source', source: { format: 'js', text: disk.text }, disk: undefined,
    })
  })
})
