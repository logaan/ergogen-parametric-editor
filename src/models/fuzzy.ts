export function normalize(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
}

export function score(needle: string, text: string) {
  if (needle === text) return 0
  if (text.startsWith(needle)) return 1
  const substring = text.indexOf(needle)
  if (substring >= 0) return 2 + substring / 100
  let cursor = -1
  let gaps = 0
  for (const character of needle) {
    const next = text.indexOf(character, cursor + 1)
    if (next < 0) return Infinity
    gaps += next - cursor - 1
    cursor = next
  }
  return 4 + gaps / 100
}
