import type { Vector } from './transform'

const escapes: Readonly<Record<string, string>> = { n: '\n', r: '\r', t: '\t' }

type Expression = string | Form
export type Form = Expression[]

export function forms(text: string): Form[] {
  const root: Form = []
  const stack = [root]
  for (const token of text.matchAll(/"(?:[^"\\]|\\.)*"|[()]|[^\s()"]+/g)) {
    const value = token[0]
    if (value === ')') {
      if (stack.length > 1) stack.pop()
      continue
    }
    const current = stack[stack.length - 1]
    if (value === '(') {
      const nested: Form = []
      current.push(nested)
      stack.push(nested)
    } else {
      current.push(
        value.startsWith('"')
          ? value
              .slice(1, -1)
              .replace(
                /\\(["\\nrt])/g,
                (_, char: string) => escapes[char] ?? char,
              )
          : value,
      )
    }
  }
  return children(root)
}

export function atom(form: Form, index: number, fallback = '') {
  const value = form[index]
  return typeof value === 'string' ? value : fallback
}

export function kind(form: Form) {
  return atom(form, 0)
}

export function children(form: Form) {
  return form.filter(Array.isArray)
}

export function parts(form: Form, name: string): Form[] {
  return children(form).filter((part) => kind(part) === name)
}

export function part(form: Form, name: string): Form {
  return (
    form.find(
      (value): value is Form => Array.isArray(value) && kind(value) === name,
    ) ?? []
  )
}

export function value(form: Form, name: string, fallback = '') {
  return atom(part(form, name), 1, fallback)
}

export function num(form: Form, index: number, fallback = 0) {
  const value = atom(form, index)
  return value && Number.isFinite(Number(value)) ? Number(value) : fallback
}

export function coordinate(form: Form): Vector {
  return { x: num(form, 1), y: num(form, 2) }
}

export function point(form: Form, key: string): Vector {
  return coordinate(part(form, key))
}

export function atoms(form: Form, start = 1) {
  return form
    .slice(start)
    .filter((item): item is string => typeof item === 'string')
}

export function enabled(form: Form, name: string) {
  const field = part(form, name)
  return form.includes(name) || (field.length > 0 && value(form, name) !== 'no')
}

export function layerOf(form: Form) {
  return value(form, 'layer')
}

export function layersOf(form: Form) {
  const explicit = atoms(part(form, 'layers'))
  const single = layerOf(form)
  return explicit.length ? explicit : single ? [single] : []
}

function stable(value: Expression): Expression {
  return Array.isArray(value)
    ? value
        .filter(
          (child) =>
            !Array.isArray(child) ||
            !['uuid', 'tstamp', 'tedit'].includes(kind(child)),
        )
        .map(stable)
    : value
}

export function formKey(form: Form) {
  return JSON.stringify(stable(form))
}

export function componentReference(form: Form) {
  if (!['footprint', 'module'].includes(kind(form))) return undefined
  const modern = parts(form, 'property').find(
    (property) => atom(property, 1) === 'Reference',
  )
  if (modern) return atom(modern, 2) || undefined
  const legacy = parts(form, 'fp_text').find(
    (text) => atom(text, 1) === 'reference',
  )
  return legacy ? atom(legacy, 2) || undefined : undefined
}
