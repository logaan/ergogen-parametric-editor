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

function App() {
  const [commands, setCommands] = useState(initialCommands)
  const [clips, setClips] = useState(List<Clip>())
  const [state, update] = useState(initialEditor)
  const [viewport, setViewport] = useState(initialViewport)
  useEffect(() => renderBoard(state.pending, update), [state.pending])
  const handlers = editorHandlers(state, update, () =>
    setViewport(initialViewport),
  )
  const { selected, scope, draft, source } = inspection(state)
  const { board, name } = state.current
  const zones = board.keys.map((k) => k.zone).toSet().size
  const { tools } = handlers
  const area = tools.path[0]
  const workspace = {
    ...tools,
    properties: propertiesHandlers(tools),
    points: pointsHandlers(tools),
    pcb: pcbHandlers(tools),
    shapes: shapeHandlers(tools),
  }
  const hierarchy = hierarchyHandlers(handlers, viewport)
  const pick = area === 'points' ? hierarchy.select : () => {}
  const canvas = canvasHandlers(
    board,
    viewport,
    setViewport,
    hierarchy.select,
    handlers.transform,
    area ? pick : undefined,
  )
  const dirty = draft !== source || !!state.tool.edits
  const shortcuts = actionsFor({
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
  const busy = !!state.pending || state.gallery
  return (
    <>
      <Commands state={commands} actions={shortcuts.actions} handlers={modal} />
      <Header
        help={shortcuts.help}
        search={shortcuts.search}
        name={name}
        {...handlers}
        disabled={dirty || busy || !board.keys.size}
      />
      <main inert={busy}>
        <Toolbar
          crumbs={
            !area || area === 'points' ? (
              <Breadcrumbs tool={state.tool} handlers={hierarchy} />
            ) : null
          }
          modes={<Modes {...workspace} />}
          tools={area ? <WorkspaceTools {...workspace} /> : null}
          handlers={handlers}
          undo={!!state.past.size}
          redo={!!state.future.size}
          selected={!!selected}
          pending={!!state.pending}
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
        pending={!!state.pending}
      />
      {state.gallery && <Gallery {...handlers} />}
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
