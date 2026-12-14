import { List } from 'immutable'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { generateOutputs } from '../src/controllers/outputEngine'
import engine from '../src/controllers/stockEngine'
import { print, read } from '../src/models/design'
import { artifactPath, initialOutputs, outputDisplay, visibleArtifacts } from '../src/models/outputs'

const config = read(`
units:
  thickness: 3
points:
  zones:
    matrix:
      anchor: { shift: [20, -10] }
      columns: { one: {} }
      rows: { home: {} }
outlines:
  _profile:
    - { what: rectangle, where: true, size: [18, 18] }
  plate:
    - { what: outline, name: _profile }
cases:
  _base:
    - { what: outline, name: _profile, extrude: thickness }
  housing:
    - { what: case, name: _base }
pcbs:
  _draft: {}
  board:
    template: kicad8
    outlines:
      main: { outline: plate }
    footprints:
      text:
        what: ceoloide/utility_text
        where: true
        params:
          text: Example
`)

describe('Ergogen output files', () => {
  it('preserves stock production file contents and hides private files by default', async () => {
    const result = await engine.process(config.toJS(), { debug: true, svg: true })
    const artifacts = List(await generateOutputs(config.toJS()))
    const state = initialOutputs.set('artifacts', artifacts)
    const publicFiles = new Map(
      visibleArtifacts(state).map((item) => [artifactPath(item), item.content]),
    )
    expect(publicFiles).toEqual(new Map([
      ['outlines/plate.dxf', result.outlines.plate.dxf],
      ['outlines/plate.svg', result.outlines.plate.svg],
      ['cases/housing.jscad', result.cases.housing.jscad],
      ['pcbs/board.kicad_pcb', result.pcbs.board],
    ]))
    expect(visibleArtifacts(state.set('debug', true)).map(artifactPath).toArray())
      .toEqual(expect.arrayContaining([
        'outlines/_profile.dxf',
        'outlines/_profile.svg',
        'outlines/_profile.yaml',
        'outlines/plate.yaml',
        'cases/_base.jscad',
        'pcbs/_draft.kicad_pcb',
      ]))
  })

  it('hides cached artifacts until the active applied configuration is ready', async () => {
    const artifacts = List(await generateOutputs(config.toJS()))
    const state = initialOutputs.merge({ config, artifacts })
    expect(outputDisplay(state, config, false)).toEqual({ status: 'ready', state })
    expect(outputDisplay(state, config.setIn(['units', 'thickness'], 4), false))
      .toEqual({ status: 'pending', state: initialOutputs })
    expect(outputDisplay(state, null, true))
      .toEqual({ status: 'pending', state: initialOutputs })
    expect(outputDisplay(state, null, false))
      .toEqual({ status: 'empty', state: initialOutputs })
  })

  it('exports canonical input, evaluated units, resolved point metadata and the demo', async () => {
    const artifacts = new Map(
      (await generateOutputs(config.toJS())).map((item) => [artifactPath(item), item.content]),
    )
    expect(artifacts.get('source/raw.txt')).toBe(print(config))
    expect(parse(artifacts.get('source/canonical.yaml')!)).toMatchObject({
      units: { thickness: 3 },
      cases: { housing: [{ what: 'case', name: '_base' }] },
    })
    expect(parse(artifacts.get('points/units.yaml')!)).toMatchObject({ thickness: 3 })
    expect(parse(artifacts.get('points/points.yaml')!)).toMatchObject({
      matrix_one_home: { x: 20, y: -10, r: 0, meta: { width: 18, row: 'home' } },
    })
    expect(artifacts.get('points/demo.dxf')).toContain('SECTION')
    expect(artifacts.get('points/demo.svg')).toContain('<svg')
    expect(parse(artifacts.get('points/demo.yaml')!)).toMatchObject({
      units: 'mm',
      models: { export: expect.any(Object) },
    })
  })
})
