import { createContext, useContext, useId, type ComponentProps } from 'react'
import { revealOption, type completionHandlers } from '../controllers/completion'
import './completion.css'

type Controls = ReturnType<typeof completionHandlers>
export const Completions = createContext<Controls | null>(null)
const keys = '↑/↓ or ⌘P/⌘N to navigate, Enter or Tab to insert, Esc to cancel'

function completionProps(controls: Controls, value: ComponentProps<'input'>['value']) {
  const { current, items, keyDown, cancel } = controls
  if (!current || !items) return
  return {
    value: value === undefined ? undefined : current.value,
    'aria-controls': 'expression-list',
    'aria-activedescendant': items.size ? 'expression-' + current.index : undefined,
    onKeyDown: keyDown,
    onBlur: cancel,
  }
}

export function ExpressionInput(props: ComponentProps<'input'>) {
  const id = useId()
  const controls = useContext(Completions)
  const active = controls?.current?.id === id ? controls : null
  return (
    <input {...props} id={id} data-expression="" autoComplete="off" spellCheck={false}
      title={props.title + ' · @ for units and variables (' + keys + ')'}
      role="combobox" aria-autocomplete="list" aria-expanded={!!active}
      {...(active && completionProps(active, props.value))} />
  )
}

export function Suggestions({ current, items, choose }: Controls) {
  if (!current || !items) return null
  const { left, top, above } = current
  return (
    <div className="expression-list" id="expression-list" role="listbox" aria-label="Units and variables"
      style={{ left, top, transform: above ? 'translateY(-100%)' : undefined }}>
      {!items.size && <div role="status">No matching units or variables</div>}
      {items.map(({ name, value }, index) => (
        <div role="option" key={name} id={'expression-' + index} data-name={name}
          ref={index === current.index ? revealOption : undefined}
          aria-selected={index === current.index} onMouseDown={choose}
          title={'Insert ' + name + ' · ' + keys}>
          <strong>{name}</strong><span>{value}</span>
        </div>
      ))}
    </div>
  )
}
