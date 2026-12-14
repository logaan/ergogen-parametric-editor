import { read } from '../src/models/design'
import { createKey } from '../src/models/points'

export function startingBoard(source: string) {
  const config = read(source)
  return createKey(config, ['points'])?.config ?? config
}
