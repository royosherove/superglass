import { X } from 'lucide-react'
import { useEffect } from 'react'
import type { ComponentType } from 'react'
import { getCommand } from '../../../../commands/registry'
import { useRun } from '../../../../factory'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { useLiveChord } from '../../../chrome/useCommand'
import { IconButton, Segmented } from '../../../kit'
import type { SegmentedOption } from '../../../kit'
import { besideOnStage } from '../../besideOnStage'
import { focusDock } from '../../shell'
import { PANEL_UNDER_DRAWING } from '../../../../factory/words/shellNames'
import { HIDE_DOCK } from '../../shellWords'
import { onStage } from '../session'
import { useSimulate } from '../store'
import type { ResultsTab, SimulateState } from '../store'
import { OverTime } from './OverTime'
import { Shapes, ShapesSummary } from './Shapes'
import './dock.css'

/**
 * The dock of the Simulate view (docs/design/ai-factory-spec.md, 10.2 and 10.4): "Shapes", the product's one
 * table of shapes, and behind a second tab the charts over time of the first wave, which stay.
 * The shell draws the frame round it, its height and its edge (`src/ui/factory/Dock.tsx`).
 */

/** The tabs in their order: the table first, and what a new browser sees. */
const TABS: ReadonlyArray<{ value: ResultsTab; label: string; about: string; Body: ComponentType }> = [
  { value: 'shapes', label: 'Shapes', about: 'Every shape that takes part, in one table', Body: Shapes },
  { value: 'overTime', label: 'Over time', about: 'The run over time, in four charts', Body: OverTime },
]

/** The command that goes from each tab to the one after it. */
const NEXT_TAB = 'simulate.results.next'

/**
 * What a tab says when it is pointed at. While the command that shows the other tab (`simulate.results.next`)
 * has a chord, each tab shows that command's title and its chord, both read from the registry: what the keys do
 * from the tab. With no chord it says what the tab holds, and names no key. No title is typed here: the dock is
 * called what the registry calls it.
 */
function tabOptions(chord: string | undefined): Array<SegmentedOption<ResultsTab>> {
  const next = chord === undefined ? undefined : getCommand(NEXT_TAB)
  return TABS.map(({ value, label, about }) => (next && chord ? { value, label, title: next.title, shortcut: chord } : { value, label, title: about }))
}

/**
 * The names of the two runs: the what-if on the stage ("No what-if" when there is none) and what it is compared
 * with, as the runtime calls it (`comparing.name`; null when it is compared with nothing). `was` is that name
 * where the rows of the table say what each shape was in the other run: not beside a run that ended too big.
 * Read again when a what-if is put on the stage, renamed or compared, and never because the clock moved.
 */
function useRunNames(): { staged: string; compared: string | null; was: string | null } {
  useDoc((s) => s.doc.factory)
  useUI((s) => s.scenarioId)
  useRun((s) => s.whatIf)
  const compared = useRun((s) => s.comparing?.name ?? null)
  const was = useRun((s) => besideOnStage(s.run, s.comparing).compared?.name ?? null)
  return { staged: onStage()?.name ?? 'No what-if', compared, was }
}

/**
 * The asking for the keyboard that was passed on last. Kept beside the component and not in it: the dock is
 * taken off the screen when it is closed, and opened again with Y it must not take the keyboard for an asking
 * that was answered before.
 */
let answered: SimulateState['asked'] = null

export function Dock() {
  const wanted = useSimulate((s) => s.tab)
  const asked = useSimulate((s) => s.asked)
  const { staged, compared, was } = useRunNames()
  // A tab this build does not know reads as the table.
  const tab = TABS.find((t) => t.value === wanted) ?? TABS[0]
  const Body = tab.Body
  const nextChord = useLiveChord(NEXT_TAB)
  const dockChord = useLiveChord('factory.dock')

  // The keyboard comes into the dock through the shell (`focusDock`, 5.7): its first stop is the table's row, or
  // the first chart. A command that still asks the view for it (`simulate.results.next`, the other tab) is passed
  // on to the shell, after the tab it chose is drawn; nothing here puts the keyboard anywhere itself.
  useEffect(() => {
    if (!asked || asked.what !== 'results' || asked === answered) return
    answered = asked
    focusDock()
  }, [asked, tab.value])

  return (
    <div className="sim-dock-results" data-testid="sim-dock" data-tab={tab.value}>
      <header className="sim-dock-header">
        <h2 className="sim-dock-title">{tab.label}</h2>
        {tab.value === 'shapes' && <ShapesSummary />}
        <div className="sim-dock-key" data-testid="sim-dock-key">
          {tab.value === 'shapes' ? (
            // The table has the other run's numbers under each row: the header says which run that is.
            was !== null && (
              <span className="sim-dock-key__run">
                <span className="sim-dock-key__name">was: {was}</span>
              </span>
            )
          ) : (
            <>
              <span className="sim-dock-key__run">
                <svg className="sim-dock-stroke" viewBox="0 0 22 2" aria-hidden="true">
                  <line x1="0" y1="1" x2="22" y2="1" />
                </svg>
                <span className="sim-dock-key__name">{staged}</span>
              </span>
              {compared !== null && (
                <span className="sim-dock-key__run">
                  <svg className="sim-dock-stroke sim-dock-stroke--twin" viewBox="0 0 22 2" aria-hidden="true">
                    <line x1="0" y1="1" x2="22" y2="1" />
                  </svg>
                  <span className="sim-dock-key__name">compared with {compared}</span>
                </span>
              )}
            </>
          )}
        </div>
      </header>
      <div className="sim-dock-body" data-tab={tab.value}>
        <Body />
      </div>
      {/* After the body on the page, beside the header on the screen: the dock's first stop for Tab is its table or its first chart. */}
      <div className="sim-dock-tools">
        <Segmented size="sm" aria-label={`What the ${PANEL_UNDER_DRAWING} shows`} value={tab.value} options={tabOptions(nextChord)} onChange={useSimulate.getState().setTab} />
        <IconButton size="sm" icon={<X />} label={HIDE_DOCK} shortcut={dockChord} onClick={() => useUI.getState().setDock({ open: false })} />
      </div>
    </div>
  )
}
