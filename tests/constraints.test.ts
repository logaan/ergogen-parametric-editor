import engine from 'ergogen'
import { describe, expect, it } from 'vitest'
import { constrain } from '../src/controllers/constraints'
import { read, type Config, type Key } from '../src/models/design'
import { transformKey } from '../src/models/edit'
import { rotation } from '../src/models/points'

async function generated(config: object) {
  return (await engine.process(config, { debug: true })).points
}

async function candidates(config: Config, names: string[]) {
  const board = await generated(config.toJS())
  const keys: Key[] = names.map(name => {
    const { x, y, r, meta } = board[name]
    return {
      name, x, y, r,
      zone: meta.zone.name, column: meta.col.name, row: meta.row,
      width: meta.width, height: meta.height, mirrored: !!meta.mirrored,
    }
  })
  const targets = keys.map(key => {
    const target = rotation(key, 24)
    return { name: key.name, x: target.x + 7, y: target.y - 3, r: key.r + 24 }
  })
  const edited = keys.reduce((next, key, index) => transformKey(next, key, targets[index]), config)
  return { edited: edited.toJS(), targets }
}

async function verify(config: object, targets: Awaited<ReturnType<typeof candidates>>['targets']) {
  const corrected = await constrain(config, targets)
  const points = await generated(corrected)
  for (const target of targets) {
    const actual = points[target.name]
    expect(actual.x).toBeCloseTo(target.x, 3)
    expect(actual.y).toBeCloseTo(target.y, 3)
    expect(actual.r).toBeCloseTo(target.r, 3)
  }
  return { corrected, points }
}

describe('point positioning through zone anchors', () => {
  it('corrects a chain of selected zones through global and local rotations', async () => {
    const config = read(`
points:
  rotate: 17
  zones:
    first.anchor.shift: [4, 8]
    second:
      anchor: {ref: first, shift: [19, 4], rotate: 8}
      rotate: 9
    third:
      anchor: {ref: second, shift: [21, -3]}
      rotate: -5
    independent.anchor.shift: [90, 30]
`)
    const before = await generated(config.toJS())
    const { edited, targets } = await candidates(config, ['first', 'second', 'third'])
    expect((await generated(edited)).third.x).not.toBeCloseTo(targets[2].x, 3)
    const { corrected, points } = await verify(edited, targets)
    expect(points.independent.x).toBeCloseTo(before.independent.x, 5)
    expect(points.independent.y).toBeCloseTo(before.independent.y, 5)
    expect(corrected).toMatchObject({ points: { zones: { second: { anchor: { ref: 'first' } } } } })
  })

  it('resolves skipped anchor references and inheritance through the stock engine', async () => {
    const config = read(`
anchorTemplate:
  ref: hidden
  shift: [0, pitch]
variables:
  pitch: u + 1
points:
  zones:
    first: {}
    hidden:
      anchor: {ref: first, shift: [pitch, 0]}
      key.skip: true
    last.anchor.$extends: anchorTemplate
`)
    const { edited, targets } = await candidates(config, ['first', 'last'])
    const { points, corrected } = await verify(edited, targets)
    expect(points.hidden).toBeUndefined()
    expect(corrected).toMatchObject({ anchorTemplate: { ref: 'hidden' }, variables: { pitch: 'u + 1' } })
  })

  it('returns matching configurations without rewriting them', async () => {
    const config = { points: { zones: { first: {} } } }
    await expect(constrain(config, [{ name: 'first', x: 0, y: 0, r: 0 }])).resolves.toBe(config)
  })

  it('rejects targets absent from the rendered layout', async () => {
    const config = { points: { zones: { first: {}, hidden: { key: { skip: true } } } } }
    await expect(constrain(config, [{ name: 'hidden', x: 0, y: 0, r: 0 }])).rejects.toThrow('hidden')
  })
})
