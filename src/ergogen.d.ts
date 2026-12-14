declare module 'ergogen' {
  type Point = {
    x: number
    y: number
    r: number
    meta: {
      zone: { name: string }
      col: { name: string }
      row: string
      mirrored?: boolean
      width: number
      height: number
    }
  }
  const engine: {
    inject(type: 'footprint', name: string, value: unknown): void
    process(
      config: object,
      options: { debug: true },
    ): Promise<{
      points: Record<string, Point>
      outlines: Record<string, { yaml: import('makerjs').IModel }>
      pcbs: Record<string, string>
      cases: Record<string, { jscad: string }>
    }>
  }
  export default engine
}
