import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { templates } from '../src/models/templates'
import { Gallery } from '../src/view/Gallery'

it('provides a distinct canvas thumbnail for every example on Home', () => {
  const markup = renderToStaticMarkup(
    <Gallery
      onChoose={vi.fn()}
      onClose={vi.fn()}
      onUpload={vi.fn()}
      onOpenFile={vi.fn()}
      fileSupportError=""
      hasBoard={false}
      pending={false}
      error=""
    />,
  )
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
