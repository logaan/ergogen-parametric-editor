declare module 'ergogen/src/point.js' {
  export default class Point {
    constructor(
      x?: number,
      y?: number,
      r?: number,
      meta?: Record<string, unknown>,
    )
    x: number
    y: number
    r: number
    meta: Record<string, unknown>
    clone(): Point
    position(model: import('makerjs').IModel): import('makerjs').IModel
  }
}

declare module 'ergogen/src/anchor.js' {
  import Point from 'ergogen/src/point.js'
  type Points = Record<string, Point>
  export function parse(
    value: unknown,
    name: string,
    points: Points,
    start?: Point,
    mirror?: boolean,
  ): (units: Record<string, number>) => Point
}

declare module 'ergogen/src/filter.js' {
  import Point from 'ergogen/src/point.js'
  export function parse(
    value: unknown,
    name: string,
    points: Record<string, Point>,
    units: Record<string, number>,
    asym: string,
  ): Point[]
}

declare module 'ergogen/src/assert.js' {
  export function type(value: unknown): (units: Record<string, number>) => string
  export function mathnum(
    value: unknown,
  ): (units: Record<string, number>) => number
  export function asym(value: unknown, field: string): string
  export function trbl(
    value: unknown,
    field: string,
  ): (units: Record<string, number>) => [number, number, number, number]
}

declare module 'ergogen/src/outlines.js' {
  import Point from 'ergogen/src/point.js'
  import type { IMeasure, IModel } from 'makerjs'
  type Units = Record<string, number>
  type Shape = (position: Point) => [IModel, IMeasure]
  export const _whats: Record<
    string,
    (
      part: object,
      name: string,
      points: Record<string, Point>,
      outlines: Record<string, IModel>,
      units: Units,
    ) => [Shape, Units]
  >
}

declare module 'ergogen/src/svg.js' {
  const svg: {
    extract(text: string, name: string): string[]
    outline(paths: string[]): (
      parameters: object,
      name: string,
      points: object,
      outlines: object,
      units: object,
    ) => unknown
  }
  export default svg
}
