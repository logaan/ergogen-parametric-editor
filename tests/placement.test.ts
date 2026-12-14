import { List } from 'immutable'
import { describe, expect, it, vi } from 'vitest'
import { previewPlacements } from '../src/controllers/placementPreviewEngine'
import { editorHandlers, initialEditor, type Editor } from '../src/controllers/editor'
import { propertiesHandlers } from '../src/controllers/properties'
import { affectedAxes, withAffectedAxes, anchorKind, anchorParts, swapPart, withAnchorKind } from '../src/models/anchors'
import { read } from '../src/models/design'
import { matchFrom, matchText, placementKind } from '../src/models/placement'
import { ordered } from '../src/models/tree'

const declarations = `
points:
  zones:
    matrix:
      columns:
        a:
          key: { role: PRIMARY, tags: [mount] }
        b:
          key: { role: primary, tags: [skip] }
        c:
          key: { role: aux }
        d:
          key: { role: queued }
      rows: { home: {} }
`
const rule = 'meta.role,meta.tags ~ -/primary/i'

describe('Ergogen placement composition', () => {
  it('preserves negation, field paths, pattern and flags', () => {
    expect(matchFrom(rule)).toEqual({
      fields: 'meta.role,meta.tags',
      regex: true,
      negative: true,
      flags: 'i',
      value: 'primary',
    })
    expect(matchText(matchFrom(rule))).toBe(rule)
    expect(matchText({ ...matchFrom('mount'), negative: true })).toBe('-mount')
    expect(placementKind(ordered([[rule]]))).toBe('group')
    expect(placementKind(ordered([[{ ref: 'a' }]]))).toBe('anchor')
  })

  it('matches stock nested OR, AND and OR levels and lists point metadata', () => {
    const config = read(declarations + `
outlines:
  profile:
    face:
      what: rectangle
      size: 10
      where:
        - ['meta.role ~ /primary/i', 'meta.tags ~ -skip']
        - ['meta.role ~ aux', [matrix_c_home, matrix_z_home]]
pcbs:
  circuit:
    footprints:
      switch:
        what: choc
        where: ['meta.role ~ queued']
`)
    const selected = previewPlacements({ config: config.toJS(), path: ['outlines', 'profile', 'face'] })
    expect(selected.error).toBe('')
    expect(selected.positions.map(({ name }) => name)).toEqual(['matrix_a_home', 'matrix_c_home'])
    expect(selected.fields).toEqual(expect.arrayContaining(['meta.name', 'meta.role', 'meta.tags']))
    const pcb = previewPlacements({ config: config.toJS(), path: ['pcbs', 'circuit', 'footprints', 'switch'] })
    expect(pcb.positions.map(({ name }) => name)).toEqual(['matrix_d_home'])
  })

  it('uses resolved inherited placement and shape-specific units', () => {
    const config = read(declarations + `
outlines:
  _reference:
    basis:
      what: rectangle
      size: [8, 14]
      where:
        shift: [sx, sy]
  face:
    basis:
      $extends: outlines._reference.basis
`)
    const result = previewPlacements({ config: config.toJS(), path: ['outlines', 'face', 'basis'] })
    expect(result.error).toBe('')
    expect(result.positions).toEqual([{ x: 8, y: 14, r: 0, name: undefined }])
  })

  it('reports malformed regex while keeping metadata field choices', () => {
    const config = read(declarations + `
outlines.profile.face:
  where: 'meta.role ~ /[invalid/i'
`)
    const result = previewPlacements({ config: config.toJS(), path: ['outlines', 'profile', 'face'] })
    expect(result.error).toContain('Invalid regex')
    expect(result.positions).toEqual([])
    expect(result.fields).toContain('meta.role')
  })

  it('resolves an average and sequences an intersection with a displacement', () => {
    const config = read(`
points:
  zones:
    upright:
      anchor: { shift: [0, 2] }
    horizontal:
      anchor: { shift: [5, 4], rotate: 90 }
outlines:
  test:
    mean:
      where:
        aggregate:
          method: average
          parts: [upright, horizontal]
    corner:
      where:
        - aggregate:
            method: intersect
            parts: [upright, horizontal]
        - shift: [2, 3]
`).toJS()
    const average = previewPlacements({ config, path: ['outlines', 'test', 'mean'] })
    expect(average.positions[0]).toMatchObject({ x: 2.5, y: 3, r: 45 })
    const corner = previewPlacements({ config, path: ['outlines', 'test', 'corner'] })
    expect(corner.positions[0].x).toBeCloseTo(2)
    expect(corner.positions[0].y).toBeCloseTo(7)
  })

  it('converts a reference without losing it and reorders a sequence', () => {
    const base = ordered({ ref: 'upright', rotate: 15 })
    const sequence = withAnchorKind(base, 'sequence', List(['upright', 'horizontal']))
    expect(anchorKind(sequence)).toBe('sequence')
    const parts = anchorParts(sequence).push(ordered({ shift: [2, 3] }))
    expect(swapPart(parts, 1, -1).toJS()).toEqual([
      { shift: [2, 3] },
      { ref: 'upright', rotate: 15 },
    ])
    const intersection = withAnchorKind(base, 'intersect', List(['upright', 'horizontal']))
    expect(anchorKind(intersection)).toBe('intersect')
    expect(intersection).toEqual(ordered({
      rotate: 15,
      aggregate: { method: 'intersect', parts: [{ ref: 'upright' }, { ref: 'horizontal' }] },
    }))
  })

  it('retains a shorthand anchor reference when changing its offset', () => {
    const path = ['outlines', 'test', 'corner']
    const anchor = [...path, 'adjust']
    let editor = initialEditor
      .set('current', { ...initialEditor.current, config: read('outlines.test.corner.adjust: upright') })
      .set('tool', initialEditor.tool.set('path', path))
    const update = (action: Editor | ((previous: Editor) => Editor)) => {
      editor = typeof action === 'function' ? action(editor) : action
    }
    const handlers = propertiesHandlers(editorHandlers(editor, update, vi.fn()).tools)
    handlers.anchors.onShift({
      currentTarget: { dataset: { path: JSON.stringify(anchor), axis: '0' }, value: '2u' },
    } as unknown as Parameters<typeof handlers.anchors.onShift>[0])
    expect(editor.tool.edits?.getIn(anchor)).toEqual(ordered({ ref: 'upright', shift: ['2u', 0] }))
  })
})

it('changes affected polygon axes while retaining the reference and shift', () => {
  const point = ordered({ ref: 'a', shift: ['u/2', 0] })
  const next = withAffectedAxes(point, 'y')
  expect(affectedAxes(next)).toBe('y')
  expect(next.get('affect')).toEqual(List(['y']))
  expect(withAffectedAxes(next, 'xyr')).toEqual(point)
})
