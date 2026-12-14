import { describe, expect, it } from 'vitest'
import { commandHandlers, initialCommands, searchActions, type Action } from '../src/controllers/commands'

const actions: Action[] = [
  { id: 'open', label: 'Open configuration', group: 'Files', shortcut: 'O' },
  { id: 'zone', label: 'Add zone', group: 'Points', shortcut: 'Z' },
  { id: 'zoom', label: 'Zoom in', group: 'View', shortcut: '+' },
  { id: 'view', label: 'Show points workspace', group: 'Workspaces' },
  { id: 'copy', label: 'Copy selection', group: 'Edit', disabled: true },
]

describe('command search', () => {
  it('keeps action order when the query is empty', () => {
    expect(searchActions(actions, ' ').map(action => action.id)).toEqual(actions.map(action => action.id))
  })

  it('ranks matching labels ahead of group matches', () => {
    expect(searchActions(actions, 'POINTS').map(action => action.id)).toEqual(['view', 'zone'])
  })

  it('matches non-contiguous characters and multiple words', () => {
    expect(searchActions(actions, 'az')[0]?.id).toBe('zone')
    expect(searchActions(actions, 'zone add')[0]?.id).toBe('zone')
    expect(searchActions(actions, 'zq3')).toEqual([])
  })

  it('shows disabled commands without selecting them', () => {
    const state = initialCommands.merge({ mode: 'search', query: 'copy' })
    const handlers = commandHandlers(state, () => {}, actions, () => {})
    expect(handlers.results).toEqual([actions[4]])
    expect(handlers.index).toBe(-1)
  })

  it('collects all labeled shortcuts by action group for help', () => {
    const handlers = commandHandlers(initialCommands.set('mode', 'help'), () => {}, actions, () => {})
    expect(handlers.groups.toJS()).toEqual({ Files: [actions[0]], Points: [actions[1]], View: [actions[2]] })
  })
})
