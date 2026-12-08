import { useMemo } from 'react'
import type { NodeItem } from '../../model/types'
import { FileSection } from '../fileShape/FileSection'
import { cx, Section } from '../kit'
import { Lead } from './fields'
import { KeptSection } from './KeptSection'
import { PART, PART_TITLE } from './partNames'
import type { PartId } from './partNames'
import { LookSection } from './RunSections'
import { ShapeColours } from './shapeBodies'
import { PartBody } from './PartBody'
import { usePartsShown } from './shapeParts'
import type { PartSelection } from './shapeParts'

/**
 * The sections shown while shapes are selected: how they look, the diagram inside (one shape only), where
 * they are, which layer they are on and, in the Basic interface, last, what they do in the data flow. (In AI
 * factory what they do in a run comes before all of these: RunSections.tsx.)
 *
 * In Basic how they look comes first, straight under the panel's header (which already says "Shape"). In AI
 * factory it has a title of its own, "Look", because it follows the run properties there. When connectors
 * are selected as well it moves into a section of its own, so the two kinds can be told apart.
 *
 * The section frames stay mounted (hidden) when they do not apply, so a section the user folded stays
 * folded. THESE ARE THE FRAMES ALONE: which part is there for the selection, what it is called and its fields
 * come from the list of parts (shapeParts.tsx), which the dialog of a shape's options draws from too.
 */

interface ShapeSectionsProps {
  nodes: NodeItem[]
  /** Shapes and connectors are selected together: show only what is worth changing on many things at once. */
  essentials: boolean
  /** The interface is AI factory: no "Data flow", and the look under a title of its own. */
  factory: boolean
}

export function ShapeSections({ nodes, essentials, factory }: ShapeSectionsProps) {
  const selection = useMemo<PartSelection>(() => ({ nodes, ids: nodes.map((n) => n.id), factory, together: essentials }), [nodes, factory, essentials])
  const shows = usePartsShown(selection)
  const off = (part: PartId) => cx(!shows.has(part) && 'insp-off')
  const key = selection.ids.join(' ')
  // The name and the colours are one group of the panel: they come and go together.
  const look = (
    <>
      <PartBody part={PART.name} selection={selection} />
      <PartBody part={PART.colours} selection={selection} />
    </>
  )
  const withConnectors = nodes.length > 0 && essentials
  return (
    <>
      {shows.has(PART.file) && <FileSection key={key} node={nodes[0]} />}
      {factory ? (
        <LookSection title={PART_TITLE.name} after="Shape" shown={shows.has(PART.name)}>
          {look}
        </LookSection>
      ) : (
        shows.has(PART.name) && <Lead>{look}</Lead>
      )}
      {/* With connectors selected too: the colours alone. It is the panel's own form and no part of the list. */}
      <Section title="Shapes" collapsible className={cx(!withConnectors && 'insp-off')}>
        {withConnectors && <ShapeColours key={key} nodes={nodes} ids={selection.ids} />}
      </Section>
      {/* Mounted for a Diagram shape alone: for every other selection the panel holds what it held before. */}
      {shows.has(PART.linked) && (
        <Section title={PART_TITLE.linked} collapsible>
          <PartBody part={PART.linked} selection={selection} />
        </Section>
      )}
      <Section title={PART_TITLE.inside} collapsible className={off(PART.inside)}>
        <PartBody part={PART.inside} selection={selection} />
      </Section>
      <Section title={PART_TITLE.geometry} collapsible className={off(PART.geometry)}>
        <PartBody part={PART.geometry} selection={selection} />
      </Section>
      <Section title={PART_TITLE.placement} collapsible className={off(PART.placement)}>
        <PartBody part={PART.placement} selection={selection} />
      </Section>
      {/* In Basic alone. The frame leaves the panel with the interface, and so notes how it was folded (KeptSection.tsx). */}
      {!factory && (
        <KeptSection fold="flow-shapes" title={PART_TITLE.flow} className={off(PART.flow)}>
          <PartBody part={PART.flow} selection={selection} />
        </KeptSection>
      )}
    </>
  )
}
