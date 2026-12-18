import { PART_MARK } from './partNames'
import type { PartId, PartView } from './partNames'
import { SHAPE_PARTS, usePartsShown } from './shapeParts'
import type { PartSelection } from './shapeParts'

interface PartBodyProps {
  part: PartId
  selection: PartSelection
  /** The right bar unless said otherwise. */
  view?: PartView
}

/**
 * THE ONE WAY a view mounts the fields of a part of what a shape has (shapeParts.tsx): nothing where the list says
 * the part is not there for the selection; else the fields inside an element that says which part they are
 * (`data-part`) and takes no box. The fields are keyed by the ids: they are never reused for other shapes, and a
 * draft belongs to the shapes it was typed for.
 */
export function PartBody({ part, selection, view = 'bar' }: PartBodyProps) {
  const shown = usePartsShown(selection, view).has(part)
  const Body = SHAPE_PARTS.find((each) => each.id === part)?.Body
  if (!shown || !Body) return null
  return (
    <div data-part={part} style={PART_MARK}>
      <Body key={selection.ids.join(' ')} nodes={selection.nodes} ids={selection.ids} view={view} />
    </div>
  )
}
