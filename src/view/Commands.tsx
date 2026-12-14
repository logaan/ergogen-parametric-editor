import { Command, Search, X } from 'lucide-react'
import type {
  Action,
  CommandsState,
  commandHandlers,
} from '../controllers/commands'
import './commands.css'

type Props = {
  state: CommandsState
  actions: Action[]
  handlers: ReturnType<typeof commandHandlers>
}

function Shortcut({ value }: { value?: string }) {
  if (!value) return null
  return <kbd>{value}</kbd>
}

function ShortcutList({ groups }: Pick<Props['handlers'], 'groups'>) {
  return (
    <>
      <div className="command-tips">
        <p>
          Mod means ⌘ on Mac and Ctrl elsewhere. Text fields keep their native
          editing shortcuts.
        </p>
        <p>
          Drag empty space to select. Shift adds and Alt removes. Double-click
          to enter a group and click outside to go up.
        </p>
      </div>
      <div className="command-shortcuts">
        {groups.entrySeq().map(([name, actions]) => (
          <section key={name}>
            <h3>{name}</h3>
            <dl>
              {actions.map((action) => (
                <div key={action.id}>
                  <dt>{action.label}</dt>
                  <dd>
                    <Shortcut value={action.shortcut} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </>
  )
}

function SearchActions({ state, handlers }: Pick<Props, 'state' | 'handlers'>) {
  const { index, results } = handlers
  return (
    <>
      <label className="command-search">
        <Search aria-hidden="true" />
        <input
          autoFocus
          aria-label="Search actions"
          aria-controls="command-results"
          aria-activedescendant={
            index >= 0 ? 'command-option-' + index : undefined
          }
          aria-autocomplete="list"
          aria-expanded="true"
          role="combobox"
          placeholder="Search actions…"
          spellCheck={false}
          value={state.query}
          onChange={handlers.onChange}
        />
      </label>
      <div
        id="command-results"
        className="command-results"
        role="listbox"
        aria-label="Actions"
      >
        {results.map((action, position) => (
          <button
            key={action.id}
            id={'command-option-' + position}
            type="button"
            role="option"
            data-action={action.id}
            tabIndex={-1}
            disabled={action.disabled}
            aria-selected={position === index}
            onClick={handlers.onChoose}
          >
            <span className="command-result-name">
              {action.label}
              <small>{action.group}</small>
            </span>
            <Shortcut value={action.shortcut} />
          </button>
        ))}
      </div>
      {!results.length && (
        <p className="command-empty" role="status">
          No matching actions
        </p>
      )}
      <div className="command-keys">
        <Shortcut value="↑ ↓" /> Navigate <Shortcut value="Enter" /> Run{' '}
        <Shortcut value="Esc" /> Close
      </div>
    </>
  )
}

export function Commands({ state, handlers }: Props) {
  if (!state.mode) return null
  const search = state.mode === 'search'
  return (
    <dialog
      className="command-dialog"
      aria-labelledby="command-dialog-title"
      ref={handlers.dialogRef}
      onKeyDown={handlers.onKeyDown}
      onCancel={handlers.onClose}
      onClick={handlers.onBackdrop}
    >
      <div className="command-content">
        <div className="command-heading">
          <h2 id="command-dialog-title">
            <Command aria-hidden="true" />
            {search ? 'Command search' : 'Keyboard shortcuts'}
          </h2>
          <button
            className="command-close"
            type="button"
            aria-label="Close"
            onClick={handlers.onClose}
          >
            <X aria-hidden="true" />
          </button>
        </div>
        {search ? (
          <SearchActions state={state} handlers={handlers} />
        ) : (
          <ShortcutList groups={handlers.groups} />
        )}
      </div>
    </dialog>
  )
}
