import { completionHandlers, trackCompletion, type Completion } from './controllers/completion'
import { Completions, Suggestions } from './view/ExpressionInput'
import { visibleReferences } from './models/references'
import type { Path } from './models/tree'
import { referenceEditing } from './controllers/referenceEditing'
import {
  navigation,
  startSession,
  syncPage,
  listenForCancel,
  type Screen,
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
  canUndo,
  editorHandlers,
  inspection,
  scheduleRender,
  savedToDisk,
  type Editor,
} from './controllers/editor'
import { canvasHandlers, initialViewport } from './controllers/canvas'
import { createCaseRenderer } from './controllers/caseRenderer'
import { caseViewerSession, initialCaseViewer, loadCasePreview } from './controllers/caseViewer'
import { inspectorHandlers, inspectionTarget } from './controllers/inspector'
import { Header } from './view/Header'
import { fileSupportError } from './controllers/files'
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
import { Canvas, boardTransform } from './view/Canvas'
import { Status } from './view/Status'
import { hierarchyHandlers } from './controllers/hierarchy'
import { Breadcrumbs } from './view/Breadcrumbs'
import { Marquee } from './view/Marquee'
import { ConstructionTargets } from './view/ConstructionTargets'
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
import {
  boardCapture,
  keyboardWorkspace,
  startKeyboards,
  syncKeyboards,
} from './controllers/keyboards'
import {
  initialArrangement,
  syncArrangement,
  placementHandlers,
} from './controllers/arrangement'
import { boardPose, workspaceFrame, type Layout } from './models/arrangement'
import { KeyboardOverlay, KeyboardGeometry } from './view/KeyboardPlacement'
import { makeTool } from './controllers/tools'
import { keyboardId, pointPaintOrder } from './models/layerTree'
import { focusedGrid, gridPose, initialGrid, workspaceGrid } from './models/grid'
import { gridHandlers } from './controllers/grid'
import { selectionAxes } from './models/axes'
import { Scene, SceneActions } from './view/Scene'
import { pointTools } from './controllers/pointWorkspace'
import { currentMatches, loadPlacementPreview, type PreviewState } from './controllers/placementPreview'
import { previewSource } from './models/placement'
import { PlacementOverlay } from './view/PlacementOverlay'
import { loadOutputs, outputHandlers } from './controllers/outputs'
import { initialOutputs, outputDisplay } from './models/outputs'
import { Outputs } from './view/Outputs'

function editorDisplay(state: Editor, confirming: boolean) {
  const area = state.tool.path[0]
  const inspected = inspection(state)
  const pending = Boolean(state.pending)
  const busy = pending || confirming
  const detailsBusy = confirming || (pending && !state.tool.edits)
  const dirty = inspected.draft !== inspected.source || !!state.tool.edits
  return {
    ...inspected,
    yamlDirty: inspected.draft !== inspected.source,
    detailsBusy,
    showCrumbs: !area || area === 'points',
    canvasSelection: area ? undefined : inspected.selected,
    pending,
    busy,
    dirty,
    disableDownload: dirty || busy || state.current.board.keys.isEmpty(),
    saved: savedToDisk(state) && !dirty,
    diskName: state.disk?.handle.name,
    bundleExtension: state.current.bundle?.extension,
  }
}

type Work = ReturnType<typeof keyboardWorkspace>
type Placement = import('./models/arrangement').Placement

function comparison(
  work: Work,
  state: Editor,
  placement: Placement | undefined,
  viewport: typeof initialViewport,
  keyboard: ReturnType<typeof placementHandlers>,
) {
  const root = state.tool.path[0] === 'keyboard'
  const comparing = work.comparing
  const controls =
    root && placement ? { placement, handlers: keyboard } : undefined
  return {
    comparing,
    root,
    pose: placement && boardPose(placement),
    overlay:
      controls && viewport.mode === 'select' ? (
        <KeyboardOverlay {...controls} />
      ) : null,
    geometry: controls ? <KeyboardGeometry {...controls} /> : null,
    transforms: root ? keyboard : undefined,
    identity: work.multiple && root ? work.active?.name : undefined,
  }
}

function toolbarTools(
  comparing: boolean,
  root: boolean,
  workspace: React.ComponentProps<typeof WorkspaceTools>,
) {
  if (!comparing) return <WorkspaceTools {...workspace} />
  return (
    <div className="workspace-tools">
      <span>
        {root
          ? 'Drag to move · Drag the handle to rotate · Double-click to enter'
          : 'Click a keyboard to select it · Double-click to enter'}
      </span>
    </div>
  )
}

function breadcrumbs(
  work: Work,
  show: boolean,
  state: Editor,
  hierarchy: ReturnType<typeof hierarchyHandlers>,
) {
  if (work.multiple && !work.entered)
    return <div className="crumbs">Keyboards</div>
  if (!show && !work.multiple) return null
  return (
    <Breadcrumbs
      tool={state.tool}
      handlers={hierarchy}
      keyboard={work.multiple ? work.active?.name : undefined}
      onExit={work.exit}
      showZones={show}
    />
  )
}

function dragging(
  tool: ReturnType<typeof makeTool>,
  arrangement: typeof initialArrangement,
) {
  return Boolean(tool.drag || tool.marquee || arrangement.drag)
}

function canvasEditing(work: Work, viewport: typeof initialViewport) {
  return viewport.mode === 'select' && !work.tree.hidden.has(keyboardId)
}

function constructionLabels(
  work: Work,
  state: Editor,
  hierarchy: ReturnType<typeof hierarchyHandlers>,
  editing: boolean,
  layout: Layout,
  references: ReturnType<typeof referenceEditing>,
  path: Path,
  placement?: Placement,
) {
  const area = state.tool.path[0]
  if (work.comparing || state.tool.action || !editing) return null
  const workspace = workspaceFrame(layout)
  if (!workspace) return null
  return (
    <ConstructionTargets
      workspace={workspace}
      showGroups={!area || area === 'points'}
      references={{
        steps: state.tool.anchorPick ? List() : visibleReferences(state.current.board, work.tree.hidden, path),
        active: state.tool.reference,
        handlers: references,
        transform: placement && boardTransform(boardPose(placement)),
      }}
      placement={placement}
      board={state.current.board}
      config={state.current.config}
      hidden={work.tree.hidden}
      focus={state.tool.focus}
      selection={work.layers.selection}
      onSelect={hierarchy.onTargetSelect}
      onTargetKeyDown={hierarchy.onTargetKeyDown}
      onTargetDoubleClick={hierarchy.onTargetDoubleClick}
    />
  )
}

function visibilityActions(work: Work) {
  return {
    toggleVisibilityDrawer: work.layers.visibility?.run,
    closeVisibilityDrawer: work.boards.find((item) => !!item.handlers.drawer)
      ?.handlers.closeDrawer,
  }
}

function commandMode(screen: Screen) {
  return screen === 'help' || screen === 'search' ? screen : ''
}

function outputConfig(screen: Screen, state: Editor) {
  const { current, pending } = state
  if (screen === 'outputs' && !pending && !current.board.keys.isEmpty())
    return current.config
  return null
}

function App() {
  const [details, setDetails] = useState(initialDetails)
  const panels = detailHandlers(details, setDetails)
  const [keyboards, setKeyboards] = useState(startKeyboards)
  const [arrangement, setArrangement] = useState(initialArrangement)
  const [sizes, setSizes] = useState(startPanels)
  useEffect(() => watchPanels(setSizes), [])
  const resize = panelResize(
    sizes,
    setSizes,
    keyboards.visible,
    details.visible,
  )
  const [query, setCommands] = useState(initialCommands)
  const [clips, setClips] = useState(List<Clip>())
  const [session, setSession] = useState(startSession)
  const { editor: state, screen, id } = session
  const [outputs, setOutputs] = useState(initialOutputs)
  const appliedConfig = outputConfig(screen, state)
  const bundle = state.current.bundle
  useEffect(() => loadOutputs(appliedConfig, setOutputs, bundle), [appliedConfig, bundle])
  useEffect(
    () => cancelPanelResize(setSizes),
    [screen, keyboards.visible, details.visible],
  )
  const {
    selected,
    draft,
    pending,
    busy,
    dirty,
    disableDownload,
    diskName,
    bundleExtension,
    saved,
    canvasSelection,
    detailsBusy,
    showCrumbs,
    yamlDirty,
  } = editorDisplay(state, !!session.proceed)
  const pages = navigation(session, setSession)
  const { update } = pages
  const commands = query.set('mode', commandMode(screen))
  const [gridOptions, setGrid] = useState(initialGrid)
  const gridControls = gridHandlers(setGrid)
  const [viewport, setViewport] = useState(initialViewport)
  const [caseDisplay, setCaseDisplay] = useState(initialCaseViewer)
  const [caseRenderer] = useState(createCaseRenderer)
  const resetViewport = () =>
    setViewport((prev) => initialViewport.set('grid', prev.grid))
  useEffect(
    () => syncPage(session, setSession, resetViewport),
    [screen, id, session.opened, session.adding, session.ids, pending],
  )
  useLayoutEffect(() => syncKeyboards(session, setKeyboards), [session.ids])
  useLayoutEffect(() => {
    if (screen === 'editor')
      syncArrangement(session.ids, arrangement, setArrangement, setViewport)
  }, [session.ids, screen, id, state.current, keyboards.trees, viewport.flipped])
  useEffect(() => {
    setDetails((previous) =>
      previous.set('tab', state.draft !== null ? 'yaml' : 'properties'),
    )
  }, [id])
  useEffect(() => setCommands(initialCommands), [screen])
  useEffect(() => scheduleRender(state, update, bundle), [state.pending, bundle])
  const handlers = editorHandlers(
    state,
    update,
    resetViewport,
    pages.requestDiscard,
    session.adding,
    (action) => pages.updateBoard(id, action),
  )
  const { board, name, config } = state.current
  const orderedKeys = useMemo(
    () => pointPaintOrder(config, board),
    [config, board],
  )
  const work = keyboardWorkspace(
    session,
    pages,
    handlers,
    keyboards,
    setKeyboards,
  )
  const { layers, tree } = work
  const placement = arrangement.layout.get(id)
  const companions = work.boards
    .filter((item) => !item.active)
    .map((item) => {
      const { config, board } = item.editor.current
      const slot = arrangement.layout.get(item.id)
      const tools = { ...item.commands.tools, path: [], tool: makeTool() }
      return {
        id: item.id,
        name: item.name,
        board,
        hidden: item.tree.hidden,
        faded: item.tree.faded,
        outlined: item.tree.outlined,
        frame: slot?.frame,
        offset: slot ? boardPose(slot) : { x: 0, y: 0 },
        orderedKeys: pointPaintOrder(config, board),
        scene: (
          <Scene
            {...tools}
            hidden={item.tree.hidden.delete(keyboardId)}
            faded={item.tree.faded}
            outlined={item.tree.outlined}
            editing={false}
            flipped={viewport.flipped}
            shapes={shapeHandlers(tools)}
            pcb={pcbHandlers(tools)}
          />
        ),
      }
    })
  const { tool } = handlers.tools
  const caseView = caseViewerSession(
    screen, handlers.tools, tree.hidden, caseDisplay, setCaseDisplay, id, caseRenderer.attach,
  )
  useEffect(
    () => loadCasePreview(caseView.openCase, board.shapes, setCaseDisplay),
    [caseView.openCase, board.shapes],
  )
  useLayoutEffect(() => caseRenderer.render(caseView.drawing))
  const pivot = selectionAxes(board, tool.selection, tool.instance, tool.focus)
  const grid = focusedGrid(gridOptions, board, tool.focus, work.comparing)
  const settings = workspaceGrid(grid, pivot, placement)
  const { center } = inspectionTarget(
    tool.focus,
    layers.selection.last(),
    pivot,
  )
  const area = tool.path[0]
  const hierarchy = hierarchyHandlers(
    handlers,
    viewport,
    tree.hidden,
    work.leave,
  )
  const canvas = canvasHandlers(
    board,
    viewport,
    setViewport,
    hierarchy.select,
    handlers.transform,
    area === 'points' ? hierarchy.select : undefined,
    settings,
    dragging(tool, arrangement),
  )
  const keyboard = placementHandlers(
    id,
    arrangement,
    setArrangement,
    grid,
    canvas.freezeFrame,
  )
  const display = comparison(work, state, placement, viewport, keyboard)
  const tools = { ...handlers.tools, settings, freezeFrame: canvas.freezeFrame }
  const [completion, setCompletion] = useState<Completion>(null)
  useLayoutEffect(() => trackCompletion(completion, setCompletion), [completion, details, screen, id])
  const active = pointTools(tools, layers.selection)
  const completions = completionHandlers(completion, setCompletion, active.config, board)
  const [matchPreview, setMatchPreview] = useState<PreviewState>(null)
  const matchInput = useMemo(
    () => previewSource(active.path, tool.edits ?? config, screen === 'editor' && details.visible && details.tab !== 'yaml'),
    [active.path, tool.edits, config, screen, details.visible, details.tab],
  )
  useEffect(() => loadPlacementPreview(matchInput, setMatchPreview), [matchInput])
  const matches = currentMatches(matchInput, matchPreview)
  const workspace = {
    ...active,
    properties: propertiesHandlers(active, () => canvas.mode('select')),
    points: pointsHandlers(active),
    pcb: pcbHandlers(tools, viewport.flipped),
    shapes: shapeHandlers(tools),
  }
  const scene = {
    ...workspace,
    flipped: viewport.flipped,
    hidden: tree.hidden.delete(keyboardId),
    faded: tree.faded,
    outlined: tree.outlined,
    editing: canvasEditing(work, viewport),
  }
  const shortcuts = actionsFor({
    keyboard: display.transforms,
    ...visibilityActions(work),
    exitKeyboard: work.leave,
    hidden: tree.hidden,
    activePath: active.path,
    gridControls,
    toggleLayers: layers.togglePanel,
    layersVisible: keyboards.visible,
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
      ? listenForCancel(work.cancel)
      : listen(screen, pages.back, shortcuts),
  )
  const confirmation = session.proceed && (
    <Discard
      closing={keyboards.closing}
      onDiscard={pages.discard}
      onCancel={work.cancel}
    />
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
        fileSupportError={fileSupportError()}
        confirmation={confirmation}
        adding={session.adding}
        hasBoard={!!id}
        pending={pending}
        reading={!!state.reading}
        executableName={state.importPrompt?.name}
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
  if (screen === 'outputs') {
    const { status, state: view } = outputDisplay(outputs, appliedConfig, pending)
    return (
      <Outputs
        name={name}
        state={view}
        status={status}
        dirty={dirty}
        handlers={outputHandlers(view, setOutputs)}
        onBack={pages.back}
      />
    )
  }
  return (
    <>
      {confirmation ?? (
        <Header
          onHome={pages.onHome}
          help={shortcuts.help}
          search={shortcuts.search}
          onOutputs={pages.outputs}
          name={name}
          diskName={diskName}
          bundleExtension={bundleExtension}
          saving={state.saving}
          saveError={state.saveError}
          saved={saved}
          {...handlers}
          disabled={disableDownload}
        />
      )}
      {keyboards.visible && (
        <div
          id="layer-pane"
          className="layer-pane"
          style={{ width: resize.layers.width }}
          inert={busy}
        >
          <LayerTree
            boards={work.boards}
            onAdd={pages.addAnother}
            onClose={work.close}
          />
          <PanelResize side="layers" panel={resize.layers} />
        </div>
      )}
      <main ref={layers.track} inert={busy} data-keyboard-entered={work.entered || undefined}>
        <Toolbar
          toggleLayers={layers.togglePanel}
          layersVisible={keyboards.visible}
          detailsVisible={details.visible}
          toggleDetails={panels.toggle}
          tools={toolbarTools(display.comparing, display.root, workspace)}
          handlers={handlers}
          undo={canUndo(state)}
          redo={!!state.future.size}
          pending={pending}
        />
        <WorkspaceToolDetails {...workspace} />
        <Canvas
          caseView={caseView.canvas}
          crumbs={breadcrumbs(work, showCrumbs, state, hierarchy)}
          orderedKeys={orderedKeys}
          toolActive={!!tool.action}
          hidden={tree.hidden}
          faded={tree.faded}
          outlined={tree.outlined}
          visibility={layers.visibility}
          scene={<Scene {...scene} />}
          activeBoardId={id}
          pose={display.pose}
          companions={companions}
          constructionOverlay={constructionLabels(
            work, state, hierarchy, scene.editing, arrangement.layout,
            referenceEditing(handlers, panels.showProperties), active.path, placement,
          )}
          keyboardOverlay={display.overlay}
          capture={boardCapture(
            work,
            keyboards,
            setKeyboards,
            viewport,
            hierarchy,
          )}
          focus={tools.tool.focus}
          selection={tools.tool.selection}
          area={area}
          grid={grid}
          gridPose={gridPose(grid, placement)}
          gridControls={gridControls}
          board={board}
          selected={canvasSelection}
          viewport={viewport}
          handlers={{ ...canvas, onMode: shortcuts.onMode }}
        >
          <PointOverlay {...scene} />
          <SceneActions {...scene} />
          <PlacementOverlay
            board={board}
            tool={tool}
            hidden={scene.hidden}
            editing={scene.editing}
            comparing={display.comparing}
            preview={matches}
            handlers={workspace.properties.anchors}
          />
          <Marquee tool={tools.tool} />
        </Canvas>
      </main>
      {details.visible && (
        <Completions.Provider value={completions}>
          <Details
            keyboardGeometry={display.geometry}
            panel={resize.details}
            tab={details.tab}
            onTab={panels.onTab}
            onTabKeyDown={panels.onTabKeyDown}
            identity={
              display.identity ?? selectionIdentity(layers.selection, selected)
            }
            properties={{
              ...active,
              handlers: workspace.properties,
              placementPreview: matches,
              busy: detailsBusy,
              error: state.error,
            }}
            inspector={{
              center,
              busy: detailsBusy,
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
          <Suggestions {...completions} />
        </Completions.Provider>
      )}
      <Status
        count={layers.selection.size}
        clipboard={clips.size}
        error={state.error}
        pending={pending}
      />
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
