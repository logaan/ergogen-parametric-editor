import { List } from 'immutable'
import type { ChangeEvent, FormEvent, MouseEvent } from 'react'
import type { Board, Config } from '../models/design'
import { scalar } from '../models/fields'
import {
  addDefinition,
  addInheritance,
  adjustInheritance,
  concatExpression,
  concatOperand,
  effectiveParameters,
  stockUnits,
  stringList,
} from '../models/preprocess'
import { write, type Path } from '../models/tree'

type Button = MouseEvent<HTMLButtonElement>
type Next = (config: Config) => void

function pathOf(element: HTMLElement): Path {
  return JSON.parse(element.dataset.path!) as Path
}

function value(data: FormData, key: string) {
  return String(data.get(key) ?? '')
}

function savedArguments(args: unknown) {
  return List.isList(args) ? args : List()
}

function writeParameters(config: Config, field: Path, params: readonly string[]) {
  const path = [...field, '$params']
  return params.length ? write(config, path, params) : config.deleteIn(path)
}

function appendParameter(config: Config, field: Path, name: string) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name))
    throw Error('Use a parameter token such as WIDTH or GRID_SIZE')
  const current = effectiveParameters(config, field)
  if (current.includes(name)) throw Error('That parameter is already listed')
  const next = writeParameters(config, field, [...current, name])
  const args = config.getIn([...field, '$args'])
  return List.isList(args) ? write(next, [...field, '$args'], args.push('')) : next
}

function removeParameter(config: Config, field: Path, index: number) {
  const params = List(stringList(config.getIn([...field, '$params']))).delete(index)
  const next = writeParameters(config, field, params.toArray())
  const path = [...field, '$args']
  const args = config.getIn(path)
  if (!List.isList(args)) return next
  return params.size ? write(next, path, args.delete(index)) : next.deleteIn(path)
}

function targetValue(config: Config, field: Path, data: FormData) {
  const target = value(data, 'target').trim()
  if (!target || target.includes('.')) throw Error('Choose a property name without dots')
  const path = [...field, target]
  const first = concatOperand(value(data, 'first-kind'), value(data, 'first'))
  const second = concatOperand(value(data, 'second-kind'), value(data, 'second'))
  return write(config, path, concatExpression(first, second))
}

export function preprocessingHandlers(config: Config, board: Board, update: Next, fail: (error: unknown) => void) {
  function apply(build: () => Config) {
    try {
      update(build())
    } catch (error) {
      fail(error)
    }
  }

  function form(event: FormEvent<HTMLFormElement>, transform: (field: Path, data: FormData) => Config) {
    event.preventDefault()
    const target = event.currentTarget
    const form = new FormData(target)
    apply(() => {
      const next = transform(pathOf(target), form)
      target.reset()
      return next
    })
  }

  return {
    addDefinition(event: FormEvent<HTMLFormElement>) {
      const clone = event.currentTarget.dataset.clone === 'true'
      form(event, (field, data) => addDefinition(config, value(data, 'name').trim(), clone ? field : undefined))
    },
    addInheritance(event: FormEvent<HTMLFormElement>) {
      form(event, (field, data) => addInheritance(config, field, value(data, 'source').trim()))
    },
    changeInheritance(event: Button) {
      const target = event.currentTarget
      const field = pathOf(target)
      const index = Number(target.dataset.index)
      const step = target.dataset.step
      apply(() => adjustInheritance(config, field, index, step ? Number(step) : undefined))
    },
    addParameter(event: FormEvent<HTMLFormElement>) {
      form(event, (field, data) => appendParameter(config, field, value(data, 'name').trim()))
    },
    removeParameter(event: Button) {
      const target = event.currentTarget
      apply(() => removeParameter(config, pathOf(target), Number(target.dataset.index)))
    },
    toggleArguments(event: Button) {
      const field = pathOf(event.currentTarget)
      const path = [...field, '$args']
      apply(() => config.hasIn(path)
        ? config.deleteIn(path)
        : write(config, path, effectiveParameters(config, field).map(() => '')),
      )
    },
    argument(event: ChangeEvent<HTMLInputElement>) {
      const field = pathOf(event.currentTarget)
      const index = Number(event.currentTarget.dataset.index)
      const path = [...field, '$args']
      const args = savedArguments(config.getIn(path))
      const replacement = scalar(event.currentTarget.value, args.get(index), [...path, index])
      apply(() => write(config, path, args.set(index, replacement)))
    },
    skip(event: ChangeEvent<HTMLSelectElement>) {
      const field = [...pathOf(event.currentTarget), '$skip']
      const state = event.currentTarget.value
      apply(() => state === 'inherit' ? config.deleteIn(field) : write(config, field, state === 'true'))
    },
    concat(event: FormEvent<HTMLFormElement>) {
      form(event, (field, data) => targetValue(config, field, data))
    },
    override(event: Button) {
      const field = pathOf(event.currentTarget)
      const value = board.resolved?.getIn(field)
      if (value !== undefined) apply(() => write(config, field, value))
    },
    unset(event: Button) {
      const field = pathOf(event.currentTarget)
      apply(() => write(config, field, '$unset'))
    },
    overrideUnit(event: Button) {
      const unit = event.currentTarget.dataset.unit as keyof typeof stockUnits
      const value = stockUnits[unit]
      if (value !== undefined) apply(() => write(config, ['units', unit], value))
    },
  }
}
