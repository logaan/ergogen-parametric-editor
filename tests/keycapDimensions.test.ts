import engine from 'ergogen'
import { describe, expect, it } from 'vitest'
import type { Key } from '../src/models/design'
import { keycapDimensions } from '../src/models/keycapDimensions'

const key: Key = {
  name: 'matrix_main_home',
  zone: 'matrix',
  column: 'main',
  row: 'home',
  x: 0,
  y: 0,
  r: 0,
  width: 18,
  height: 18,
  mirrored: false,
}

const footprint = { width: 17.5, height: 16.5 }

describe('Keycap dimensions', () => {
  it('falls back independently from footprint to stock dimensions', () => {
    expect(keycapDimensions({}, key, footprint)).toEqual(footprint)
    expect(keycapDimensions({}, key, { height: 16.5 })).toEqual({
      width: 18,
      height: 16.5,
    })
  })

  it.each([
    { key: { width: 18 } },
    { zones: { matrix: { key: { width: 18 } } } },
    { zones: { matrix: { columns: { main: { key: { width: 18 } } } } } },
    { zones: { matrix: { rows: { home: { width: 18 } } } } },
    {
      zones: {
        matrix: { columns: { main: { rows: { home: { width: 18 } } } } },
      },
    },
  ])('honors declared point dimensions at every scope (%j)', (points) => {
    expect(keycapDimensions({ points }, key, footprint)).toEqual({
      width: 18,
      height: 16.5,
    })
  })

  it('uses dimension defaults declared in units and variables', () => {
    const canonical = {
      units: { $default_width: 'u-1' },
      variables: { $default_height: 'u-1' },
    }
    expect(keycapDimensions(canonical, key, footprint)).toEqual({
      width: 18,
      height: 18,
    })
  })

  it('uses canonical dimensions from inherited and dotted configuration', async () => {
    const result = await engine.process(
      {
        presets: { key: { width: 'u-1' } },
        'points.zones.matrix.columns.main.rows.home': {
          $extends: 'presets.key',
        },
      },
      { debug: true },
    )
    const { width, height } = result.points[key.name].meta
    expect(
      keycapDimensions(result.canonical, { ...key, width, height }, footprint),
    ).toEqual({
      width: 18,
      height: 16.5,
    })
  })

  it('uses declared mirror dimensions only on the reflected key', () => {
    const canonical = {
      points: {
        key: { width: 18, mirror: { height: 'u-1' } },
        zones: { matrix: { key: { mirror: { width: 19 } } } },
      },
    }
    expect(keycapDimensions(canonical, key, footprint)).toEqual({
      width: 18,
      height: 16.5,
    })
    expect(
      keycapDimensions(
        canonical,
        { ...key, width: 19, mirrored: true },
        footprint,
      ),
    ).toEqual({
      width: 19,
      height: 18,
    })
  })

  it('respects inherited nulls and removed mirror settings', () => {
    const canonical = {
      points: {
        key: { width: 18, mirror: { height: 18 } },
        zones: { matrix: { key: { width: null, mirror: '$unset' } } },
      },
    }
    expect(
      keycapDimensions(canonical, { ...key, mirrored: true }, footprint),
    ).toEqual({
      width: 18,
      height: 16.5,
    })
  })
})
