import { OrderedMap } from 'immutable'

const sources = import.meta.glob<string>('../templates/*.yaml', {
  eager: true,
  query: '?raw',
  import: 'default',
})
export const templates = OrderedMap(
  Object.entries(sources).map(
    ([file, source]) =>
      [file.slice(file.lastIndexOf('/') + 1, -5), source] as const,
  ),
)
