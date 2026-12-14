import type { Set } from 'immutable'
import type { pcbHandlers } from '../controllers/pcb'
import type { shapeHandlers } from '../controllers/shapes'
import type { ToolProps } from '../controllers/tools'
import { Pcb, PcbPlacement } from './Pcb'
import { Shapes, ShapeSketch } from './Shapes'

type Props = ToolProps & {
  hidden: Set<string>
  editing: boolean
  shapes: ReturnType<typeof shapeHandlers>
  pcb: ReturnType<typeof pcbHandlers>
}

export function Scene(props: Props) {
  return (
    <>
      <Shapes {...props} area="cases" handlers={props.shapes} />
      <Pcb {...props} handlers={props.pcb} />
      <Shapes {...props} area="outlines" handlers={props.shapes} />
    </>
  )
}

export function SceneActions(props: Props) {
  return (
    <>
      <Shapes {...props} area="cases" handlers={props.shapes} handles />
      <Pcb {...props} handlers={props.pcb} handles />
      <Shapes {...props} area="outlines" handlers={props.shapes} handles />
      <PcbPlacement {...props} handlers={props.pcb} />
      <ShapeSketch {...props} handlers={props.shapes} />
    </>
  )
}
