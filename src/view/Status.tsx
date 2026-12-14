export function Status({
  count,
  clipboard,
  error,
  pending,
}: {
  count: number
  clipboard: number
  error: string
  pending: boolean
}) {
  const renderState = error ? 'error' : pending ? 'pending' : 'ready'
  return (
    <footer data-render-state={renderState}>
      <span className="studio-attribution">
        <a
          href="https://github.com/logaan/ergogen-parametric-editor"
          title="View the ergogen-parametric-editor repository on GitHub (opens in a new tab)"
          target="_blank"
          rel="noopener noreferrer"
        >
          <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d="M8 0a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
          </svg>
          ergogen-parametric-editor
        </a>
        {' by '}
        <a
          href="https://github.com/logaan"
          title="View Logan Campbell’s GitHub profile (opens in a new tab)"
          target="_blank"
          rel="noopener noreferrer"
        >
          Logan Campbell
        </a>
      </span>
      <span className="render-status" role="status">
        {error ? 'Check YAML' : pending ? 'Rendering…' : ''}
      </span>
      {count > 0 && <span>{count} selected</span>}
      {clipboard > 0 && <span>{clipboard} copied</span>}
      <span className="studio-version">Ergogen 4.3.0</span>
    </footer>
  )
}
