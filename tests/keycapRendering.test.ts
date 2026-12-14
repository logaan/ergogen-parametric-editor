import { expect, it } from 'vitest'
import { generate } from '../src/controllers/engine'
import { print, read } from '../src/models/design'
import { transformKey } from '../src/models/edit'
import { templates } from '../src/models/templates'

const example = (name: string) => read(templates.get(name)!)

it.each(['Tiny20', 'Plank', 'A. Dux'])(
  'uses declared switch keycap sizes on %s',
  async (name) => {
    const { keys } = await generate(example(name).toJS())
    expect(keys.length).toBeGreaterThan(0)
    for (const key of keys)
      expect(key).toMatchObject({ width: 17.5, height: 16.5 })
  },
)

it('leaves a half millimetre gap on Tiny20 and retains an explicit resize per axis', async () => {
  const config = example('Tiny20')
  const before = print(config)
  const { keys } = await generate(config.toJS())
  const home = keys.find((key) => key.name === 'matrix_middle_home')!
  const bottom = keys.find((key) => key.name === 'matrix_middle_bottom')!
  expect(
    Math.hypot(home.x - bottom.x, home.y - bottom.y) - home.height,
  ).toBeCloseTo(0.5)
  expect(print(config)).toEqual(before)
  const changed = transformKey(config, home, { width: 18 })
  const output = await generate(changed.toJS())
  expect(output.keys.find((key) => key.name === home.name)).toMatchObject({
    width: 18,
    height: 16.5,
  })
  expect(output.keys.find((key) => key.name === bottom.name)).toEqual(bottom)
})

it('uses the actual Corney Island keycap outline, leaving tags alone without that outline', async () => {
  const config = example('Corney Island')
  const thumb = (key: { name: string }) => key.name === 'thumbfan_c6_r0'
  const board = await generate(config.toJS())
  expect(board.keys.find(thumb)).toMatchObject({ width: 27, height: 18 })
  expect(
    board.keys
      .filter((key) => key.zone === 'matrix')
      .every((key) => key.width === 18 && key.height === 18),
  ).toBe(true)
  const points = await generate({ points: config.toJS().points })
  expect(points.keys.find(thumb)).toMatchObject({ width: 18, height: 18 })
})
