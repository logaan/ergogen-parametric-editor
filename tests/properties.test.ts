import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { initialEditor } from '../src/controllers/editor'
import { propertiesHandlers } from '../src/controllers/properties'
import { makeTool, type ToolProps } from '../src/controllers/tools'
import { read } from '../src/models/design'
import { Properties } from '../src/view/Properties'
import { WorkspaceTools } from '../src/view/Workspace'
import { pointsHandlers } from '../src/controllers/points'
import { shapeHandlers } from '../src/controllers/shapes'
import { pcbHandlers } from '../src/controllers/pcb'
import { libraryOutlines, stockFootprints } from '../src/models/catalog'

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

function toolProps(path: ToolProps['path']): ToolProps {
  return {
    board: initialEditor.current.board,
    config: read('points.zones.matrix: {}\noutlines.plate: []\npcbs.main: {}'),
    path,
    tool: makeTool({ path }),
    setTool() {},
    commit() {},
    choose() {},
  }
}

it('renders the KiCad template picker with the implicit stock default selected', () => {
  const props = toolProps(['pcbs', 'main'])
  const markup = renderToStaticMarkup(createElement(Properties, {
    ...props,
    handlers: propertiesHandlers(props),
    error: '',
    busy: false,
  }))
  expect(markup).toContain('aria-label="pcbs.main.template"')
  expect(markup).toContain('<option value="kicad5" selected="">KiCad 5</option>')
  expect(markup).toContain('<option value="kicad8">KiCad 8</option>')
})

it.each([
  { path: ['outlines', 'plate'], group: 'Ergogen library outlines', kinds: Object.keys(libraryOutlines) },
  { path: ['pcbs', 'main'], group: 'Ergogen stock footprints', kinds: Object.keys(stockFootprints) },
])('exposes $group in the workspace creation menu', ({ path, group, kinds }) => {
  const props = toolProps(path)
  const markup = renderToStaticMarkup(createElement(WorkspaceTools, {
    ...props,
    properties: propertiesHandlers(props),
    points: pointsHandlers(props),
    shapes: shapeHandlers(props),
    pcb: pcbHandlers(props),
  }))
  expect(markup).toContain(`<optgroup label="${group}">`)
  kinds.forEach(kind => expect(markup).toContain(`<option value="${kind}">`))
})

it('duplicates a wheel rib including its placement and expressions', () => {
  const path = ['outlines', 'wheel', 0]
  const props = toolProps(path)
  props.config = read('outlines.wheel: [{what: rectangle, operation: stack, where: {ref: wheel, shift: [-0.3u, 0]}, size: [0.025u, 0.85u]}]')
  const commit = vi.fn()
  propertiesHandlers({ ...props, commit }).duplicatePart()
  const [next, selected] = commit.mock.calls[0]
  expect(selected).toEqual(['outlines', 'wheel', 1])
  expect(next.getIn(selected)).toEqual(props.config.getIn(path))
})
