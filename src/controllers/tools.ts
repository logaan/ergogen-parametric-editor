import { List, OrderedMap, Record } from 'immutable'
import type { Board, Config } from '../models/design'
import type { Path } from '../models/tree'
import type { PathDraft } from '../models/outlinePath'
export type { Path }

export const makeTool = Record({
  path: [] as Path,
  focus: [] as Path,
  selection: List<Path>(),
  marquee: undefined as unknown,
  action: '',
  pointFields: OrderedMap<string, string>(),
  edits: null as Config | null,
  instance: 0,
  pcbLayer: 'all',
  drag: undefined as unknown,
  vertices: List<{ x: number; y: number }>(),
  pathDraft: undefined as PathDraft | undefined,
  pathPoint: undefined as number | undefined,
  reference: undefined as import('../models/references').ReferenceTarget | undefined,
  anchorPick: null as Path | null,
  error: '',
})
export type Tool = ReturnType<typeof makeTool>
export type ToolProps = {
  freezeFrame?: () => void
  settings?: import('../models/grid').SnapGrid
  config: Config
  pendingFields?: Config
  board: Board
  path: Path
  tool: Tool
  setTool: (tool: Tool) => void
  commit: (config: Config, path: Path, kind?: 'fields' | 'rename') => void
  choose: (path: Path) => void
}
