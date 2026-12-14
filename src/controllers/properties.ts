import { List } from 'immutable'
import type { ChangeEvent, FormEvent, MouseEvent } from 'react'
import {
  additional,
  editable,
  labelAssignedPins,
  listAddition,
  renameNode,
  scalar,
  writeProperty,
} from '../models/fields'
import {
  appendPart,
  create,
  startOutline,
  reorder,
  workspacePath,
  type Change,
  type Workspace,
} from '../models/objects'
import { bindingSides, layoutOrigin, onlyColumnRow } from '../models/points'
import { isKeyDefaults, type Path } from '../models/tree'
import { preprocessingHandlers } from './preprocessProperties'
import type { ToolProps } from './tools'
import { placementHandlers } from './placementFields'
import { anchorHandlers } from './anchorFields'

type Click = MouseEvent<HTMLButtonElement>
type Input = ChangeEvent<HTMLSelectElement | HTMLInputElement | HTMLTextAreaElement>
const parsePath = (raw: string) => JSON.parse(raw) as Path
const target = (event: Click | Input) =>
  parsePath(event.currentTarget.dataset.path!)
const data = (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault()
  return new FormData(event.currentTarget)
}

function convert(kind: string, previous: unknown, first: string): unknown {
  const defaults: Record<string, unknown> = {
    map: {},
    list: [],
    number: 0,
    boolean: true,
    text: '',
    all: true,
    filter: first,
    anchor: { ref: first },
    uniform: List.isList(previous) ? previous.first() ?? 0 : previous,
    margins: [previous, previous, previous, previous],
    pair: [previous, previous],
    pathList: [previous],
    axis: { ref: first, distance: 20 },
    tags: ['key'],
    filters: [first],
  }
  return defaults[kind]
}

export function propertiesHandlers(props: ToolProps, preparePick?: () => void) {
  const { tool, board, path, config, commit, setTool, choose } = props
  const source = editable(tool.edits ?? config, path, board.resolved)
  const fail = (error: unknown) => setTool(tool.set('error', String(error)))
  function applyChange(build: () => Change, kind?: 'rename') {
    try {
      const change = build()
      commit(change.config, change.path, kind)
    } catch (error) {
      fail(error)
    }
  }
  function setDraft(next: typeof source) {
    setTool(tool.merge({ edits: next, anchorPick: null, error: '' }))
    commit(next, path, 'fields')
  }
  function edit(field: Path, value: unknown) {
    try {
      setDraft(writeProperty(source, field, value))
    } catch (error) {
      fail(error)
    }
  }
  function customValue(values: FormData, field: Path, name: string) {
    const value = values.get('value')
    if (typeof value === 'string') return scalar(value.trim() || '0', undefined, [...field, name])
    const kind = String(values.get('kind'))
    if (kind.startsWith('copy:')) return source.getIn([...field, kind.slice(5)])
    return convert(kind, undefined, board.keys.first()?.name ?? '')
  }
  function createPart(kind: string) {
    applyChange(() => create(config, board, path, kind))
  }
  return {
    placement: placementHandlers(props, source, setDraft),
    anchors: anchorHandlers(props, source, edit, setDraft, preparePick),
    preprocessing: preprocessingHandlers(source, board, setDraft, fail),
    labelPins() {
      setDraft(labelAssignedPins(source, path))
    },
    mirrorReference(event: ChangeEvent<HTMLSelectElement>) {
      edit([...path, 'mirror'], { ref: event.currentTarget.value, distance: 20 })
    },
    bindingSide(event: ChangeEvent<HTMLInputElement>) {
      const field = target(event)
      const index = Number(event.currentTarget.dataset.side)
      const sides = bindingSides(source.getIn(field) ?? 0)
      const raw = event.currentTarget.value
      edit(field, sides.set(index, raw === '' ? -1 : scalar(raw, sides.get(index), field)))
    },
    originValue(event: ChangeEvent<HTMLInputElement>) {
      const field = target(event)
      const index = Number(event.currentTarget.dataset.axis)
      const pair = layoutOrigin(source, path)
      const value = scalar(event.currentTarget.value, pair.get(index), field)
      edit(field, pair.set(index, value))
    },
    layoutValue(event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) {
      const field = target(event)
      const value = event.currentTarget.value
      if (!value) setDraft(source.deleteIn(field))
      else edit(field, scalar(value, source.getIn(field), field))
    },
    onlyRow(event: Click) {
      setDraft(onlyColumnRow(source, path, event.currentTarget.dataset.row!))
    },
    toggleRow(event: ChangeEvent<HTMLInputElement>) {
      edit(target(event), !event.currentTarget.checked)
    },
    selectObject(event: Click) {
      choose(target(event))
    },
    newOutline(event: FormEvent<HTMLFormElement>) {
      const values = data(event)
      const name = String(values.get('outline')).trim()
      const kind = String(values.get('kind'))
      applyChange(() => startOutline(config, board, name, kind))
      event.currentTarget.reset()
    },
    create(event: Click) {
      createPart(event.currentTarget.dataset.kind!)
    },
    addPart(event: ChangeEvent<HTMLSelectElement>) {
      createPart(event.currentTarget.value)
    },
    change(event: Input) {
      const field = target(event)
      const input = event.currentTarget
      const value =
        input instanceof HTMLInputElement && input.type === 'checkbox'
          ? input.checked
          : scalar(input.value, source.getIn(field), field)
      edit(field, value)
    },
    addField(event: ChangeEvent<HTMLSelectElement>) {
      const field = target(event)
      const key = event.currentTarget.value
      const property = [...field, key]
      const value = board.resolved?.getIn(property) ?? additional(source, field, key, board)
      if (field.length === 1 && field[0] === 'points' && key === 'key')
        return applyChange(() => ({ config: writeProperty(source, property, value), path: property }))
      edit(property, value)
    },
    changeType(event: ChangeEvent<HTMLSelectElement>) {
      const field = target(event)
      edit(
        field,
        convert(
          event.currentTarget.value,
          source.getIn(field),
          board.keys.first()?.name ?? '',
        ),
      )
    },
    append(event: Click) {
      const field = target(event)
      const group = source.getIn(field)
      if (List.isList(group))
        edit([...field, group.size], listAddition(source, field, board))
    },
    remove(event: Click) {
      setDraft(source.deleteIn(target(event)))
    },
    custom(event: FormEvent<HTMLFormElement>) {
      const values = data(event)
      const field = parsePath(event.currentTarget.dataset.path!)
      const name = String(values.get('field')).trim()
      if (!name || name.includes('.') || source.hasIn([...field, name]))
        return fail('Choose a new field name without dots')
      edit([...field, name], customValue(values, field, name))
      event.currentTarget.reset()
      if (values.has('value')) event.currentTarget.querySelector('input')?.focus()
    },
    rename(event: FormEvent<HTMLFormElement>) {
      const input = data(event)
      const name = String(input.get('name')).trim()
      const field = parsePath(event.currentTarget.dataset.path!)
      applyChange(() => ({
        config: renameNode(props.pendingFields ?? config, field, name),
        path: [...field.slice(0, -1), name, ...path.slice(field.length)],
      }), 'rename')
    },
    duplicatePart() {
      applyChange(() => appendPart(config, path.slice(0, -1), config.getIn(path)))
    },
    move(event: Click) {
      applyChange(() =>
        reorder(
          config,
          target(event),
          Number(event.currentTarget.dataset.step),
        ),
      )
    },
    removeObject(event: Click) {
      const field = target(event)
      const next = config.deleteIn(field)
      const parent = field.slice(0, -1)
      const fallback = workspacePath(next, path[0] as Workspace)
      const group = path[0] === 'points' ? 3 : 2
      applyChange(() => ({
        config: next,
        path: isKeyDefaults(field)
          ? parent
          : parent.length >= group ? path.slice(0, group) : fallback,
      }))
    },
  }
}

export type PropertyHandlers = ReturnType<typeof propertiesHandlers>
