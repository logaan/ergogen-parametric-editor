import type { Vector } from '../models/transform'

export type ScreenInverse = Readonly<
  Pick<DOMMatrix, 'a' | 'b' | 'c' | 'd' | 'e' | 'f'>
>

export function activeBoard(svg: SVGSVGElement) {
  return (
    svg.querySelector?.<SVGGraphicsElement>(
      '.canvas-board[data-active-board]',
    ) ?? svg
  )
}

export function boardMatrix(svg?: SVGSVGElement | null) {
  if (!svg) return
  const board = activeBoard(svg)
  const matrix = board.getScreenCTM()
  return matrix ?? (board === svg ? matrix : svg.getScreenCTM())
}

export function worldPoint(
  { a, b, c, d, e, f }: ScreenInverse,
  clientX: number,
  clientY: number,
): Vector | undefined {
  const x = a * clientX + c * clientY + e
  const y = b * clientX + d * clientY + f
  if (!Number.isFinite(x) || !Number.isFinite(y)) return
  return { x, y: -y }
}

export function boardPointer(
  svg: SVGSVGElement | null,
  clientX: number,
  clientY: number,
) {
  const matrix = boardMatrix(svg)
  if (!matrix) return
  const scale = Math.hypot(matrix.a, matrix.b)
  if (!scale) return
  const position = worldPoint(matrix.inverse(), clientX, clientY)
  if (position) return { position, scale }
}
