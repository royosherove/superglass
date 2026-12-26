import type { ID, NodeItem } from '../../model/types'
import { MissingNote } from './MissingNote'
import { NeedsBody } from './NeedsPart'

/** The part "What it needs" as a view draws it: the rows of the slots, then what the definition file leaves out of them. */
export function DefinitionBody({ nodes, ids }: { nodes: NodeItem[]; ids: ID[] }) {
  return (
    <>
      <NeedsBody nodes={nodes} />
      <MissingNote ids={ids} />
    </>
  )
}
