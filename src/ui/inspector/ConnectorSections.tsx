import { useMemo } from 'react'
import type { EdgeItem } from '../../model/types'
import { cx, Section } from '../kit'
import { LineLook } from './connectorBodies'
import { ConnectorPartBody } from './ConnectorPartBody'
import { CONNECTOR_PART, ENDS_TITLE } from './connectorParts'
import type { ConnectorSelection } from './connectorParts'
import { Lead } from './fields'
import { KeptSection } from './KeptSection'
import { PART_TITLE } from './partNames'
import { LookSection } from './RunSections'

/**
 * What the panel shows while connectors are selected: the line itself (in Basic straight under the panel's
 * header, in AI factory under the title "Look", and in a section of its own when shapes are selected too),
 * where its two ends attach and, in the Basic interface, last, the data that travels along it. (In AI factory
 * what a connector does in a run comes before all of these: RunSections.tsx.)
 * Like the shape sections, the frames stay mounted so folded sections stay folded, and the contents are
 * keyed by the selected ids. THESE ARE THE FRAMES ALONE: which part is there for the selection, what it is called
 * and its fields come from the list of a connector's parts (connectorParts.tsx), which the dialog of a
 * connector's options draws from too.
 */

interface ConnectorSectionsProps {
  edges: EdgeItem[]
  /** Shapes and connectors are selected together: show only what is worth changing on many things at once. */
  essentials: boolean
  /** The interface is AI factory: no "Data flow", and the look under a title of its own. */
  factory: boolean
}

export function ConnectorSections({ edges, essentials, factory }: ConnectorSectionsProps) {
  const ids = useMemo(() => edges.map((e) => e.id), [edges])
  const selection = useMemo<ConnectorSelection>(() => ({ edges, ids, factory, together: essentials }), [edges, ids, factory, essentials])
  const shown = edges.length > 0
  const full = shown && !essentials
  // The label and the line are one group of the panel: they come and go together.
  const look = (
    <>
      <ConnectorPartBody part={CONNECTOR_PART.label} selection={selection} />
      <ConnectorPartBody part={CONNECTOR_PART.line} selection={selection} />
    </>
  )
  return (
    <>
      {factory ? (
        <LookSection after="Connector" shown={full}>
          {look}
        </LookSection>
      ) : (
        full && <Lead>{look}</Lead>
      )}
      {/* With shapes selected too: the line alone. It is the panel's own form and no part of the list. */}
      <Section title="Connectors" collapsible className={cx(!(shown && essentials) && 'insp-off')}>
        {shown && essentials && <LineLook key={ids.join(' ')} edges={edges} ids={ids} essentials />}
      </Section>
      <Section title={ENDS_TITLE} collapsible className={cx(!full && 'insp-off')}>
        <ConnectorPartBody part={CONNECTOR_PART.ends} selection={selection} />
      </Section>
      {/* In Basic alone: AI factory has no trace of the data flow, as Basic has none of a run. */}
      {!factory && (
        <KeptSection fold="flow-connectors" title={PART_TITLE.flow} className={cx(!full && 'insp-off')}>
          <ConnectorPartBody part={CONNECTOR_PART.flow} selection={selection} />
        </KeptSection>
      )}
    </>
  )
}
