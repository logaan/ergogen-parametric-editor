import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { initialEditor } from '../src/controllers/editor'
import { propertiesHandlers } from '../src/controllers/properties'
import { makeTool, type ToolProps } from '../src/controllers/tools'
import { read } from '../src/models/design'
import { Properties } from '../src/view/Properties'

function keyboardProperties(config = read('units: {pitch: 19.05}')) {
  const props: ToolProps = {
    board: initialEditor.current.board,
    config,
    path: ['keyboard'],
    tool: makeTool({ path: ['keyboard'] }),
    setTool: (tool) => {
      props.tool = tool
    },
    commit: vi.fn(),
    choose: vi.fn(),
  }
  return { props, handlers: () => propertiesHandlers(props) }
}

it('shows Meta and Units in a single keyboard properties panel', () => {
  const { props, handlers } = keyboardProperties()
  const markup = renderToStaticMarkup(
    createElement(Properties, {
      ...props,
      handlers: handlers(),
      error: '',
      busy: false,
    }),
  )
  expect(markup).not.toMatch(/Apply changes|Reset|Mod\+Enter/)
  expect(markup).toContain('id="keyboard-meta"')
  expect(markup).toContain('id="keyboard-units"')
  expect(markup).toContain('aria-label="units.pitch"')
  expect(markup).toContain('aria-label="Add property"')
  expect(markup).not.toContain('aria-label="Object"')
})

it('applies changes to the original Meta and Units sections together', () => {
  const { props, handlers } = keyboardProperties()
  const addName = {
    currentTarget: { dataset: { path: '["meta"]' }, value: 'name' },
  } as unknown as Parameters<ReturnType<typeof handlers>['addField']>[0]
  handlers().addField(addName)

  const removeUnit = {
    currentTarget: { dataset: { path: '["units","pitch"]' } },
  } as unknown as Parameters<ReturnType<typeof handlers>['remove']>[0]
  handlers().remove(removeUnit)
  expect(props.commit).toHaveBeenCalledTimes(2)

  expect(props.commit).toHaveBeenCalledWith(
    read('units: {}\nmeta: {name: Keyboard}'),
    ['keyboard'],
    'fields',
  )
})
