import { OrderedMap } from 'immutable'
import { expect, it } from 'vitest'
import { completionAction } from '../src/controllers/completion'
import { read } from '../src/models/design'
import { expressionField, expressionNames, expressionQuery } from '../src/models/expressions'

const config = read('units: {width1U: cx, height1U: cy}\nvariables: {fingerPitch: width1U + 1}')
const units = OrderedMap({ width1U: 18, height1U: 17, fingerPitch: 19 })

it('lists design names once before stock units and shows their evaluated values', () => {
  const items = expressionNames(config, units, '')
  expect(items.take(3).map(item => item.name).toArray()).toEqual(['width1U', 'height1U', 'fingerPitch'])
  expect(items.filter(item => item.name === 'width1U').size).toBe(1)
  expect(items.first()?.value).toBe('18')
  expect(items.some(item => item.name === 'cx')).toBe(true)
})

it('matches non-contiguous characters and prefers the exact case of stock units', () => {
  expect(expressionNames(config, units, 'FgPt').first()?.name).toBe('fingerPitch')
  expect(expressionNames(config, units, 'u').first()?.name).toBe('u')
  expect(expressionNames(config, units, 'U').first()?.name).toBe('U')
  expect(expressionNames(config, units, 'notFound').size).toBe(0)
})

it('identifies only the completion token up to the caret', () => {
  expect(expressionQuery('2 * @wd + 1', 7)).toEqual({ start: 4, end: 7, query: 'wd' })
  expect(expressionQuery('@', 1)?.query).toBe('')
  expect(expressionQuery('@$def', 5)?.query).toBe('$def')
  expect(expressionQuery('width1U', 7)).toBeUndefined()
})

it('offers names in expression fields and leaves metadata and point references alone', () => {
  expect(expressionField(['points', 'key', 'shift', 1], 'u')).toBe(true)
  expect(expressionField(['variables', 'pitch'], 'cx')).toBe(true)
  expect(expressionField(['meta', 'author'], '')).toBe(false)
  expect(expressionField(['points', 'anchor', 'ref'], 'home')).toBe(false)
})

it('pairs arrow and command navigation without consuming plain letters', () => {
  expect(completionAction({ key: 'ArrowUp', metaKey: false })).toBe(-1)
  expect(completionAction({ key: 'p', metaKey: true })).toBe(-1)
  expect(completionAction({ key: 'ArrowDown', metaKey: false })).toBe(1)
  expect(completionAction({ key: 'n', metaKey: true })).toBe(1)
  expect(completionAction({ key: 'p', metaKey: false })).toBeUndefined()
})
