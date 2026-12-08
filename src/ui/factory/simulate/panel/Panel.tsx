import { useLayoutEffect, useRef, useState } from 'react'
import { factoryGraph } from '../../../../factory'
import type { FactoryGraph } from '../../../../factory/engine/types'
import { useDoc } from '../../../../store/docStore'
import { Section } from '../../../kit'
import { ExpectSection } from './ExpectSection'
import { loadFold } from './loadFold'
import { LoadSection } from './LoadSection'
import { ModelFoot } from './ModelSection'
import { WhatIfSection } from './WhatIfSection'
import './panel.css'

/**
 * The side tab named Simulate (docs/design/ai-factory-spec.md, 10.4): three sections and a foot. What the
 * situation is (Load, with what the scenario changes by itself), the what-ifs of the scenario in hand with the
 * one that is on the stage (What if), what the scenario expects with the run's answers (Expect), and one line
 * that says how far the numbers can be trusted. It writes nothing itself: every control calls an action of
 * `session.ts`, so that a what-if is made one way everywhere. Nothing in it follows the playhead: it stands
 * still while a run plays. The fold of "Load" is kept for the session in `loadFold.ts`.
 */

/** Why there is nothing to simulate: nothing is drawn, or nothing that is drawn takes part in a run. */
type Quiet = 'empty' | 'apart'

function quietOf(graph: FactoryGraph): Quiet | null {
  if (graph.stations.size === 0) return 'empty'
  for (const station of graph.stations.values()) if (station.role !== 'none') return null
  return 'apart'
}

/**
 * The sections while there is nothing to simulate: folded, each with the one line it has to say. "What this scenario should reach" is not
 * among them: with no run there is no answer to show.
 */
const QUIET: ReadonlyArray<{ title: string; name: string } & Record<Quiet, string>> = [
  { title: 'Load', name: 'load', empty: 'No shape sends work yet.', apart: 'Nothing here sends work.' },
  { title: 'What if', name: 'whatifs', empty: 'Nothing to try a change on yet.', apart: 'Nothing here to try a change on.' },
]

/** The foot's line then. */
const QUIET_FOOT: Record<Quiet, string> = { empty: 'No shape takes part in a run yet.', apart: 'No shape takes part in a run.' }

export function Panel() {
  const root = useRef<HTMLDivElement>(null)
  const quiet = useDoc(() => quietOf(factoryGraph()))
  const docId = useDoc((s) => s.doc.id)
  /** Whether "Load" is unfolded: as the person left it, else as the view last decided, else open. */
  const [loadOpen, setLoadOpen] = useState(() => loadFold.choice ?? loadFold.auto?.open ?? true)

  // "What if" is what the tab is for. Where the panel is too short for the whole tab, "Load" starts folded, so
  // that the list is in view without scrolling and stays where it is while it grows (3.2). That is decided when
  // the tab is first drawn for a document and when the window changes height, and never when what is in the
  // tab changes: nothing folds or moves under a person who is working in it. Once they fold or unfold "Load"
  // themselves, that stands. The fold is this component's own state, handed to the kit's section: no header is
  // pressed from code, and what is in the section stays as it is.
  useLayoutEffect(() => {
    const panel = root.current
    if (!panel || quiet !== null) return
    const settle = () => {
      if (loadFold.choice !== null) return
      const load = panel.querySelector<HTMLElement>('.sim-panel-load')
      const toggle = load?.querySelector<HTMLElement>('header h3 button[aria-expanded]')
      const room = panel.clientHeight
      if (!load || !toggle || room === 0) return
      if (loadFold.auto !== null && loadFold.auto.room === room && loadFold.auto.doc === docId) return
      // What is drawn now, which a change of the window finds as it is.
      const open = toggle.getAttribute('aria-expanded') === 'true'
      if (open) loadFold.tall = load.offsetHeight
      else if (loadFold.tall === 0) return
      // What the tab holds, one thing under the other: the sections and the foot. (Not where the foot stands:
      // in a panel with room to spare it stands at the bottom, whatever is above it.)
      let tall = 0
      for (const part of panel.children) if (part instanceof HTMLElement) tall += part.offsetHeight
      const fits = tall - load.offsetHeight + loadFold.tall <= room
      // Never folded from under the keyboard: that waits for the next change of the window.
      if (open && !fits && load.contains(document.activeElement)) return
      loadFold.auto = { open: fits, room, doc: docId }
      if (fits !== open) setLoadOpen(fits)
    }
    settle()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(settle)
    watch.observe(panel)
    return () => watch.disconnect()
  }, [quiet, docId])

  if (quiet !== null) {
    return (
      <div ref={root} className="sim-panel-root" data-testid="simulate-panel">
        {QUIET.map((section) => (
          <Section key={section.name} title={section.title} collapsible defaultOpen={false} className={`sim-panel-${section.name}`}>
            <p className="sim-panel-note">{section[quiet]}</p>
          </Section>
        ))}
        <footer className="sim-panel-foot">
          <p className="sim-panel-note">{QUIET_FOOT[quiet]}</p>
        </footer>
      </div>
    )
  }

  /** The header of "Load" was pressed: from here on its fold is the person's. */
  const chooseLoad = (open: boolean) => {
    loadFold.choice = open
    setLoadOpen(open)
  }

  return (
    <div ref={root} className="sim-panel-root" data-testid="simulate-panel">
      <LoadSection open={loadOpen} onOpenChange={chooseLoad} />
      <WhatIfSection />
      <ExpectSection />
      <ModelFoot />
    </div>
  )
}
