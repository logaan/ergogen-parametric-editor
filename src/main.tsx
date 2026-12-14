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
import { useState, useEffect, useLayoutEffect, useMemo } from 'react'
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
import { Details } from './view/Details'
import { PanelResize } from './view/PanelResize'
import {
  cancelPanelResize,
  panelResize,
  startPanels,
  watchPanels,
} from './controllers/panelResize'
import {
  detailHandlers,
  initialDetails,
  selectionIdentity,
} from './controllers/details'
import { Canvas } from './view/Canvas'
import { Status } from './view/Status'
import { hierarchyHandlers } from './controllers/hierarchy'
import { Breadcrumbs } from './view/Breadcrumbs'
import { Marquee } from './view/Marquee'
import { pointsHandlers } from './controllers/points'
import { shapeHandlers } from './controllers/shapes'
import { pcbHandlers } from './controllers/pcb'
import { propertiesHandlers } from './controllers/properties'
import {
  WorkspaceTools,
  WorkspaceToolDetails,
  PointOverlay,
} from './view/Workspace'
import { Toolbar } from './view/Toolbar'
import { LayerTree } from './view/LayerTree'
import { treeHandlers, startTree, openTree } from './controllers/layerTree'
import { pointPaintOrder } from './models/layerTree'
import { initialGrid } from './models/grid'
import { gridHandlers } from './controllers/grid'
import { selectionAxes } from './models/axes'
import { Scene, SceneActions } from './view/Scene'
import { pointTools } from './controllers/pointWorkspace'

function editorDisplay(state: Editor, confirming: boolean) {
  const area = state.tool.path[0]
  const inspected = inspection(state)
  const pending = Boolean(state.pending)
  const busy = pending || confirming
  const dirty = inspected.draft !== inspected.source || !!state.tool.edits
  return {
    ...inspected,
    yamlDirty: inspected.draft !== inspected.source,
    showCrumbs: !area || area === 'points',
    canvasSelection: area ? undefined : inspected.selected,
    pending,
    busy,
    dirty,
    disableDownload: dirty || busy || state.current.board.keys.isEmpty(),
  }
}

function App() {
  const [details, setDetails] = useState(initialDetails)
  const panels = detailHandlers(details, setDetails)
  const [tree, setTree] = useState(startTree)
  const [sizes, setSizes] = useState(startPanels)
  useEffect(() => watchPanels(setSizes), [])
  const resize = panelResize(sizes, setSizes, tree.visible, details.visible)
  const [query, setCommands] = useState(initialCommands)
  const [clips, setClips] = useState(List<Clip>())
  const [session, setSession] = useState(startSession)
  const { editor: state, screen, id } = session
  useEffect(
    () => cancelPanelResize(setSizes),
    [screen, tree.visible, details.visible],
  )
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
  useLayoutEffect(() => {
    setTree((previous) =>
      openTree(previous, state.current.config, state.current.board),
    )
    setDetails((previous) => previous.set('tab', 'properties'))
  }, [id])
  useEffect(() => setCommands(initialCommands), [screen])
  useEffect(() => renderBoard(state.pending, update), [state.pending])
  const handlers = editorHandlers(
    state,
    update,
    resetViewport,
    pages.requestDiscard,
  )
  const {
    selected,
    draft,
    pending,
    busy,
    dirty,
    disableDownload,
    canvasSelection,
    showCrumbs,
    yamlDirty,
  } = editorDisplay(state, !!session.proceed)
  const { board, name, config } = state.current
  const orderedKeys = useMemo(
    () => pointPaintOrder(config, board),
    [config, board],
  )
  const zones = board.keys.map((k) => k.zone).toSet().size
  const layers = treeHandlers(handlers, tree, setTree)
  const { tool } = handlers.tools
  const pivot = selectionAxes(board, tool.selection, tool.instance, tool.focus)
  const settings = { grid, angle: pivot.r, pivot, origin: state.gridOrigin }
  const { center } = inspectionTarget(
    tool.focus,
    layers.selection.last(),
    pivot,
  )
  const area = tool.path[0]
  const hierarchy = hierarchyHandlers(handlers, viewport, tree.hidden)
  const canvas = canvasHandlers(
    board,
    viewport,
    setViewport,
    hierarchy.select,
    handlers.transform,
    area === 'points' ? hierarchy.select : undefined,
    settings,
    Boolean(tool.drag || tool.marquee),
  )
  const tools = { ...handlers.tools, settings, freezeFrame: canvas.freezeFrame }
  const active = pointTools(tools, layers.selection)
  const workspace = {
    ...active,
    properties: propertiesHandlers(active),
    points: pointsHandlers(active),
    pcb: pcbHandlers(tools, viewport.flipped),
    shapes: shapeHandlers(tools),
  }
  const scene = {
    ...workspace,
    flipped: viewport.flipped,
    hidden: tree.hidden,
    editing: viewport.mode === 'select',
  }
  const shortcuts = actionsFor({
    hidden: tree.hidden,
    activePath: active.path,
    gridControls,
    toggleLayers: layers.togglePanel,
    layersVisible: tree.visible,
    detailsVisible: details.visible,
    toggleDetails: panels.toggle,
    onShowProperties: panels.showProperties,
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
  if (screen === 'home')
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
          onHome={pages.onHome}
          help={shortcuts.help}
          search={shortcuts.search}
          name={name}
          {...handlers}
          disabled={disableDownload}
        />
      )}
      {tree.visible && (
        <div
          id="layer-pane"
          className="layer-pane"
          style={{ width: resize.layers.width }}
          inert={busy}
        >
          <LayerTree rows={layers.rows} handlers={layers} />
          <PanelResize side="layers" panel={resize.layers} />
        </div>
      )}
      <main inert={busy}>
        <Toolbar
          toggleLayers={layers.togglePanel}
          layersVisible={tree.visible}
          detailsVisible={details.visible}
          toggleDetails={panels.toggle}
          tools={<WorkspaceTools {...workspace} />}
          handlers={handlers}
          undo={!!state.past.size}
          redo={!!state.future.size}
          pending={pending}
        />
        <WorkspaceToolDetails {...workspace} />
        <Canvas
          crumbs={
            showCrumbs ? (
              <Breadcrumbs tool={state.tool} handlers={hierarchy} />
            ) : null
          }
          orderedKeys={orderedKeys}
          toolActive={!!tool.action}
          hidden={tree.hidden}
          scene={<Scene {...scene} />}
          capture={hierarchy.capture}
          focus={tools.tool.focus}
          selection={tools.tool.selection}
          area={area}
          grid={grid}
          gridControls={gridControls}
          gridAngle={settings.angle}
          gridOrigin={settings.origin}
          board={board}
          selected={canvasSelection}
          viewport={viewport}
          handlers={{ ...canvas, onMode: shortcuts.onMode }}
        >
          <PointOverlay {...scene} />
          <SceneActions {...scene} />
          <Marquee tool={tools.tool} />
        </Canvas>
      </main>
      {details.visible && (
        <Details
          panel={resize.details}
          tab={details.tab}
          onTab={panels.onTab}
          onTabKeyDown={panels.onTabKeyDown}
          identity={selectionIdentity(layers.selection, selected)}
          properties={{
            ...active,
            handlers: workspace.properties,
            busy,
            error: state.error,
          }}
          inspector={{
            center,
            busy,
            selected: canvasSelection,
            draft,
            error: state.error,
            dirty: yamlDirty,
            handlers: inspectorHandlers(
              canvasSelection,
              handlers.transform,
              handlers.resetDraft,
              handlers.setDraft,
              handlers.apply,
              center,
            ),
          }}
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
