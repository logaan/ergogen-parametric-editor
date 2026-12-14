import type { SelectionMode } from '../models/marquee'
import type { Viewport } from './canvas'

export function selectionMode(event: Pick<MouseEvent, 'altKey' | 'shiftKey'>): SelectionMode {
  if (event.altKey) return 'remove'
  return event.shiftKey ? 'add' : 'replace'
}

export function selectionPointer(event: Pick<PointerEvent, 'button'>, viewport: Viewport) {
  return event.button === 0 && viewport.mode !== 'pan'
}

export const transformHandles =
  '[data-points-handle],[data-handle-key],[data-shape-handle],[data-rotate-footprint]'
