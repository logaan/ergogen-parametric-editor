import { ArrowLeft, Keyboard, Search } from 'lucide-react'
import { shortcutAliases } from '../controllers/actions'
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

const keyLabels: Record<string, string> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Escape: 'Esc',
}

function Shortcut({ value }: { value?: string }) {
  if (!value) return null
  const keys = value.split('+').filter(Boolean)
  if (value.endsWith('+')) keys.push('+')
  return (
    <span className="command-key-chord" aria-label={value}>
      {keys.map((key, index) => (
        <kbd key={`${key}-${index}`}>{keyLabels[key] ?? key}</kbd>
      ))}
    </span>
  )
}

function shortcutsFor(value?: string) {
  return value
    ? [
        value,
        ...Object.keys(shortcutAliases).filter(
          (key) => shortcutAliases[key] === value,
        ),
      ]
    : []
}

function ShortcutList({ groups }: Pick<Props['handlers'], 'groups'>) {
  return (
    <>
      <p className="command-intro">
        Use <kbd>⌘</kbd> on Mac or <kbd>Ctrl</kbd> elsewhere for shortcuts
        marked <kbd>Mod</kbd>.
      </p>
      <div className="command-shortcuts">
        {groups.entrySeq().map(([name, actions]) => (
          <section key={name} className="command-shortcut-group">
            <h2>{name}</h2>
            <dl>
              {actions.map((action) => (
                <div key={action.id}>
                  <dt>{action.label}</dt>
                  <dd>
                    {shortcutsFor(action.shortcut).map((value, index) => (
                      <span key={value}>
                        {index > 0 && ' / '}
                        <Shortcut value={value} />
                      </span>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <section className="command-pointer-help" aria-label="Layers">
        <h2>Layers</h2>
        <p>
          Press <kbd>Shift</kbd>+<kbd>H</kbd> while focused on a layer to open
          its visibility options. Double-click the visibility button to hide or
          show the layer.
        </p>
      </section>
      <section className="command-pointer-help" aria-label="Side panels">
        <h2>Side panels</h2>
        <p>
          Drag the inside edge of Layers or Details to resize it. Double-click
          the edge to restore the default width.
        </p>
        <p>
          With the divider focused, press <kbd>←</kbd> or <kbd>→</kbd> to move
          it. Use <kbd>Home</kbd> for minimum width or <kbd>End</kbd> for
          maximum width.
        </p>
      </section>
      <section className="command-pointer-help" aria-label="Canvas navigation">
        <h2>Canvas navigation</h2>
        <p>
          Scroll horizontally or vertically to pan. With a mouse wheel, hold{' '}
          <kbd>Shift</kbd> to pan horizontally.
        </p>
        <p>
          Pinch to zoom around the pointer, or hold <kbd>Ctrl</kbd> or{' '}
          <kbd>⌘</kbd> while scrolling.
        </p>
      </section>
      <section className="command-pointer-help" aria-label="Canvas selection">
        <h2>Canvas selection</h2>
        <p>
          With several keyboards open, click a keyboard to select it and
          double-click to enter it. Drag a selected keyboard to move it, or drag
          the round handle to rotate it. Hold <kbd>Shift</kbd> while rotating to
          snap to 15° steps. Placement only affects the canvas.
        </p>
        <p>
          Click to select a zone. Double-click the zone to work with columns,
          then double-click a column to select individual keys. Click empty
          space or a faded item to clear the selection and return to zones.
        </p>
        <p>
          Drag across empty space to select a rectangle. Hold <kbd>Shift</kbd>{' '}
          to add to the selection or <kbd>Alt</kbd> to remove from it.
        </p>
      </section>
    </>
  )
}

function SearchActions({ state, handlers }: Pick<Props, 'state' | 'handlers'>) {
  const { index, results } = handlers
  return (
    <>
      <p className="command-intro">
        Find tools, select layers, and run editor commands.
      </p>
      <label className="command-search">
        <Search aria-hidden="true" />
        <input
          autoFocus
          aria-label="Search actions"
          title="Search actions. Use ↑ or ↓ to move through results, Enter to run, and Esc to go back."
          aria-controls="command-results"
          aria-activedescendant={
            index >= 0 ? 'command-option-' + index : undefined
          }
          aria-autocomplete="list"
          aria-expanded={results.length > 0}
          role="combobox"
          placeholder="Search actions…"
          spellCheck={false}
          value={state.query}
          onChange={handlers.onChange}
          onKeyDown={handlers.onSearchKey}
        />
      </label>
      <div className="command-results-panel">
        <div className="command-results-heading">
          <span role="status">
            {results.length} {results.length === 1 ? 'action' : 'actions'}
          </span>
          <div className="command-keys">
            <span>
              <Shortcut value="↑ ↓" /> Navigate
            </span>
            <span>
              <Shortcut value="Enter" /> Run
            </span>
          </div>
        </div>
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
              title={
                action.shortcut
                  ? `${action.label} (${shortcutsFor(action.shortcut).join(' or ')})`
                  : action.label
              }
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
          <p className="command-empty">
            No matching actions. Try a different name or workspace.
          </p>
        )}
      </div>
    </>
  )
}

export function Commands({ state, handlers }: Props) {
  if (!state.mode) return null
  const search = state.mode === 'search'
  return (
    <div
      className="commands-page"
      key={state.mode}
      onKeyDown={handlers.onKeyDown}
    >
      <header className="commands-header">
        <div className="commands-header-inner">
          <div className="commands-brand">
            <Keyboard aria-hidden="true" />
            Ergogen Studio
          </div>
          <button
            type="button"
            className="commands-back"
            autoFocus={!search}
            aria-keyshortcuts="Escape"
            title="Back (Esc)"
            onClick={handlers.onBack}
          >
            <ArrowLeft aria-hidden="true" /> Back
          </button>
        </div>
      </header>
      <main
        className="commands-main"
        data-page={state.mode}
        aria-labelledby="commands-title"
      >
        <h1 id="commands-title">
          {search ? 'Command search' : 'Keyboard shortcuts'}
        </h1>
        {search ? (
          <SearchActions state={state} handlers={handlers} />
        ) : (
          <ShortcutList groups={handlers.groups} />
        )}
      </main>
    </div>
  )
}
