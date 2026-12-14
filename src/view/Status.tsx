export function Status({
  count,
  clipboard,
  error,
  pending,
  points,
  zones,
}: {
  count: number
  clipboard: number
  error: string
  pending: boolean
  points: number
  zones: number
}) {
  return (
    <footer>
      <span
        className={error ? 'error' : pending ? 'pending' : ''}
        role="status"
      >
        {error ? 'Check YAML' : pending ? 'Rendering…' : 'Ready'}
      </span>
      <span>
        {points} {points === 1 ? 'point' : 'points'}
      </span>
      <span>
        {zones} {zones === 1 ? 'zone' : 'zones'}
      </span>
      {count > 0 && <span>{count} selected</span>}
      {clipboard > 0 && <span>{clipboard} copied</span>}
      <span>mm</span>
      <span>Ergogen 4.3.0</span>
    </footer>
  )
}
