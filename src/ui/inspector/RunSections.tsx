import type { ReactNode } from 'react'
import type { ID } from '../../model/types'
import { Boundary } from '../Boundary'
import { useInspectorSections } from '../factory/slots'
import type { InspectorSections } from '../factory/slots'
import { cx } from '../kit'
import { KeptSection } from './KeptSection'
import { PART, PART_MARK, PART_TITLE } from './partNames'
import { useSameList } from './sameList'

/**
 * What the panel shows in the AI factory interface where Basic has its "Data flow" sections: what the selection
 * does in a run (docs/design/ai-factory-core.md, 1.5 and 8.2), and, while nothing is selected, what is said of
 * the factory as a whole. In AI factory these come first in the panel, above how things look, which there goes
 * under a title of its own (section 11 of the design).
 *
 * The frames are the panel's: sections like its others, which stay mounted for as long as the interface is AI
 * factory, so that they remember being folded. (In Basic they are not in the panel at all, as "Data flow" is not
 * in AI factory.) The fields are the Build view's. It hands them over through the slot registry
 * (ui/factory/slots.ts): one component for shapes, one for connectors and one for the factory, and they are
 * shown in every view. Until it has brought those for shapes or for connectors a quiet line stands in their
 * place; of the factory nothing is said until then.
 *
 * What the fields for shapes and for connectors can count on:
 * - they are given the ids of the selected shapes (or connectors), in the order they were selected, and only
 *   ids of things that exist;
 * - they are mounted afresh for every selection, like the fields of every other section, so nothing typed for
 *   one shape is ever handed to another, and the array of ids never changes under them. What should outlive a
 *   selection (a part that was unfolded, say) is theirs to keep outside the component;
 * - the title, the fold and the padding are drawn for them: they return rows, not a section;
 * - should they fail, the rest of the panel carries on, and they are tried again with the next selection.
 * The fields for the factory are given nothing and count on the last two.
 */

/** Said where the run properties will be, for as long as the Build view has not brought them. */
export const RUN_PROPERTIES_TO_COME = 'Run properties come with the Build view.'

/** What the section is called. One kind of thing selected needs no more; two kinds each need their name. */
const TITLES = {
  shapes: { alone: PART_TITLE.run, together: 'Shapes in a run' },
  connectors: { alone: 'In a run', together: 'Connectors in a run' },
} as const

interface RunSectionProps {
  /** Whose run properties these are. */
  of: 'shapes' | 'connectors'
  /** The selected shapes, or the selected connectors. */
  ids: readonly ID[]
  /** There is something of this kind selected. */
  shown: boolean
  /**
   * Shapes and connectors are selected together. The panel then shows only what is worth changing on many
   * things at once: the run properties when there are fields for them, and no line about fields to come.
   */
  essentials: boolean
}

/** Round the Build view's fields. Keyed by the ids, like the fields of every section: a new selection is a new start, after a failure too. */
function Guarded({ ids, children }: { ids: readonly ID[]; children: ReactNode }) {
  return (
    <Boundary key={ids.join(' ')} name="Run properties">
      {children}
    </Boundary>
  )
}

/**
 * The Build view's fields for the selected shapes, nothing as long as it has brought none: all of them, or with
 * `only` the rows of a run alone, or what is said about the shapes alone (two parts of the list of parts, which
 * a view may draw apart: shapeParts.tsx).
 */
export function ShapeRunBody({ ids, only }: { ids: readonly ID[]; only?: 'run' | 'about' }) {
  const Shape = useInspectorSections().Shape
  if (!Shape) return null
  return (
    <Guarded ids={ids}>
      <Shape nodeIds={ids} only={only} />
    </Guarded>
  )
}

/** The Build view's fields for the selected connectors, nothing as long as it has brought none (a part of the list of a connector's parts: connectorParts.tsx). */
export function ConnectorRunBody({ ids }: { ids: readonly ID[] }) {
  const Connector = useInspectorSections().Connector
  if (!Connector) return null
  return (
    <Guarded ids={ids}>
      <Connector edgeIds={ids} />
    </Guarded>
  )
}

/** The Build view's fields for these ids, or null as long as it has brought none for this kind of thing. */
function fieldsFor(of: RunSectionProps['of'], sections: InspectorSections, ids: readonly ID[]): ReactNode {
  if (of === 'shapes') {
    // ONE mount of two parts, as it always was: the fold "About it" stays inside "In a run".
    return sections.Shape ? (
      <div data-part={`${PART.run} ${PART.about}`} style={PART_MARK}>
        <ShapeRunBody ids={ids} />
      </div>
    ) : null
  }
  return sections.Connector ? <ConnectorRunBody ids={ids} /> : null
}

function RunSection({ of, ids, shown, essentials }: RunSectionProps) {
  const sections = useInspectorSections()
  const sameIds = useSameList(ids)
  const fields = fieldsFor(of, sections, sameIds)
  const visible = shown && (fields !== null || !essentials)
  return (
    <KeptSection fold={`run-${of}`} title={TITLES[of][essentials ? 'together' : 'alone']} className={cx(!visible && 'insp-off')}>
      {visible &&
        (fields ?? <p className="insp-note">{RUN_PROPERTIES_TO_COME}</p>)}
    </KeptSection>
  )
}

/**
 * What is said of the factory as a whole (office hours, the kinds of work, what takes part), while nothing is
 * selected. An empty slot shows nothing: no frame, and no line about what is to come.
 */
function FactorySection({ shown }: { shown: boolean }) {
  const Diagram = useInspectorSections().Diagram
  if (!Diagram) return null
  return (
    <KeptSection fold="factory" title="Factory" className={cx(!shown && 'insp-off')}>
      {shown && (
        <Boundary name="Factory settings">
          <Diagram />
        </Boundary>
      )}
    </KeptSection>
  )
}

interface RunSectionsProps {
  /** The selected shapes and connectors, in the order they were selected. */
  nodeIds: readonly ID[]
  edgeIds: readonly ID[]
}

/**
 * The first sections of the panel in the AI factory interface: the factory while nothing is selected, and what
 * the selected shapes and the selected connectors do in a run. With both kinds selected, the shapes' first.
 */
export function RunSections({ nodeIds, edgeIds }: RunSectionsProps) {
  const shapes = nodeIds.length > 0
  const connectors = edgeIds.length > 0
  const both = shapes && connectors
  return (
    <>
      <FactorySection shown={!shapes && !connectors} />
      <RunSection of="shapes" ids={nodeIds} shown={shapes} essentials={both} />
      <RunSection of="connectors" ids={edgeIds} shown={connectors} essentials={both} />
    </>
  )
}

interface LookSectionProps {
  /** What it is called: "Look", or whose look it is when the panel's header does not say. */
  title?: string
  /** The Build view's part that stands above it. */
  after: 'Shape' | 'Connector' | 'Diagram'
  /** It applies to what is selected. */
  shown: boolean
  children: ReactNode
}

/**
 * How the selection (or the diagram) looks, in the AI factory interface: under a title of its own, after what it
 * does in a run. Folded to begin with, because there what a part does comes before what colour it is; open to
 * begin with for as long as the Build view has brought nothing to stand above it, when the look is all there is.
 *
 * Keyed by which of the two it is, and remembered apart: when the Build view brings its part (or takes it back)
 * the section starts over, as that case begins.
 */
export function LookSection({ title = 'Look', after, shown, children }: LookSectionProps) {
  const alone = useInspectorSections()[after] === undefined
  const when = alone ? 'alone' : 'after'
  return (
    <KeptSection key={when} fold={`look-${after}-${when}`} title={title} defaultOpen={alone} className={cx(!shown && 'insp-off')}>
      {children}
    </KeptSection>
  )
}
