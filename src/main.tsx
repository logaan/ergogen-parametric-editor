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
  initialEditor,
  inspection,
  renderBoard,
  type Editor,
} from './controllers/editor'
import { canvasHandlers, initialViewport } from './controllers/canvas'
import { inspectorHandlers } from './controllers/inspector'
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
import type { Path } from './models/tree'

function editorDisplay(state: Editor) {
  const inspected = inspection(state)
  const pending = Boolean(state.pending)
  const busy = pending || state.gallery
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
  const [commands, setCommands] = useState(initialCommands)
  const [clips, setClips] = useState(List<Clip>())
  const [state, update] = useState(initialEditor)
  const [viewport, setViewport] = useState(initialViewport)
  useEffect(() => renderBoard(state.pending, update), [state.pending])
  const handlers = editorHandlers(state, update, () =>
    setViewport(initialViewport),
  )
  const { selected, scope, draft, pending, busy, dirty, disableDownload } =
    editorDisplay(state)
  const { board, name } = state.current
  const zones = board.keys.map((k) => k.zone).toSet().size
  const layers = treeHandlers(handlers, tree, setTree)
  const { tools } = handlers
  const area = tools.path[0]
  const showCrumbs = !area || area === 'points'
  const workspace = {
    ...tools,
    properties: propertiesHandlers(tools),
    points: pointsHandlers(tools),
    pcb: pcbHandlers(tools),
    shapes: shapeHandlers(tools),
  }
  const hierarchy = hierarchyHandlers(handlers, viewport)
  const canvas = canvasHandlers(
    board,
    viewport,
    setViewport,
    hierarchy.select,
    handlers.transform,
    workspacePickup(area, hierarchy.select),
  )
  const shortcuts = actionsFor({
    toggleLayers: layers.togglePanel,
    state,
    handlers,
    canvas,
    points: workspace.points,
    shapes: workspace.shapes,
    pcb: workspace.pcb,
    clips,
    setClips,
    setCommands,
    dirty,
  })
  useEffect(() => listen(commands, state, shortcuts))
  const modal = commandHandlers(
    commands,
    setCommands,
    shortcuts.actions,
    shortcuts.execute,
  )
  return (
    <>
      <Commands state={commands} actions={shortcuts.actions} handlers={modal} />
      <Header
        help={shortcuts.help}
        search={shortcuts.search}
        name={name}
        {...handlers}
        disabled={disableDownload}
      />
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
          count={tools.tool.selection.size}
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
          )}
        />
      )}
      <Status
        count={tools.tool.selection.size}
        clipboard={clips.size}
        points={board.keys.size}
        zones={zones}
        error={state.error}
        pending={pending}
      />
      {state.gallery && <Gallery {...handlers} />}
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
