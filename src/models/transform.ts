import type { List } from 'immutable'
import type { Key } from './design'

export type Vector = Readonly<{ x: number, y: number }>
export type Frame = Readonly<Vector & { width: number, height: number }>
export type GeometryChange = Partial<Pick<Key, 'x' | 'y' | 'r' | 'width' | 'height'>>

export const corners = {
  northwest: { x: -1, y: 1 },
  northeast: { x: 1, y: 1 },
  southwest: { x: -1, y: -1 },
  southeast: { x: 1, y: -1 },
} as const

export type Corner = keyof typeof corners

function rotate(vector: Vector, degrees: number): Vector {
  const angle = degrees * Math.PI / 180
  const cosine = Math.cos(angle)
  const sine = Math.sin(angle)
  return {
    x: vector.x * cosine - vector.y * sine,
    y: vector.x * sine + vector.y * cosine,
  }
}

export function moveKey(key: Key, delta: Vector): GeometryChange {
  return { x: key.x + delta.x, y: key.y + delta.y }
}

export function rotateKey(key: Key, start: Vector, end: Vector): GeometryChange {
  const startAngle = Math.atan2(start.y - key.y, start.x - key.x)
  const endAngle = Math.atan2(end.y - key.y, end.x - key.x)
  const degrees = (endAngle - startAngle) * 180 / Math.PI
  return { r: key.r + ((degrees + 540) % 360 - 180) }
}

export function resizeKey(key: Key, delta: Vector, corner: Corner): GeometryChange {
  const sign = corners[corner]
  const local = rotate(delta, -key.r)
  const width = Math.max(Math.min(key.width, 2), key.width + local.x * sign.x)
  const height = Math.max(Math.min(key.height, 2), key.height + local.y * sign.y)
  const centerShift = rotate({
    x: (width - key.width) * sign.x / 2,
    y: (height - key.height) * sign.y / 2,
  }, key.r)
  return { ...moveKey(key, centerShift), width, height }
}

export function keyFrame(key: Key): Frame {
  const halfWidth = rotate({ x: key.width, y: 0 }, key.r)
  const halfHeight = rotate({ x: 0, y: key.height }, key.r)
  return {
    x: key.x,
    y: key.y,
    width: Math.abs(halfWidth.x) + Math.abs(halfHeight.x),
    height: Math.abs(halfWidth.y) + Math.abs(halfHeight.y),
  }
}

export function mergeFrames(first: Frame, second: Frame): Frame {
  const left = Math.min(first.x - first.width / 2, second.x - second.width / 2)
  const right = Math.max(first.x + first.width / 2, second.x + second.width / 2)
  const bottom = Math.min(first.y - first.height / 2, second.y - second.height / 2)
  const top = Math.max(first.y + first.height / 2, second.y + second.height / 2)
  return { x: (left + right) / 2, y: (bottom + top) / 2, width: right - left, height: top - bottom }
}

export function keysFrame(keys: List<Key>): Frame | undefined {
  return keys.reduce<Frame | undefined>((frame, key) => {
    const bounds = keyFrame(key)
    return frame ? mergeFrames(frame, bounds) : bounds
  }, undefined)
}

export function padFrame(frame?: Frame): Frame {
  if (!frame) return { x: 0, y: 0, width: 100, height: 100 }
  return {
    ...frame,
    width: Math.max(52, frame.width + Math.max(42, frame.width * 0.24)),
    height: Math.max(52, frame.height + Math.max(34, frame.height * 0.32)),
  }
}

export function coverZoom(
  frame: Frame,
  content: Frame,
  viewport: Pick<Frame, 'width' | 'height'>,
) {
  const contained = Math.min(viewport.width / frame.width, viewport.height / frame.height)
  const covered = Math.max(viewport.width / content.width, viewport.height / content.height)
  const zoom = covered / contained
  return Number.isFinite(zoom) && zoom > 0 ? zoom : 1
}

export function viewFrame(frame: Frame, offset: Vector, zoom: number): Frame {
  return {
    x: frame.x + offset.x,
    y: frame.y + offset.y,
    width: frame.width / zoom,
    height: frame.height / zoom,
  }
}
