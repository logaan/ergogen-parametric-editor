declare module 'ergogen/src/pcbs.js' {
  export const _footprint: (
    points: Record<string, import('./pcbEngine').EnginePoint>,
    indexNet: (name: string) => number,
    indexComponent: (name: string) => string,
    units: Record<string, number>,
    options: { references: boolean },
  ) => (config: { what: string, params?: object }, name: string, point: import('./pcbEngine').EnginePoint) => string
}
