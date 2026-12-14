import type {
  ChangeEvent,
  Dispatch,
  KeyboardEvent,
  SetStateAction,
} from 'react'
import type { Grid } from '../models/grid'

export function gridHandlers(
  setGrid: Dispatch<SetStateAction<Grid>>,
) {
  function toggleSnap() {
    setGrid((current) => current.set('snap', !current.snap))
  }

  function toggleControls() {
    setGrid((current) => current.set('expanded', !current.expanded))
  }

  function onDivisions(
    event: ChangeEvent<HTMLInputElement | HTMLSelectElement>,
  ) {
    const count = Number(event.currentTarget.value)
    if (count === 4 || count === 8 || count === 10)
      setGrid((current) => current.set('divisions', count))
  }

  function onDiscreteKey(
    event: KeyboardEvent<HTMLInputElement | HTMLSelectElement>,
  ) {
    if (
      event.key.toLowerCase() !== 's' ||
      event.altKey ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey
    )
      return
    event.preventDefault()
    event.stopPropagation()
    if (!event.repeat) toggleSnap()
  }

  return {
    toggleSnap,
    toggleControls,
    onDivisions,
    onDiscreteKey,
  }
}
