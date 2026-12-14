import { List } from 'immutable'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { editorHandlers, initialEditor } from '../src/controllers/editor'
import {
  initialTree,
  keepLayerButtonActivation,
  treeHandlers,
} from '../src/controllers/layerTree'
import { keyboardId } from '../src/models/layerTree'
import { LayerTree } from '../src/view/LayerTree'

const editor = editorHandlers(
  initialEditor,
  () => {},
  () => {},
)
const boards = List([
  {
    id: 'first',
    name: 'First board',
    active: true,
    handlers: treeHandlers(editor, initialTree, () => {}),
  },
  {
    id: 'second',
    name: 'Second board',
    active: false,
    handlers: treeHandlers(
      editor,
      initialTree.set('expanded', initialTree.expanded.delete(keyboardId)),
      () => {},
    ),
  },
])

function render(open = boards) {
  return renderToStaticMarkup(
    <LayerTree boards={open} onAdd={() => {}} onClose={() => {}} />,
  )
}

describe('Layers for open keyboards', () => {
  it('offers Add another without a close control for the last keyboard', () => {
    const markup = render(boards.take(1))
    expect(markup).toContain('Add another')
    expect(markup).toContain('>Keyboard</span>')
    expect(markup).not.toContain('aria-label="Close')
  })

  it('names each keyboard, scopes its close control and keeps expansion independent', () => {
    const markup = render()
    expect(markup).toContain('data-id="first" aria-label="Close First board"')
    expect(markup).toContain('data-id="second" aria-label="Close Second board"')
    expect(markup.match(/aria-expanded="false"/g)).toHaveLength(1)
    expect(markup.match(/>Points<\/span>/g)).toHaveLength(1)
  })

  it('keeps Enter and Space on Layers controls from running global shortcuts', () => {
    const stopPropagation = vi.fn()
    for (const key of ['Enter', ' ', 'Escape']) {
      const event = { key, stopPropagation } as Parameters<
        typeof keepLayerButtonActivation
      >[0]
      keepLayerButtonActivation(event)
    }
    expect(stopPropagation).toHaveBeenCalledTimes(2)
  })
})
