declare module 'ergogen' {
  type Point = {
    clone(): Point
    x: number
    y: number
    r: number
    meta: {
      zone: { name: string }
      col: { name: string }
      row: string
      key_net?: unknown
      mirrored?: boolean
      tags?: unknown
      width: number
      height: number
    }
  }
  type Drawing = {
    yaml: import('makerjs').IModel
    dxf: string
    svg: string
  }
  const engine: {
    inject(type: 'footprint' | 'outline' | 'template', name: string, value: unknown): void
    process(
      config: object,
      options: { debug: true; svg?: boolean },
    ): Promise<{
      canonical: Record<string, unknown>
      units: Record<string, number>
      points: Record<string, Point>
      demo: Drawing
      outlines: Record<string, Drawing>
      pcbs: Record<string, string>
      cases: Record<string, { jscad: string }>
    }>
  }
  export default engine
}
