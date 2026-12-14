import {
  navigation,
  startSession,
  syncPage,
  listenForCancel,
} from './controllers/navigation'
import { Discard } from './view/Discard'
import { List } from 'immutable'
import type { Clip } from './models/clipboard'
import { initialCommands, commandHandlers } from './controllers/commands'
import { actionsFor, listen } from './controllers/actions'
import { Commands } from './view/Commands'
import { useState, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import './studio.css'
import {
  editorHandlers,
  inspection,
  renderBoard,
  type Editor,
} from './controllers/editor'
import { canvasHandlers, initialViewport } from './controllers/canvas'
import { inspectorHandlers, inspectionTarget } from './controllers/inspector'
import { Header } from './view/Header'
import { Gallery } from './view/Gallery'
import { Inspector } from './view/Inspector'
import { Canvas } from './view/Canvas'
import { Status } from './view/Status'
import { hierarchyHandlers } from './controllers/hierarchy'
import { Breadcrumbs } from './view/Breadcrumbs'
import { Marquee } from './view/Marquee'
import { pointsHandlers } from './controllers/points'
import { shapeHandlers } from './controllers/shapes'
import { pcbHandlers } from './controllers/pcb'
import { propertiesHandlers } from './controllers/properties'
import { Properties } from './view/Properties'
import { Modes, WorkspaceTools, Overlay } from './view/Workspace'
import { Toolbar } from './view/Toolbar'
import { LayerTree } from './view/LayerTree'
import { treeHandlers, startTree } from './controllers/layerTree'
import { initialGrid } from './models/grid'
import { gridHandlers } from './controllers/grid'
import { selectionAxes } from './models/axes'
import type { Path } from './models/tree'

function editorDisplay(state: Editor, confirming: boolean) {
  const inspected = inspection(state)
  const pending = Boolean(state.pending)
  const busy = pending || confirming
  const dirty = inspected.draft !== inspected.source || !!state.tool.edits
  return {
    ...inspected,
    pending,
    busy,
    dirty,
    disableDownload: dirty || busy || state.current.board.keys.isEmpty(),
  }
}

function workspacePickup(
  area: Path[number] | undefined,
  select: ReturnType<typeof hierarchyHandlers>['select'],
) {
  if (!area) return undefined
  return area === 'points' ? select : () => {}
}

function App() {
  const [tree, setTree] = useState(startTree)
  const [query, setCommands] = useState(initialCommands)
  const [clips, setClips] = useState(List<Clip>())
  const [session, setSession] = useState(startSession)
  const { editor: state, screen, id } = session
  const pages = navigation(session, setSession)
  const { update } = pages
  const commands = query.set(
    'mode',
    screen === 'help' || screen === 'search' ? screen : '',
  )
  const [grid, setGrid] = useState(initialGrid)
  const gridControls = gridHandlers(grid, setGrid)
  const [viewport, setViewport] = useState(initialViewport)
  const resetViewport = () =>
    setViewport((prev) => initialViewport.set('grid', prev.grid))
  useEffect(
    () => syncPage(session, setSession, resetViewport),
    [screen, id, session.opened],
  )
  useEffect(() => setCommands(initialCommands), [screen])
  useEffect(() => renderBoard(state.pending, update), [state.pending])
  const handlers = editorHandlers(
    state,
    update,
    resetViewport,
    pages.requestDiscard,
  )
  const { selected, scope, draft, pending, busy, dirty, disableDownload } =
    editorDisplay(state, !!session.proceed)
  const { board, name } = state.current
  const zones = board.keys.map((k) => k.zone).toSet().size
  const layers = treeHandlers(handlers, tree, setTree)
  const { tool } = handlers.tools
  const pivot = selectionAxes(board, tool.selection, tool.instance, tool.focus)
  const settings = { grid, angle: pivot.r, pivot, origin: state.gridOrigin }
  const { level, center } = inspectionTarget(
    tool.focus,
    layers.selection.last(),
    pivot,
  )
  const area = tool.path[0]
  const showCrumbs = !area || area === 'points'
  const hierarchy = hierarchyHandlers(handlers, viewport)
  const canvas = canvasHandlers(
    board,
    viewport,
    setViewport,
    hierarchy.select,
    handlers.transform,
    workspacePickup(area, hierarchy.select),
    settings,
  )
  const tools = { ...handlers.tools, settings, freezeFrame: canvas.freezeFrame }
  const workspace = {
    ...tools,
    properties: propertiesHandlers(tools),
    points: pointsHandlers(tools),
    pcb: pcbHandlers(tools),
    shapes: shapeHandlers(tools),
  }
  const shortcuts = actionsFor({
    gridControls,
    toggleLayers: layers.togglePanel,
    state,
    handlers,
    canvas,
    points: workspace.points,
    shapes: workspace.shapes,
    pcb: workspace.pcb,
    clips,
    setClips,
    pages,
    dirty,
  })
  useEffect(() =>
    session.proceed
      ? listenForCancel(pages.cancel)
      : listen(screen, pages.back, shortcuts),
  )
  const confirmation = session.proceed && (
    <Discard onDiscard={pages.discard} onCancel={pages.cancel} />
  )
  const commandPage = commandHandlers(
    commands,
    setCommands,
    pages.available(shortcuts.actions),
    pages.run(shortcuts.execute),
    pages.back,
  )
  if (screen === 'new')
    return (
      <Gallery
        {...handlers}
        confirmation={confirmation}
        hasBoard={!!id}
        pending={pending}
        error={state.error}
        onClose={pages.resume}
      />
    )
  if (commands.mode)
    return (
      <Commands
        state={commands}
        actions={shortcuts.actions}
        handlers={commandPage}
      />
    )
  return (
    <>
      {confirmation ?? (
        <Header
          onNew={pages.onNew}
          help={shortcuts.help}
          search={shortcuts.search}
          name={name}
          {...handlers}
          disabled={disableDownload}
        />
      )}
      {tree.visible && (
        <div id="layer-pane" className="layer-pane" inert={busy}>
          <LayerTree rows={layers.rows} handlers={layers} />
        </div>
      )}
      <main inert={busy}>
        <Toolbar
          toggleLayers={layers.togglePanel}
          layersVisible={tree.visible}
          crumbs={
            showCrumbs ? (
              <Breadcrumbs tool={state.tool} handlers={hierarchy} />
            ) : null
          }
          modes={<Modes {...workspace} />}
          tools={area ? <WorkspaceTools {...workspace} /> : null}
          handlers={handlers}
          undo={!!state.past.size}
          redo={!!state.future.size}
          selected={!!selected}
          pending={pending}
        />
        <Canvas
          capture={hierarchy.capture}
          focus={tools.tool.focus}
          selection={tools.tool.selection}
          area={area}
          grid={grid}
          gridControls={gridControls}
          gridAngle={settings.angle}
          gridOrigin={settings.origin}
          board={board}
          selected={selected}
          viewport={viewport}
          handlers={canvas}
        >
          <Overlay {...workspace} />
          <Marquee tool={tools.tool} />
        </Canvas>
      </main>
      {area ? (
        <Properties
          {...tools}
          handlers={workspace.properties}
          busy={busy}
          error={state.error}
        />
      ) : (
        <Inspector
          count={layers.selection.size}
          level={level}
          center={center}
          busy={busy}
          selected={selected}
          scope={scope}
          draft={draft}
          error={state.error}
          dirty={dirty}
          handlers={inspectorHandlers(
            selected,
            handlers.transform,
            handlers.setScope,
            handlers.setDraft,
            handlers.apply,
            center,
          )}
        />
      )}
      <Status
        count={layers.selection.size}
        clipboard={clips.size}
        points={board.keys.size}
        zones={zones}
        error={state.error}
        pending={pending}
      />
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
