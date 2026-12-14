import { List, Range } from 'immutable'

const separator = /[\s\p{P}]/u

function breakPreference(characters: string[], end: number) {
  const before = characters[end - 1]
  const after = characters[end]
  if (separator.test(before)) return 0
  if (separator.test(after) || (/\p{Ll}/u.test(before) && /\p{Lu}/u.test(after)))
    return 1
  return 2
}

function lineLength(characters: string[], start: number, width: number) {
  const remaining = characters.length - start
  if (remaining <= width) return remaining
  const lines = Math.ceil(remaining / width)
  const minimum = remaining - (lines - 1) * width
  const balanced = Math.ceil(remaining / lines)
  return Range(minimum, width + 1).minBy(
    (length) =>
      breakPreference(characters, start + length) * width +
      Math.abs(length - balanced),
  )!
}

export function wrapLabel(label: string, width: number) {
  const characters = Array.from(label)
  return Range(0, Math.ceil(characters.length / width)).reduce(
    ({ start, lines }) => {
      const end = start + lineLength(characters, start, width)
      return {
        start: end,
        lines: lines.push(characters.slice(start, end).join('')),
      }
    },
    { start: 0, lines: List<string>() },
  ).lines
}
