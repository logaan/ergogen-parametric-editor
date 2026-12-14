import { createElement, type ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { initialEditor } from '../src/controllers/editor'
import { propertiesHandlers } from '../src/controllers/properties'
import { makeTool, type ToolProps } from '../src/controllers/tools'
import { read } from '../src/models/design'
import { Details, type DetailsTab } from '../src/view/Details'

function renderDetails(
  tab: DetailsTab,
  options: { edits?: boolean; dirty?: boolean } = {},
) {
  const path = ['outlines', 'plate', 0]
  const config = read('outlines: {plate: [{what: circle, radius: 9}]}')
  const props: ToolProps = {
    board: initialEditor.current.board,
    config,
    path,
    tool: makeTool({ path, edits: options.edits ? config : null }),
    setTool: () => {},
    commit: () => {},
    choose: () => {},
  }
  const noop = () => {}
  const handlers = {
    draftChange: noop,
    draftScroll: noop,
    resetDraft: noop,
    geometryBlur: noop,
    geometryKeyDown: noop,
    apply: noop,
  } as ComponentProps<typeof Details>['inspector']['handlers']
  return renderToStaticMarkup(
    createElement(Details, {
      tab,
      identity: 'Circle',
      onTab: noop,
      onTabKeyDown: noop,
      properties: {
        ...props,
        handlers: propertiesHandlers(props),
        error: '',
        busy: false,
      },
      inspector: {
        busy: false,
        selected: undefined,
        draft: 'radius: 9',
        error: '',
        dirty: options.dirty ?? false,
        handlers,
      },
    }),
  )
}

it('shows the selected identity and one detail view at a time', () => {
  const properties = renderDetails('properties')
  const geometry = renderDetails('geometry')
  const yaml = renderDetails('yaml')
  expect(properties).toContain('>Selection</h2>')
  expect(properties).toContain('>Circle</p>')
  expect(properties).toContain('data-tab="properties" aria-selected="true"')
  expect(properties).toContain('aria-label="outlines.plate.0.what"')
  expect(geometry).toContain('aria-label="outlines.plate.0.radius"')
  expect(geometry).not.toContain('aria-label="outlines.plate.0.what"')
  expect(yaml).toContain('aria-label="Ergogen YAML"')
  expect(yaml).toContain('class="token number">9</span>')
  expect(yaml).not.toContain('<select')
})

it('keeps staged field and YAML changes from overwriting each other', () => {
  expect(renderDetails('yaml', { edits: true })).not.toContain('<textarea')
  expect(renderDetails('properties', { dirty: true })).not.toContain('<input')
  expect(renderDetails('geometry', { dirty: true })).not.toContain('<input')
})
