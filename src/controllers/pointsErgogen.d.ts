declare module 'ergogen/src/points.js' {
  type Point = import('./pointsEngine').StockPoint
  export const parse: (config: unknown, units: Record<string, number>) => Record<string, Point>
  export const _parse_axis: (
    config: unknown,
    name: string,
    points: Record<string, Point>,
    units: Record<string, number>,
  ) => number | undefined
}

declare module 'ergogen/src/assert.js' {
  export const mathnum: (value: unknown) => (units: Record<string, number>) => number
}
