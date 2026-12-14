import type { Set } from 'immutable'
import type { pcbHandlers } from '../controllers/pcb'
import type { shapeHandlers } from '../controllers/shapes'
import type { ToolProps } from '../controllers/tools'
import { keyboardId } from '../models/layerTree'
import { Pcb, PcbPlacement } from './Pcb'
import { Shapes, ShapeSketch } from './Shapes'

type Props = ToolProps & {
  hidden: Set<string>
  faded?: Set<string>
  outlined?: Set<string>
  editing: boolean
  flipped: boolean
  shapes: ReturnType<typeof shapeHandlers>
  pcb: ReturnType<typeof pcbHandlers>
}

export function Scene(props: Props & { handles?: boolean }) {
  const faded = props.faded?.has(keyboardId) && !props.outlined?.size ? undefined : props.faded
  const pcb = <Pcb {...props} faded={faded} handlers={props.pcb} />
  return (
    <>
      <Shapes {...props} faded={faded} handlers={props.shapes} area="cases" />
      {!props.flipped && pcb}
      <Shapes {...props} faded={faded} handlers={props.shapes} area="outlines" />
      {props.flipped && pcb}
    </>
  )
}

export function SceneActions(props: Props) {
  return (
    <>
      <Scene {...props} handles />
      <PcbPlacement {...props} handlers={props.pcb} />
      <ShapeSketch {...props} handlers={props.shapes} />
    </>
  )
}
