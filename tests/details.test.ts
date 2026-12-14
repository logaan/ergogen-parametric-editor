import { createElement, type ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { initialEditor } from '../src/controllers/editor'
import { propertiesHandlers } from '../src/controllers/properties'
import { makeTool, type ToolProps } from '../src/controllers/tools'
import { read, type Config } from '../src/models/design'
import type { Path } from '../src/models/tree'
import { Details, type DetailsTab } from '../src/view/Details'

function renderDetails(
  tab: DetailsTab,
  options: { edits?: boolean; dirty?: boolean; path?: Path; config?: Config } = {},
) {
  const path = options.path ?? ['outlines', 'plate', 0]
  const config = options.config ?? read('outlines: {plate: [{what: circle, radius: 9}]}')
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

it('shows scoped defaults only in their own Properties view', () => {
  const config = read(`
points:
  key: {width: 17}
  zones:
    grid:
      key: {height: 16}
      columns:
        outer:
          key: {stagger: 2}
`)
  const scopes = [
    { parent: ['points'], field: 'width' },
    { parent: ['points', 'zones', 'grid'], field: 'height' },
    { parent: ['points', 'zones', 'grid', 'columns', 'outer'], field: 'stagger' },
  ]
  for (const { parent, field } of scopes) {
    const path = [...parent, 'key']
    const name = `aria-label="${[...path, field].join('.')}"`
    const markup = renderDetails('properties', { path, config })
    expect(renderDetails('properties', { path: parent, config })).not.toContain(name)
    expect(markup).toContain(name)
    expect(markup).not.toContain('Delete key defaults (Delete)')
    expect(markup).not.toContain('Rename object')
    expect(markup).not.toContain('Move earlier')
    expect(renderDetails('geometry', { path, config })).toContain('Edit key defaults in Properties or YAML.')
  }
})

it('exposes precise column defaults and individual row controls on the column', () => {
  const config = read('points.zones.grid: {columns: {thumb: {key: {stagger: 10}}}, rows: {bottom: {}, home: {}}}')
  const path = ['points', 'zones', 'grid', 'columns', 'thumb']
  const markup = renderDetails('properties', { config, path })
  expect(markup).toContain('Set column stagger in mm')
  expect(markup).toContain('Set column width in mm')
  expect(markup).toContain('Mirror side')
  expect(markup).toContain('value="10"')
  expect(markup).toContain('Include the bottom key in this column')
  expect(markup).toContain('Keep only home and skip other rows in this column')
})

it('offers inherited splay origin coordinates and anchor editing in Geometry', () => {
  const config = read('points.zones.grid: {key: {origin: [0.5U, -0.5U]}, columns: {ring: {}}}')
  const zone = ['points', 'zones', 'grid']
  const column = [...zone, 'columns', 'ring']
  const geometry = renderDetails('geometry', { config, path: column })
  expect(geometry).toContain('Splay origin X')
  expect(geometry).toContain('value="-0.5U"')
  expect(geometry).toContain('Set column splay')
  const root = renderDetails('geometry', { config, path: zone })
  expect(root).toContain('Point reference')
  expect(root).toContain('class="anchor-transforms" open')
  expect(root).toContain('Rotate by an angle')
})

it('shows spacing on columns and shared rows without a zone defaults panel', () => {
  const config = read('points.zones.grid: {key: {}, columns: {left: {}}, rows: {home: {}, top: {padding: 1U}}}')
  const zone = ['points', 'zones', 'grid']
  for (const tab of ['properties', 'geometry'] as const) {
    const markup = renderDetails(tab, { config, path: zone })
    expect(markup).not.toContain('Zone defaults')
    expect(markup).not.toContain('Set zone spread')
  }
  const column = renderDetails('properties', { config, path: [...zone, 'columns', 'left'] })
  expect(column).toContain('Set column spread')
  expect(column).not.toContain('Column defaults')
  for (const row of ['home', 'top']) {
    const markup = renderDetails('properties', { config, path: [...zone, 'rows', row] })
    expect(markup).not.toContain('Object name')
    expect(markup).not.toContain('Move earlier')
    expect(markup).not.toContain('Move later')
    expect(markup).not.toContain('Delete object')
    expect(markup.match(/>padding</g)).toHaveLength(1)
    expect(markup).toContain('Set row padding')
  }
})
