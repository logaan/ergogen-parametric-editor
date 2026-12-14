import type { CasePart, Triplet } from './shapes'

export type SolidBounds = readonly [Triplet, Triplet]

export type CaseMesh = Readonly<{
  vertices: Float32Array
  bounds: SolidBounds
}>

export type CaseSolid = Readonly<{
  name: string
  mesh?: CaseMesh
  error?: string
}>

export type CaseOperand = Readonly<{
  mesh: CaseMesh
  pivot: Triplet
}>

export type CasePreviewResult = Readonly<{
  solid: CaseSolid
  operands: readonly (readonly [CasePart['path'], CaseOperand])[]
}>
