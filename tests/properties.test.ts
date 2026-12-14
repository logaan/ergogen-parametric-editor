import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { initialEditor } from '../src/controllers/editor'
import { propertiesHandlers } from '../src/controllers/properties'
import { makeTool, type ToolProps } from '../src/controllers/tools'
import { read } from '../src/models/design'
import { Properties } from '../src/view/Properties'

it('keeps property editing controls without object and part selectors', () => {
  const path = ['outlines', 'plate', 0]
  const props: ToolProps = {
    board: initialEditor.current.board,
    config: read('outlines: {plate: [{what: rectangle, size: [18, 18]}]}'),
    path,
    tool: makeTool({ path }),
    setTool: () => {},
    commit: () => {},
    choose: () => {},
  }
  const markup = renderToStaticMarkup(
    createElement(Properties, {
      ...props,
      handlers: propertiesHandlers(props),
      error: '',
      busy: false,
    }),
  )
  expect(markup).not.toContain('aria-label="Object"')
  expect(markup).not.toContain('aria-label="Part"')
  expect(markup).toContain('aria-label="Add property"')
  expect(markup).toContain('aria-label="outlines.plate.0.size.0"')
})
