import { List, Set } from 'immutable'
import { describe, expect, it } from 'vitest'
import { generate } from '../src/controllers/engine'
import { initialEditor } from '../src/controllers/editor'
import { read, type Key } from '../src/models/design'
import {
  constructionTargets,
  lineHeight,
  targetHeight,
  targetWidth,
} from '../src/models/constructionTargets'
import { templates } from '../src/models/templates'
import { keysFrame } from '../src/models/transform'

function rowTargets(...args: Parameters<typeof constructionTargets>) {
  return constructionTargets(...args).filter((target) => target.kind === 'row')
}

const zone = ['points', 'zones', 'matrix']
const config = read(`
points.zones.matrix:
  rows:
    top: {}
    home: {}
    bottom: {}
    skipped.skip: true
  columns:
    first.rows.local: {}
    second: {}
`)
const point = (column: string, row: string, x: number, y: number): Key => ({
  name: column + '_' + row,
  zone: 'matrix',
  column,
  row,
  x,
  y,
  r: 0,
  width: 18,
  height: 14,
  mirrored: false,
})
const board = {
  ...initialEditor.current.board,
  keys: List([
    point('first', 'top', -12, 0),
    point('second', 'top', -22, 18),
    point('first', 'home', 6, 0),
    point('first', 'local', 24, 0),
    { ...point('first', 'bottom', -45, 0), mirrored: true },
  ]),
}
const workspace = { x: 20, y: 30, width: 100, height: 90 }

describe('Canvas row targets', () => {
  it('places declared rows outside the workspace and anchors them at visible originals', () => {
    const targets = rowTargets(board, config, Set(), zone, workspace)
    expect(targets.map(({ path }) => path).toArray()).toEqual([
      [...zone, 'rows', 'home'],
      [...zone, 'rows', 'top'],
    ])
    const top = targets.last()!
    expect(top.x).toBe(-40)
    expect(top.y).toBe(18)
    expect(top.end).toEqual({ x: -31, y: 18 })
  })

  it('uses workspace geometry for the left edge of a rotated board', () => {
    const frame = { x: 0, y: 0, width: 40, height: 70 }
    const center = { x: 10, y: 50 }
    const placement = { frame, center, home: center, angle: 90 }
    const targets = rowTargets(board, config, Set(), zone, workspace, placement)
    const top = targets.find(({ label }) => label === 'top')!
    expect(top.x).toBe(-40)
    expect(top.y).toBeCloseTo(28)
    expect(top.end.x).toBeCloseTo(-15)
    expect(top.end.y).toBeCloseTo(28)
  })

  it('only shows targets at zone focus and omits keys from hidden columns', () => {
    const second = [...zone, 'columns', 'second']
    const hidden = Set([JSON.stringify(second)])
    expect(
      rowTargets(board, config, hidden, ['points'], workspace).isEmpty(),
    ).toBe(true)
    expect(rowTargets(board, config, hidden, second, workspace).isEmpty()).toBe(
      true,
    )
    const top = rowTargets(board, config, hidden, zone, workspace).find(
      ({ label }) => label === 'top',
    )!
    expect(top.end).toEqual({ x: -21, y: 0 })
  })

  it('centers crowded labels around their rows and keeps their starts distinct', () => {
    const crowded = {
      ...board,
      keys: List([
        point('first', 'top', 0, 0),
        point('first', 'home', 0, 0),
        point('first', 'bottom', 0, 3),
      ]),
    }
    const targets = rowTargets(crowded, config, Set(), zone, workspace)
    expect(targets.map(({ y }) => y).toArray()).toEqual([-5.5, 1, 7.5])
    expect(targets.map(({ end }) => end.y).toArray()).toEqual([0, 0, 3])
  })
})

describe('Canvas construction targets', () => {
  it('preserves complete identifiers, prefers separators, and balances long words', () => {
    const examples = [
      ['home', ['home']],
      ['corne_screw_1', ['corne_', 'screw_1']],
      ['north-east-plated', ['north-', 'east-', 'plated']],
      ['longLabel', ['long', 'Label']],
      ['abcdefghijklmnop', ['abcdef', 'ghijk', 'lmnop']],
    ] as const
    const layout = {
      ...board,
      keys: List(
        examples.map(([row], index) => point('first', row, 0, index * 14)),
      ),
    }
    const column = [...zone, 'columns', 'first']
    const labels = constructionTargets(layout, config, Set(), column, workspace)
    examples.forEach(([label, lines]) => {
      const target = labels.find((target) => target.label === label)!
      expect(target.lines.toArray()).toEqual(lines)
      expect(target.lines.join('')).toBe(label)
      expect(target.height).toBe(targetHeight + (lines.length - 1) * lineHeight)
    })
  })

  it('packs different label heights without moving the center of a crowded cluster', () => {
    const layout = {
      ...board,
      keys: List([
        point('first', 'top', 0, 0),
        point('first', 'corne_screw_1', 0, 0),
        point('first', 'abcdefghijklmnop', 0, 0),
      ]),
    }
    const column = [...zone, 'columns', 'first']
    const labels = constructionTargets(layout, config, Set(), column, { x: 0, y: 0, width: 90, height: 190 })
    expect(labels.every(({ side }) => side === 'left')).toBe(true)
    expect(labels.map(({ height }) => height).toArray()).toEqual([5, 8.2, 11.4])
    expect(labels.reduce((sum, { y }) => sum + y, 0)).toBeCloseTo(0)
    labels.rest().forEach((target, index) => {
      const previous = labels.get(index)!
      expect(
        target.y - target.height / 2 - previous.y - previous.height / 2,
      ).toBeCloseTo(1.5)
    })
  })

  it('aligns column label bottoms even when one label wraps', () => {
    const layout = {
      ...board,
      keys: List([
        point('first', 'top', 0, 57),
        point('north-east-plated', 'top', 0, 63),
      ]),
    }
    const labels = constructionTargets(
      layout,
      config,
      Set(),
      zone,
      workspace,
    ).filter(({ kind }) => kind === 'column')
    expect(labels.map(({ y, height }) => y - height / 2).toArray()).toEqual([
      84, 84,
    ])
    expect(labels.last()!.x - labels.first()!.x).toBe(targetWidth + 1.5)
  })

  it('shows only the selectable labels at each construction depth', () => {
    const targets = (focus: (number | string)[]) =>
      constructionTargets(board, config, Set(), focus, workspace)
    expect(
      targets([])
        .map(({ kind, path }) => [kind, path])
        .toArray(),
    ).toEqual([['zone', zone]])
    expect(
      targets(zone)
        .map(({ kind, label }) => [kind, label])
        .toArray(),
    ).toEqual([
      ['row', 'home'],
      ['row', 'top'],
      ['column', 'second'],
      ['column', 'first'],
    ])
    const column = [...zone, 'columns', 'first']
    expect(
      targets(column)
        .map(({ kind, path }) => [kind, path])
        .toArray(),
    ).toEqual([
      ['point', [...column, 'rows', 'top']],
      ['point', [...column, 'rows', 'home']],
      ['point', [...column, 'rows', 'local']],
    ])
    expect(targets([...column, 'rows', 'top']).isEmpty()).toBe(true)
    expect(
      constructionTargets(
        board,
        config,
        Set([JSON.stringify(zone)]),
        [],
        workspace,
      ).isEmpty(),
    ).toBe(true)
  })

  it('connects to the marker of a helper point', () => {
    const helper = { ...point('first', 'home', 5, 10), helper: true }
    const layout = { ...board, keys: List<Key>([helper]) }
    for (const focus of [[], zone, [...zone, 'columns', 'first']]) {
      const targets = constructionTargets(
        layout,
        config,
        Set(),
        focus,
        workspace,
      )
      expect(targets.first()!.end).toEqual({ x: 5, y: 10 })
    }
  })

  it('packs column labels above the workspace and targets the top visible key edge', () => {
    const stacked = {
      ...board,
      keys: List([
        point('first', 'top', 0, 61),
        point('first', 'home', 0, 40),
        point('second', 'top', 0, 52),
      ]),
    }
    const labels = constructionTargets(
      stacked,
      config,
      Set(),
      zone,
      workspace,
    ).filter(({ kind }) => kind === 'column')
    expect(labels.map(({ y }) => y).toArray()).toEqual([86.5, 86.5])
    expect(labels.map(({ end }) => end).toArray()).toEqual([
      { x: 0, y: 68 },
      { x: 0, y: 59 },
    ])
    expect(labels.last()!.x - labels.first()!.x).toBe(targetWidth + 1.5)
  })
})

describe('Nearest construction edges', () => {
  const frame = { x: 0, y: 0, width: 100, height: 100 }
  const directions = [
    ['left', -40, 0],
    ['right', 40, 0],
    ['top', 0, 42],
    ['bottom', 0, -42],
  ] as const

  it('uses all four edges independently for zones and points', () => {
    const keys = List(directions.map(([name, x, y]) => point('first', name, x, y)))
    const zones = keys.map((key) => ({ ...key, zone: key.row }))
    const zoneTargets = constructionTargets({ ...board, keys: zones }, config, Set(), [], frame)
    const pointTargets = constructionTargets({ ...board, keys }, config, Set(), [...zone, 'columns', 'first'], frame)
    for (const targets of [zoneTargets, pointTargets])
      expect(targets.map(({ label, side }) => [label, side]).toArray()).toEqual(
        directions.map(([side]) => [side, side]),
      )
  })

  it('keeps rows horizontal and columns vertical even when another edge is closer', () => {
    const layout = {
      ...board,
      keys: List([
        point('north', 'top', -9, 47),
        point('south', 'home', 9, -47),
      ]),
    }
    const targets = constructionTargets(layout, config, Set(), zone, frame)
    expect(targets.map(({ label, side }) => [label, side]).toArray()).toEqual([
      ['top', 'left'],
      ['home', 'right'],
      ['north', 'top'],
      ['south', 'bottom'],
    ])
    expect(targets.find(({ label }) => label === 'home')?.end).toEqual({ x: 18, y: -47 })
    expect(targets.find(({ label }) => label === 'south')?.end).toEqual({ x: 9, y: -54 })
  })

  it('picks edges from the transformed displayed board and ignores hidden targets', () => {
    const keys = List(directions.map(([name, x, y]) => ({ ...point('first', name, x, y), zone: name })))
    const placement = { frame, center: { x: 15, y: -12 }, home: { x: 15, y: -12 }, angle: 90 }
    const displayed = { ...frame, ...placement.center }
    const hidden = Set([JSON.stringify(['points', 'zones', 'left'])])
    const targets = constructionTargets({ ...board, keys }, config, hidden, [], displayed, placement)
    expect(targets.map(({ label, side }) => [label, side]).toArray()).toEqual([
      ['top', 'left'],
      ['bottom', 'right'],
      ['right', 'top'],
    ])
    const right = targets.find(({ label }) => label === 'right')!
    expect(right.end.x).toBeCloseTo(15)
    expect(right.end.y).toBeCloseTo(37)
  })

  it('leaves room at the corner when adjacent edges are both crowded', () => {
    const tiny = { ...frame, width: 20, height: 20 }
    const keys = List(['left', 'top'].flatMap((side) =>
      Array.from({ length: 8 }, (_, index) => {
        const x = side === 'left' ? -8 : -7
        const y = side === 'left' ? 7 : 8
        return { ...point('first', 'home', x, y), zone: side + index, width: 2, height: 2 }
      }),
    ))
    const labels = constructionTargets({ ...board, keys }, config, Set(), [], tiny)
    expect(labels.filter(({ side }) => side === 'left').size).toBe(8)
    expect(labels.filter(({ side }) => side === 'top').size).toBe(8)
    labels.forEach((first, index) => labels.slice(index + 1).forEach((second) => {
      const x = Math.abs(first.x - second.x)
      const y = Math.abs(first.y - second.y)
      expect(x >= targetWidth || y >= (first.height + second.height) / 2).toBe(true)
    }))
  })
})

it.each([
  ['Willy 50', 'inner'],
  ['Corney Island', 'c6'],
])('assigns the generated zones and points of %s to nearby edges', async (name, column) => {
  const config = read(templates.get(name)!)
  const generated = await generate(config.toJS())
  const keys = List(generated.keys)
  const example = { ...initialEditor.current.board, keys }
  const workspace = keysFrame(keys)!
  const zoneLabels = constructionTargets(example, config, Set(), [], workspace)
  const focus = ['points', 'zones', 'matrix', 'columns', column]
  const pointLabels = constructionTargets(example, config, Set(), focus, workspace)
  const expected = name === 'Willy 50'
    ? { extra: 'right', matrix: 'top', thumb: 'bottom', wheel: 'bottom' }
    : {
        matrix: 'left', corne_screw_3: 'left', corne_screw_1: 'left',
        display: 'right', mcu: 'right', corne_screw_2: 'top',
        corne_screw_4: 'bottom', corne_screw_5: 'bottom', thumbfan: 'bottom',
      }
  expect(Object.fromEntries(zoneLabels.map(({ label, side }) => [label, side]))).toEqual(expected)
  const expectedPoints = name === 'Willy 50'
    ? { bottom: 'right', home: 'right', top: 'top' }
    : { r3: 'right', r2: 'right', r1: 'top' }
  expect(Object.fromEntries(pointLabels.map(({ label, side }) => [label, side]))).toEqual(expectedPoints)
})

it('packs named references and transforms outside the Choc keyboard with the other labels', async () => {
  const config = read(templates.get('Choc V1')!)
  const generated = await generate(config.toJS())
  const keys = List(generated.keys)
  const frame = keysFrame(keys)!
  const example = { ...initialEditor.current.board, keys }
  const steps = List(generated.construction)
  for (const focus of [[], ['points', 'zones', 'fingers']]) {
    const labels = constructionTargets(example, config, Set(), focus, frame, undefined, steps)
    const references = labels.filter(target => !!target.reference)
    expect(references.map(target => target.lines.join('')).toSet()).toEqual(Set(['fingers_index_home', 'shift']))
    references.forEach(target => {
      const outsideX = Math.abs(target.x - frame.x) >= (frame.width + targetWidth) / 2
      const outsideY = Math.abs(target.y - frame.y) >= (frame.height + target.height) / 2
      expect(outsideX || outsideY).toBe(true)
      labels.filter(other => other !== target).forEach(other => {
        const dx = Math.abs(target.x - other.x)
        const dy = Math.abs(target.y - other.y)
        expect(dx >= targetWidth || dy >= (target.height + other.height) / 2).toBe(true)
      })
    })
  }
})
