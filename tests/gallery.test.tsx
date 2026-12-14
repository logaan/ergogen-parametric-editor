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

it('provides a distinct canvas thumbnail for every example on Home', () => {
  const markup = home()
  const examples = templates.delete('Empty YAML configuration')
  const images = Array.from(
    markup.matchAll(/<img [^>]*src="([^"]+)"/g),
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
