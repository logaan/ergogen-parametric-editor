import type { Set } from 'immutable'
import type { pcbHandlers } from '../controllers/pcb'
import type { shapeHandlers } from '../controllers/shapes'
import type { ToolProps } from '../controllers/tools'
import { Pcb, PcbPlacement } from './Pcb'
import { Shapes, ShapeSketch } from './Shapes'

type Props = ToolProps & {
  hidden: Set<string>
  editing: boolean
  flipped: boolean
  shapes: ReturnType<typeof shapeHandlers>
  pcb: ReturnType<typeof pcbHandlers>
}

export function Scene(props: Props & { handles?: boolean }) {
  const pcb = <Pcb {...props} handlers={props.pcb} />
  return (
    <>
      <Shapes {...props} handlers={props.shapes} area="cases" />
      {!props.flipped && pcb}
      <Shapes {...props} handlers={props.shapes} area="outlines" />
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
