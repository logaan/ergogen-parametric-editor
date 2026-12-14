import { List, Set } from 'immutable'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { initialEditor } from '../src/controllers/editor'
import { ConstructionTargets } from '../src/view/ConstructionTargets'

it('renders the complete zone name on centered lines in a taller hit target', () => {
  const zone = 'corne_screw_1'
  const board = {
    ...initialEditor.current.board,
    keys: List([
      {
        name: zone,
        zone,
        column: 'first',
        row: 'home',
        x: 0,
        y: 0,
        r: 0,
        width: 18,
        height: 18,
        mirrored: false,
      },
    ]),
  }
  const markup = renderToStaticMarkup(
    <svg>
      <ConstructionTargets
        board={board}
        workspace={{ x: 0, y: 0, width: 18, height: 18 }}
        config={initialEditor.current.config}
        focus={[]}
        hidden={Set()}
        selection={List()}
        onSelect={() => {}}
        onTargetKeyDown={() => {}}
        onTargetDoubleClick={() => {}}
      />
    </svg>,
  )
  const lines = [
    ...markup.matchAll(/<tspan x="0" y="([^"]+)">([^<]+)<\/tspan>/g),
  ]
  expect(lines.map((line) => line[2]).join('')).toBe(zone)
  expect(lines.length).toBeGreaterThan(1)
  expect(Number(lines[0][1])).toBeLessThan(0)
  expect(Number(lines.at(-1)![1])).toBe(-Number(lines[0][1]))
  expect(
    Number(markup.match(/<rect[^>]+height="([^"]+)"/)?.[1]),
  ).toBeGreaterThan(5)
  expect(markup).toContain('aria-label="Select zone corne_screw_1"')
})
