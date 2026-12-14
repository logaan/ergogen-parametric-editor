import { drawingOutline } from '../models/outlinePath'
import { visibleHits } from '../models/visibility'
import { List, Set } from 'immutable'
import type { Dispatch, MouseEvent, SetStateAction } from 'react'
import { type Action } from './commands'
import { copyMany, cutMany, pasteMany, type Clip } from '../models/clipboard'
import {
  create,
  previousGroups,
  workspacePath,
  workspaces,
  type Workspace,
} from '../models/objects'
import { ascend, projectSelection } from '../models/hierarchy'
import { allItems } from '../models/selection'
import { increment, directions } from '../models/nudge'
import { selectionAxes } from '../models/axes'
import { keyboardPath, layerSelection } from '../models/layerTree'
import { creationZone, groupKeys } from '../models/points'
import { snappedStep } from '../models/grid'
import { add, rotate } from '../models/shapes'
import { addedFootprintLabel, addedFootprints, isFootprintPath } from '../models/pcb'
import { libraryOutlines, outlineParts, stockFootprints } from '../models/catalog'
import { pointActions, type pointsHandlers } from './points'
import type { shapeHandlers } from './shapes'
import { canPlaceFootprint, type pcbHandlers } from './pcb'
import type { editorHandlers, Editor } from './editor'
import type { canvasHandlers } from './canvas'
import { isKeyDefaults, supportsPointTools, type Path } from '../models/tree'
import type { Vector } from '../models/transform'
import type { Config } from '../models/design'
import { fileSupportError } from './files'

type Bound = Action & { run: () => void }
export const workspaceShortcuts: Readonly<
  Record<Exclude<Workspace, 'keys'> | 'keyboard', string>
> = {
  keyboard: 'K',
  points: 'P',
  outlines: 'O',
  pcbs: 'B',
  cases: 'C',
  units: 'U',
  meta: 'M',
}
export const flipShortcut = 'Shift+F'
export const transparencyShortcut = 'Shift+T'
export const shortcutAliases: Readonly<Record<string, string>> = {
  'Mod+Y': 'Mod+Shift+Z',
  F: 'Mod+0',
  '+': 'Mod++',
  '=': 'Mod++',
  'Mod+=': 'Mod++',
  '-': 'Mod+-',
  'Mod+_': 'Mod+-',
  Backspace: 'Delete',
  '{': 'Shift+[',
  '}': 'Shift+]',
}
const keyboardTurns = [['[', 1], [']', -1], ['Shift+[', 15], ['Shift+]', -15]] as const
export const keyboardRotationShortcuts = keyboardTurns.map(([shortcut]) => shortcut)
type Inputs = {
  hidden?: Set<string>
  activePath?: Path
  state: Editor
  handlers: ReturnType<typeof editorHandlers>
  canvas: ReturnType<typeof canvasHandlers>
  points: ReturnType<typeof pointsHandlers>
  shapes: ReturnType<typeof shapeHandlers>
  pcb: ReturnType<typeof pcbHandlers>
  clips: List<Clip>
  setClips: Dispatch<SetStateAction<List<Clip>>>
  pages: Pick<
    ReturnType<typeof import('./navigation').navigation>,
    'search' | 'help' | 'onHome' | 'onOpen' | 'outputs'
  >
  toggleVisibilityDrawer?: () => void
  closeVisibilityDrawer?: () => void
  toggleLayers: () => void
  layersVisible?: boolean
  toggleDetails?: () => void
  detailsVisible?: boolean
  onShowProperties?: () => void
  gridControls?: { toggleSnap: () => void; toggleControls: () => void }
  exitKeyboard?: () => void
  keyboard?: {
    move: (delta: Vector) => void
    rotate: (degrees: number) => void
    reset: () => void
  }
  dirty: boolean
}

function bind(group: string) {
  return (
    id: string,
    label: string,
    shortcut: string | undefined,
    run: () => void,
    disabled = false,
  ): Bound => ({ id, label, shortcut, run, disabled, group })
}

function clipboardActions({
  handlers,
  clips,
  setClips,
  dirty,
  keyboard,
  hidden = Set<string>(),
}: Inputs) {
  const { tool, config, board, path } = handlers.tools
  const { selection } = tool
  const action = bind('Selection')
  const root = !!keyboard || path[0] === 'keyboard'
  const unavailable =
    !selection.size ||
    dirty ||
    root ||
    ['units', 'meta'].includes(String(path[0]))
  function all() {
    const paths = visibleHits(board, allItems(config, board, path), hidden)
    const points = path[0] === 'points' || !path.length
    handlers.selectMany(
      points
        ? projectSelection(
            board,
            !path.length,
            tool.focus,
            selection,
            paths,
            'replace',
          )
        : paths,
    )
  }
  function copy() {
    if (path.length) return copyMany(config, board, selection)
    const groups = layerSelection(board, selection, tool.focus).filter(
      (p) => p.length < 7,
    )
    const groupedNames = groups
      .flatMap((p) => groupKeys(board, p).map((key) => key.name))
      .toSet()
    const individual = selection.filter(
      (p) => p[0] === 'keys' && !groupedNames.has(String(p[1])),
    )
    return copyMany(config, board, groups.concat(individual))
  }
  function remove(cut: boolean) {
    const selected = copy()
    const result = cutMany(config, selected)
    if (cut) setClips(selected)
    const parent = isKeyDefaults(path)
      ? path.slice(0, -1)
      : path.slice(0, path[0] === 'points' ? 3 : 2)
    const next = result.config.hasIn(parent)
      ? parent
      : workspacePath(result.config, (path[0] ?? 'keys') as Workspace)
    handlers.change(result.config, next, List<Path>())
  }
  function paste() {
    const result = pasteMany(config, clips, board)
    const keepKeys =
      !path.length &&
      result.selection.every(
        (p) =>
          p[0] === 'keys' ||
          (p[0] === 'points' &&
            p[1] === 'zones' &&
            p.length >= 3 &&
            p[3] !== 'rows'),
      )
    handlers.change(
      result.config,
      keepKeys ? [] : result.path,
      result.selection,
      'selected' in result ? result.selected : undefined,
    )
  }
  return [
    action('all', 'Select all', 'Mod+A', all, root),
    action(
      'copy',
      'Copy selection',
      'Mod+C',
      () => setClips(copy()),
      unavailable,
    ),
    action('cut', 'Cut selection', 'Mod+X', () => remove(true), unavailable),
    action(
      'paste',
      'Paste in place',
      'Mod+V',
      paste,
      clips.isEmpty() || unavailable,
    ),
    action(
      'delete',
      'Delete selection',
      'Delete',
      () => remove(false),
      unavailable,
    ),
  ]
}

function movementLabel(key: string, big: boolean, snap: boolean) {
  const direction = 'Move ' + key.slice(5).toLowerCase()
  if (snap)
    return (
      direction +
      (big ? ' to next major grid line' : ' to next minor grid line')
    )
  return direction + (big ? ' 1 mm' : ' 0.1 mm')
}

const oppositeHorizontal: Record<string, string> = {
  ArrowLeft: 'ArrowRight',
  ArrowRight: 'ArrowLeft',
}

function movementActions({ handlers, canvas, dirty, state, keyboard }: Inputs) {
  const { board, path, tool } = handlers.tools
  const enabled =
    tool.selection.some((item) => !isKeyDefaults(item)) &&
    (!path.length ||
      path[0] === 'points' ||
      path.length === 3 ||
      isFootprintPath(path))
  const action = bind('Movement')
  const axes = selectionAxes(board, tool.selection, tool.instance, tool.focus)
  const pending = state.pending?.movement ?? { x: 0, y: 0 }
  function move(key: string, big: boolean) {
    const settings = canvas.settings
    const direction = canvas.flipped ? oppositeHorizontal[key] ?? key : key
    if (keyboard) return keyboard.move(increment(direction, big))
    const anchor = add(axes, pending)
    const delta = settings?.grid.snap
      ? snappedStep(anchor, directions[direction], big, settings)
      : rotate(increment(direction, big), axes.r)
    canvas.freezeFrame()
    handlers.move(delta)
  }
  return Object.keys(directions).flatMap((key) =>
    [false, true].map((big) =>
      action(
        'nudge' + key + big,
        movementLabel(key, big, !keyboard && !!canvas.settings?.grid.snap),
        (big ? 'Shift+' : '') + key,
        () => move(key, big),
        !keyboard && (!enabled || dirty),
      ),
    ),
  )
}

function keyboardTransforms({ keyboard, canvas }: Inputs) {
  if (!keyboard) return []
  const action = bind('Keyboard')
  const turns = keyboardTurns.map(([shortcut, degrees]) => {
    const direction = degrees > 0 ? 'counterclockwise' : 'clockwise'
    return action(
      'rotate-keyboard-' + degrees,
      'Rotate keyboard ' + direction + ' ' + Math.abs(degrees) + '°',
      shortcut,
      () => keyboard.rotate(canvas.flipped ? -degrees : degrees),
    )
  })
  return [
    ...turns,
    action('reset-keyboard-transform', 'Reset keyboard position and rotation', undefined, keyboard.reset),
  ]
}

function gridActions({ gridControls }: Inputs) {
  if (!gridControls) return []
  const action = bind('Canvas')
  return [
    action('snap-grid', 'Toggle snap to grid', 'S', gridControls.toggleSnap),
    action(
      'grid-controls',
      'Toggle grid controls',
      undefined,
      gridControls.toggleControls,
    ),
  ]
}

function configurationActions({ handlers, onShowProperties }: Inputs) {
  const mode = bind('Layers and configuration')
  const names = { ...workspaces, keyboard: 'Keyboard' }
  function activate(name: keyof typeof workspaceShortcuts) {
    if (name !== 'units' && name !== 'meta')
      return handlers.tools.choose([name])
    const focus = () => {
      onShowProperties?.()
      requestAnimationFrame(() => {
        const section = document.getElementById('keyboard-' + name)
        section?.focus({ preventScroll: true })
        section?.scrollIntoView({ block: 'nearest' })
      })
    }
    if (handlers.tools.path[0] === 'keyboard') focus()
    else handlers.selectLayers(List([keyboardPath]), keyboardPath, focus)
  }
  return (
    Object.keys(workspaceShortcuts) as (keyof typeof workspaceShortcuts)[]
  ).map((name) =>
    mode(name, 'Edit ' + names[name], workspaceShortcuts[name], () =>
      activate(name),
    ),
  )
}

function creationDisabled(config: Config, path: Path, kind: string) {
  if (kind.startsWith('new-')) return false
  if (path.length < 2) return true
  return ['outline', 'case-reference'].includes(kind) && !previousGroups(config, path).length
}

function pointCommands({ handlers, points }: Inputs, path: Path) {
  const { tool, setTool } = handlers.tools
  const point = bind('Points')
  const pointTools = supportsPointTools(path)
  const hasZone = !!creationZone(handlers.tools.config, path)
  const pointModes = pointActions.map((name) =>
    point(
      'point-' + name,
      name === 'zone' ? 'Place a zone' : 'Set ' + name,
      name === 'zone' ? 'Z' : undefined,
      () => setTool(tool.set('action', 'points-' + name)),
      !pointTools,
    ),
  )
  return [
    ...pointModes,
    point('column', 'Add column', 'Shift+C', points.addColumn, !hasZone),
    point('row', 'Add row', 'Shift+R', points.addRow, !hasZone),
    point('key', 'Add key', 'Shift+K', points.addKey, !hasZone),
  ]
}

function creationCommand({ handlers }: Inputs, path: Path) {
  const { config, board, commit } = handlers.tools
  return function add(
    kind: string,
    area: Workspace,
    label: string,
    id = kind,
  ) {
    const target = path[0] === area ? path : workspacePath(config, area)
    return bind(workspaces[area])(
      id,
      label,
      undefined,
      () => {
        const result = create(config, board, target, kind)
        commit(result.config, result.path)
      },
      creationDisabled(config, target, kind),
    )
  }
}

type CreateCommand = ReturnType<typeof creationCommand>

function outlineCommands({ handlers, shapes }: Inputs, path: Path, add: CreateCommand) {
  const { tool } = handlers.tools
  const drawing = drawingOutline(tool)
  const outside = path[0] !== 'outlines'
  const outline = bind('Outlines')
  return [
    add('new-outline', 'outlines', 'New outline'),
    ...Object.entries(outlineParts).map(([kind, label]) =>
      add(kind, 'outlines', 'Add ' + label),
    ),
    ...Object.entries(libraryOutlines).map(([kind, label]) =>
      add(kind, 'outlines', 'Add ' + label + ' outline', 'outline-' + kind),
    ),
    outline(
      'draw',
      'Draw polygon',
      'D',
      shapes.onDraw,
      outside,
    ),
    outline(
      'draw-path',
      'Draw segmented path',
      'Shift+D',
      shapes.onDrawPath,
      outside,
    ),
    outline(
      'import-outline-svg',
      'Import SVG outline',
      undefined,
      shapes.openSvgPicker,
      outside || drawing,
    ),
    outline(
      'finish',
      tool.pathDraft ? 'Finish path' : 'Finish polygon',
      'Enter',
      shapes.onFinish,
      !drawing,
    ),
    outline(
      'undo-sketch-point',
      'Undo sketch point',
      'Backspace',
      shapes.undoSketchPoint,
      !drawing,
    ),
  ]
}

function pcbCommands({ handlers, pcb, keyboard }: Inputs, path: Path, add: CreateCommand) {
  const { config } = handlers.tools
  const footprint = bind('PCBs')
  function turn(direction: string, shortcut: string, degrees: number) {
    return footprint(
      direction,
      'Rotate footprint ' + direction,
      keyboard ? undefined : shortcut,
      () => pcb.rotate(degrees),
      !!keyboard || !isFootprintPath(path),
    )
  }
  return [
    add('new-pcb', 'pcbs', 'New PCB'),
    add('edge', 'pcbs', 'Add PCB outline'),
    ...Object.entries(stockFootprints).map(([kind, { label }]) =>
      add(kind, 'pcbs', 'Add ' + label + ' footprint'),
    ),
    ...Object.keys(addedFootprints).map((kind) =>
      add(kind, 'pcbs', 'Add ' + addedFootprintLabel(kind)),
    ),
    turn('counterclockwise', '[', 90),
    turn('clockwise', ']', -90),
    footprint(
      'place',
      'Place footprint',
      'Shift+P',
      pcb.onPlace,
      !isFootprintPath(path) || !canPlaceFootprint(config, path),
    ),
  ]
}

function workspaceActions(input: Inputs) {
  const path = input.activePath ?? input.handlers.tools.path
  const add = creationCommand(input, path)
  return [
    ...configurationActions(input),
    ...pointCommands(input, path),
    ...outlineCommands(input, path, add),
    ...pcbCommands(input, path, add),
    add('new-case', 'cases', 'New case'),
    add('extrude', 'cases', 'Extrude outline'),
    add('case-reference', 'cases', 'Add case reference'),
  ]
}

function fileActions({
  pages,
  state,
  handlers,
  dirty,
}: Pick<Inputs, 'pages' | 'state' | 'handlers' | 'dirty'>) {
  const app = bind('File')
  const download = state.current.bundle ? 'Download Ergogen bundle' : 'Download configuration'
  return [
    app('home', 'Home', 'Home', pages.onHome),
    app(
      'open',
      fileSupportError() ? 'Upload configuration' : 'Open configuration',
      'Mod+O',
      pages.onOpen,
    ),
    app('outputs', 'Generated files', undefined, pages.outputs),
    app(
      'save',
      state.disk ? 'Save configuration' : download,
      'Mod+S',
      handlers.onDownload,
      dirty || state.saving || !!state.pending || state.current.board.keys.isEmpty(),
    ),
  ]
}

function zoomActions(canvas: Inputs['canvas']) {
  const view = bind('Canvas')
  const adjustFrame = (change: (element: Element) => void) => () => {
    const element = document.querySelector('.board-canvas')
    if (element) change(element)
  }
  return [
    view('fit', 'Fit board', 'Mod+0', adjustFrame(canvas.fit)),
    view('fill', 'Fill canvas', 'Mod+9', adjustFrame(canvas.fill)),
    view('zoom-100', 'Zoom to 100%', 'Mod+1', () => canvas.setZoom(1)),
    view('zoom-200', 'Zoom to 200%', 'Mod+2', () => canvas.setZoom(2)),
    view('zoom-300', 'Zoom to 300%', 'Mod+3', () => canvas.setZoom(3)),
    view('zoom-in', 'Zoom in', 'Mod++', () => canvas.zoom(0.2)),
    view('zoom-out', 'Zoom out', 'Mod+-', () => canvas.zoom(-0.2)),
  ]
}

function generalActions({
  toggleVisibilityDrawer,
  closeVisibilityDrawer,
  exitKeyboard,
  toggleLayers,
  layersVisible,
  toggleDetails,
  detailsVisible,
  activePath,
  handlers,
  state,
  canvas,
  dirty,
  pages,
}: Inputs) {
  const view = bind('Canvas')
  const edit = bind('Edit')
  const help = bind('Commands')
  const { tool, setTool } = handlers.tools
  function cancel() {
    if (tool.anchorPick) return setTool(tool.set('anchorPick', null))
    if (tool.action || tool.drag || tool.marquee)
      setTool(
        tool.merge({
          action: '',
          drag: undefined,
          marquee: undefined,
          vertices: tool.vertices.clear(),
          pathDraft: undefined,
        }),
      )
    else deselect()
  }
  function deselect() {
    if (tool.path[0] === 'keyboard') handlers.selectLayers(List(), [])
    else if (exitKeyboard && !tool.selection.size && !tool.focus.length) exitKeyboard()
    else if (tool.selection.isEmpty() && tool.focus.length)
      handlers.selectMany(List<Path>(), ascend(tool.focus))
    else handlers.selectMany(List<Path>())
  }
  return [
    help('search', 'Find an action', '/', pages.search),
    help('help', 'Keyboard shortcuts', '?', pages.help),
    ...fileActions({ pages, state, handlers, dirty }),
    edit('undo', 'Undo', 'Mod+Z', handlers.undo, !state.past.size),
    edit('redo', 'Redo', 'Mod+Shift+Z', handlers.redo, !state.future.size),
    edit(
      'apply',
      'Apply changes',
      'Mod+Enter',
      () =>
        tool.edits
          ? handlers.tools.commit(tool.edits, activePath ?? tool.path)
          : handlers.apply(),
      !dirty,
    ),
    edit(
      'cancel',
      'Cancel tool, deselect or exit group',
      'Escape',
      closeVisibilityDrawer ?? cancel,
    ),
    view('select', 'Select tool', 'V', () => {
      canvas.mode('select')
      if (tool.action) cancel()
    }),
    view('pan', 'Pan tool', 'H', () => canvas.mode('pan')),
    ...zoomActions(canvas),
    view(
      'visibility',
      'Selection visibility options',
      transparencyShortcut,
      toggleVisibilityDrawer ?? (() => {}),
      !toggleVisibilityDrawer,
    ),
    view('flip', 'Flip board view', flipShortcut, canvas.onFlip),
    view(
      'layers',
      layersVisible ? 'Hide layers' : 'Show layers',
      'L',
      toggleLayers,
    ),
    ...(toggleDetails
      ? [
          view(
            'details',
            detailsVisible ? 'Hide details' : 'Show details',
            'Shift+L',
            toggleDetails,
          ),
        ]
      : []),
    view('grid', 'Toggle grid', 'G', canvas.onGrid),
  ]
}

export function actionsFor(input: Inputs) {
  const actions = [
    ...generalActions(input),
    ...gridActions(input),
    ...clipboardActions(input),
    ...movementActions(input),
    ...keyboardTransforms(input),
    ...workspaceActions(input),
  ]
  function execute(id: string) {
    const action = actions.find((action) => action.id === id)
    if (!action || action.disabled) return
    if (
      input.state.pending &&
      !(input.state.pending.movement && id.startsWith('nudge'))
    )
      return
    try {
      action.run()
    } catch (error) {
      input.handlers.fail(error)
    }
  }
  return {
    actions,
    execute,
    onMode(event: MouseEvent<HTMLButtonElement>) {
      execute(event.currentTarget.dataset.mode === 'pan' ? 'pan' : 'select')
    },
    help: () => execute('help'),
    search: () => execute('search'),
  }
}

function combo(event: KeyboardEvent) {
  const key = event.key.length === 1 ? event.key.toUpperCase() : event.key
  const mod = event.metaKey || event.ctrlKey ? 'Mod+' : ''
  const shift = event.shiftKey && /[\p{L}\[\]]/u.test(key) ? 'Shift+' : ''
  return mod + shift + key
}

function shortcutAction(actions: Action[], name: string) {
  return actions.find(action => action.shortcut === name && !action.disabled)
    ?? actions.find(action => action.shortcut === (shortcutAliases[name] ?? name))
}

function editingText(target: EventTarget | null, name: string) {
  return target && target instanceof Element &&
    target.closest('input,textarea,select,[contenteditable]') &&
    !['Mod+Enter', 'Mod+O', 'Mod+S'].includes(name)
}

function nativeClipboard(action: Action) {
  return ['copy', 'cut', 'paste'].includes(action.id) &&
    (action.disabled || globalThis.document?.getSelection()?.isCollapsed === false)
}

export function keyboardAction(event: KeyboardEvent, actions: Action[]) {
  const name = combo(event)
  if (editingText(event.target, name)) return
  const action = shortcutAction(actions, name)
  if (action && !nativeClipboard(action)) return action
}

export function listen(
  screen: import('./navigation').Screen,
  back: () => void,
  controller: ReturnType<typeof actionsFor>,
) {
  function pageKey(event: KeyboardEvent) {
    if (event.repeat) return
    if (event.key === 'Escape') {
      event.preventDefault()
      return back()
    }
    const action = keyboardAction(event, controller.actions)
    if (!action) return
    if (action.id === 'open' || (screen === 'home' && ['search', 'help'].includes(action.id))) {
      event.preventDefault()
      controller.execute(action.id)
    }
  }
  function keydown(event: KeyboardEvent) {
    if (event.defaultPrevented || event.isComposing || event.altKey) return
    if (screen === 'editor') editorKey(event)
    else pageKey(event)
  }
  function editorKey(event: KeyboardEvent) {
    const action = keyboardAction(event, controller.actions)
    if (!action) return
    if (action.disabled && action.shortcut === 'Enter') return
    event.preventDefault()
    if (!event.repeat || action.id.startsWith('nudge'))
      controller.execute(action.id)
  }
  window.addEventListener('keydown', keydown)
  return () => window.removeEventListener('keydown', keydown)
}
