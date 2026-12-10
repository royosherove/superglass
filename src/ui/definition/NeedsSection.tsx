import { useMemo } from 'react'
import type { NodeItem } from '../../model/types'
import { KeptSection } from '../inspector/KeptSection'
import { PartBody } from '../inspector/PartBody'
import { PART, PART_TITLE } from '../inspector/partNames'
import { usePartsShown } from '../inspector/shapeParts'
import type { PartSelection } from '../inspector/shapeParts'

interface NeedsSectionProps {
  nodes: NodeItem[]
  /** The interface is AI factory. */
  factory: boolean
  /** A connector is selected too. */
  together: boolean
}

/**
 * The right bar's frame round the part "What it needs": a section under the list's title, in the panel only
 * while the list has the part for the selected shapes. It comes and goes with the selection, so it notes how it
 * was folded.
 */
export function NeedsSection({ nodes, factory, together }: NeedsSectionProps) {
  const selection = useMemo<PartSelection>(() => ({ nodes, ids: nodes.map((node) => node.id), factory, together }), [nodes, factory, together])
  if (!usePartsShown(selection).has(PART.needs)) return null
  return (
    <KeptSection fold="needs" title={PART_TITLE.needs}>
      <PartBody part={PART.needs} selection={selection} />
    </KeptSection>
  )
}
