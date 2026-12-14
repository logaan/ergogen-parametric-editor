import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { templates } from '../src/models/templates'
import { Gallery } from '../src/view/Gallery'

function home(props: Partial<ComponentProps<typeof Gallery>> = {}) {
  return renderToStaticMarkup(
    <Gallery
      onChoose={vi.fn()}
      onClose={vi.fn()}
      onUpload={vi.fn()}
      onOpenFile={vi.fn()}
      fileSupportError=""
      hasBoard={false}
      pending={false}
      error=""
      {...props}
    />,
  )
}

it('lists Choc V1 and Cherry MX under Starters between Empty YAML and the examples', () => {
  const markup = home()
  const [intro, boards] = markup.split('<h2 id="gallery-starters">Starters</h2>')
  const [starters, examples] = boards.split('<h2 id="gallery-examples">Keyboard examples</h2>')
  expect(intro).toContain('Empty YAML Configuration')
  expect(Array.from(starters.matchAll(/data-name="([^"]+)"/g), match => match[1])).toEqual(['Choc V1', 'Cherry MX'])
  expect(examples).not.toContain('Choc V1')
  expect(examples).not.toContain('Cherry MX')
})

it('provides a distinct canvas thumbnail for every starter and example on Home', () => {
  const markup = home()
  const examples = templates.delete('Empty YAML configuration')
  const images = Array.from(
    markup.matchAll(/<img [^>]*src="([^"]+\.png)"/g),
    (match) => match[1],
  )
  expect(images).toHaveLength(examples.size)
  expect(new Set(images).size).toBe(examples.size)
  for (const name of examples.keys())
    expect(
      images.some((src) =>
        decodeURIComponent(src).endsWith('/' + name + '.png'),
      ),
    ).toBe(true)
})
it('links the empty configuration and each example to a template route', () => {
  const markup = home()
  const urls = Array.from(
    markup.matchAll(/<a class="gallery-(?:start|card)" href="([^"]+)"/g),
    (match) => match[1],
  )
  expect(urls).toHaveLength(templates.size)
  expect(urls[0]).toBe('#template/Empty%20YAML%20configuration')
  expect(new Set(urls)).toEqual(new Set(
    templates.keySeq().map((name) => '#template/' + encodeURIComponent(name)),
  ))
})

it.each([
  { pending: true },
  { confirmation: <p>Discard changes?</p> },
])('makes template links inactive while Home is busy', (props) => {
  const markup = home(props)
  const links = markup.match(/<a class="gallery-(?:start|card)"[^>]*>/g)
  expect(links).toHaveLength(templates.size)
  for (const link of links!) {
    expect(link).toContain('role="link" aria-disabled="true"')
    expect(link).not.toContain('href=')
  }
})

it('renders a separately focusable GitHub source link on every example card', () => {
  const expected = new Map([
    ['A. Dux', 'tapioki/cephalopoda/tree/main/Architeuthis%20dux'],
    ['Absolem', 'mrzealot/absolem'],
    ['Alpha', 'ergogen/ergogen-gui/blob/main/src/examples/alpha.ts'],
    ['Atreus', 'ergogen/ergogen-gui/blob/main/src/examples/atreus.ts'],
    ['Briefs 56', 'ergogen/ergogen-gui/blob/main/src/examples/briefs56.ts'],
    ['Corney Island', 'ceoloide/corney-island'],
    ['Curly-45', 'ergogen/ergogen-gui/blob/main/src/examples/curly45.ts'],
    ['Plank', 'cacheworks/Plank'],
    ['Reviung41', 'ergogen/ergogen-gui/blob/main/src/examples/reviung41.ts'],
    ['Sweep-like', 'ergogen/ergogen-gui/blob/main/src/examples/sweeplike.ts'],
    ['Tiny20', 'enzocoralc/Tiny20'],
    ['Willy 50', 'ergogen/ergogen-gui/blob/main/src/examples/willy50.ts'],
    ['Wubbo', 'cacheworks/Wubbo'],
  ])
  const cards = Array.from(
    home().matchAll(/<article class="gallery-example">(.+?)<\/article>/g),
    (match) => match[1],
  )
  expect(cards).toHaveLength(expected.size)
  for (const card of cards) {
    const name = card.match(/data-name="([^"]+)"/)?.[1] ?? ''
    expect(expected.has(name)).toBe(true)
    expect(card).toContain('</a><a class="gallery-credit"')
    expect(card).toContain('href="https://github.com/' + expected.get(name) + '"')
    expect(card).toContain('target="_blank" rel="noopener noreferrer"')
    expect(card.match(/<a /g)).toHaveLength(2)
    expect(card.indexOf('alt=""', card.indexOf('gallery-credit'))).toBeGreaterThan(0)
  }
})
