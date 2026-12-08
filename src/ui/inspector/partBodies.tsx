import type { EdgeItem, ID, NodeItem } from '../../model/types'
import { useDecisionsAbout } from '../decisions/about'
import { DecisionRows } from '../decisions/DecisionsFold'
import { ExplainSection } from '../explain/ExplainSection'
import { FileFacts } from '../fileShape/FileSection'
import { MarkRow } from '../workMark/MarkRow'
import { DiagramInside } from './DiagramInside'
import { LinkedDiagram } from './LinkedDiagram'
import type { PartView } from './partNames'
import { ShapeRunBody } from './RunSections'
import { Flow } from './shapeBodies'

/**
 * The fields of the parts of what a shape has (shapeParts.tsx) that stand in a file of their own already: each of
 * these hands that file's component what the list hands every part's fields, and nothing more.
 */

/** What a part's fields are handed: the selected shapes, and which of the two views draws them. */
export interface BodyProps {
  nodes: NodeItem[]
  ids: ID[]
  view: PartView
}

/** A part of shapes is about no connector: one list for every drawing of it, so that nothing is reckoned anew. */
const NO_EDGES: EdgeItem[] = []
const NO_EDGE_IDS: readonly ID[] = []

export function RunBody({ ids }: BodyProps) {
  return <ShapeRunBody ids={ids} only="run" />
}

export function AboutBody({ ids }: BodyProps) {
  return <ShapeRunBody ids={ids} only="about" />
}

/** In the right bar the explanation keeps its own section (which serves connectors too); a dialog has a frame of its own for it. */
export function ExplainBody({ nodes, view }: BodyProps) {
  return <ExplainSection nodes={nodes} edges={NO_EDGES} bare={view === 'dialog'} />
}

export function DecisionsBody({ ids }: BodyProps) {
  return <DecisionRows records={useDecisionsAbout(ids, NO_EDGE_IDS)} selected />
}

export function FileBody({ nodes }: BodyProps) {
  return <FileFacts node={nodes[0]} />
}

export function InsideBody({ nodes }: BodyProps) {
  return <DiagramInside node={nodes[0]} />
}

export function LinkedBody({ nodes }: BodyProps) {
  return <LinkedDiagram key={nodes[0].id} node={nodes[0]} />
}

/** What leaves the shapes looks like (ui/workMark), then what they do in Basic's data flow. */
export function FlowBody({ nodes, ids }: BodyProps) {
  return (
    <>
      <MarkRow nodeIds={ids} />
      <Flow nodes={nodes} ids={ids} />
    </>
  )
}
