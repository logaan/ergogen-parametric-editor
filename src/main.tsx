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
import { Toolbar } from './view/Toolbar'

function App() {
  const [state, update] = useState(initialEditor)
  const [viewport, setViewport] = useState(initialViewport)
  useEffect(() => renderBoard(state.pending, update), [state.pending])
  const handlers = editorHandlers(state, update, () =>
    setViewport(initialViewport),
  )
  const { selected, scope, draft, source } = inspection(state)
  const { board, name } = state.current
  const zones = board.keys.map((k) => k.zone).toSet().size
  const dirty = draft !== source
  return (
    <>
      <Header name={name} {...handlers} disabled={dirty || !!state.pending} />
      <main inert={!!state.pending || state.gallery}>
        <Toolbar
          handlers={handlers}
          undo={!!state.past.size}
          redo={!!state.future.size}
          selected={!!selected}
          pending={!!state.pending}
        />
        <Canvas
          board={board}
          selected={selected}
          viewport={viewport}
          handlers={canvasHandlers(
            board,
            viewport,
            setViewport,
            handlers.select,
            handlers.transform,
          )}
        />
      </main>
      <Inspector
        busy={!!state.pending || state.gallery}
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
      <Status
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
