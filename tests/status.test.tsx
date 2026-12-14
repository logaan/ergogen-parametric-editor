import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { Status } from '../src/view/Status'

it('credits the project and author without showing an idle message', () => {
  const markup = renderToStaticMarkup(
    <Status count={0} clipboard={0} error="" pending={false} />,
  )
  expect(markup).toContain('<footer data-render-state="ready">')
  expect(markup).toMatch(
    /href="https:\/\/github.com\/logaan\/ergogen-parametric-editor"[^>]*title="[^"]+"[^>]*><svg[^>]*aria-hidden="true".*<\/svg>ergogen-parametric-editor<\/a> by <a href="https:\/\/github.com\/logaan"[^>]*title="[^"]+"[^>]*>Logan Campbell<\/a>/,
  )
  expect(markup).toContain('Ergogen 4.3.0')
  expect(markup).not.toMatch(/>Ready<|>mm<|\d (points?|zones?)/)
})

it('keeps rendering, selection, and clipboard feedback', () => {
  const markup = renderToStaticMarkup(
    <Status count={2} clipboard={1} error="" pending />,
  )
  expect(markup).toContain('<footer data-render-state="pending">')
  expect(markup).toContain('role="status">Rendering…')
  expect(markup).toContain('>2 selected<')
  expect(markup).toContain('>1 copied<')
})

it('shows configuration errors even during rendering', () => {
  const markup = renderToStaticMarkup(
    <Status count={0} clipboard={0} error="Invalid YAML" pending />,
  )
  expect(markup).toContain('<footer data-render-state="error">')
  expect(markup).toContain('role="status">Check YAML')
})
