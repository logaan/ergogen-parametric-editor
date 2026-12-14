import { expect, it } from 'vitest'
import { templateFromHash, templateHash, templates } from '../src/models/templates'

it('provides a distinct navigable fragment for every bundled starting point', () => {
  for (const name of templates.keys()) {
    const url = new URL(templateHash(name), 'https://example.org/editor/#home')
    expect(url.pathname).toBe('/editor/')
    expect(templateFromHash(url.hash)).toBe(name)
  }
  expect(templateHash('Corney Island')).toBe('#template/Corney%20Island')
})

it('rejects malformed links, unknown templates and unrelated screens', () => {
  for (const hash of ['#template/%', '#template/other', '#home', '#editor', ''])
    expect(templateFromHash(hash)).toBeUndefined()
})
