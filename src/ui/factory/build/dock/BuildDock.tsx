import { X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { drawingOfRun, graphOfRun, runNamesGraph, useRun } from '../../../../factory'
import { canBeMarked, countFindings, readDrawing } from '../../../../factory/advice'
import { canBeLeftWords, MARK_ALL, markAllName } from '../../../../factory/words/allIntended'
import { saysNoWork } from '../../../../model/saysNoWork'
import { findingsNotListed, findingsRest, listFindings } from '../../quietDrawing/actions'
import { LIST_THEM, listThemName, restWords } from '../../quietDrawing/words'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { Button, IconButton, Switch } from '../../../kit'
import { HIDE_DOCK } from '../../shellWords'
import { runOr, useShellCommand } from '../../useShellCommand'
import { markAllIntended } from '../actions'
import { useBuild, useFindings } from '../store'
import { FixList } from './FixList'
import { runLine } from './rows'
import './dock.css'

/**
 * What the Build view puts in the dock under the stage (docs/design/ai-factory-spec.md, 8.6): "To fix". From
 * the top: how many things there are to fix, the switch "Show ideas" and the dock's close button; the lines
 * that read the drawing (`readDrawing`); one line about the run on the stage while there is one, in the
 * strip's own sentence; then the list of findings, each sentence with its fixes beside it. Where findings
 * rest (`findingsRest`) the lines that read the drawing are not said; one line above the list says how many
 * findings are not listed, with the button "List them", and says nothing where there is none. Under it, while
 * the list shows two or more findings that can be left as they are, one line counts them, with the button "Mark
 * all as intended"; with one, the row of the finding has its own button. Both buttons stand outside the list,
 * whose buttons Tab passes by. The region is the shell's (`src/ui/factory/Dock.tsx`); this fills it.
 */

/** From so many listed findings that can be left as they are, the line that marks them all is said. */
const SEVERAL = 2

export function BuildDock() {
  const findings = useFindings()
  const showIdeas = useBuild((s) => s.showIdeas)
  const run = useRun((s) => s.run)
  const status = useRun((s) => s.status)
  const close = useShellCommand('factory.dock')
  // Words, not objects: a drag of a shape changes the document sixty times a second and these lines stay as they are.
  // The lines read the drawing as the stage shows it: another phase in hand is another drawing.
  useUI((s) => s.phaseHolds?.phase)
  // And as the window lists it: a press of "List them" changes no drawing.
  useUI((s) => s.findingsListedOf)
  const notListed = useDoc((s) => findingsNotListed(drawingOfRun(s.doc), graphOfRun()))
  const drawing = useDoc((s) => (findingsRest(drawingOfRun(s.doc)) ? '' : readDrawing(drawingOfRun(s.doc), graphOfRun()).join('\n')))
  const onStage = run !== null && (status === 'ready' || status === 'old')
  const fromRun = useDoc((s) => (onStage && run ? runLine(run, runNamesGraph(), !saysNoWork(s.doc)) : ''))
  const { toFix } = countFindings(findings)
  // Counted from the rows that the list shows, ideas only while they are shown: the list the dock holds, never worked out anew.
  const canBeLeft = findings.filter((one) => (showIdeas || one.level !== 'hint') && canBeMarked(one)).length
  const marksAll = canBeLeft >= SEVERAL
  // A press takes the line away, and its button with it: the keyboard that was on the button goes to the list.
  const pressed = useRef(false)
  useEffect(() => {
    if (!pressed.current) return
    // A press counts for the drawing of the dock that follows it, and no later one.
    pressed.current = false
    if (marksAll) return
    const active = document.activeElement
    if (active === null || active === document.body) document.querySelector<HTMLElement>('[data-build-fixlist]')?.focus({ preventScroll: true })
  })

  return (
    <div className="build-dock" data-testid="build-dock">
      <div className="build-dock__head">
        <h2 className="build-dock__title">
          To fix{' '}
          <span className="build-dock__count" data-testid="build-dock-count">
            {toFix}
          </span>
        </h2>
        <Switch label="Show ideas" checked={showIdeas} onChange={(on) => useBuild.getState().setShowIdeas(on)} />
        <IconButton
          icon={<X />}
          label={HIDE_DOCK}
          size="sm"
          shortcut={close.chord}
          disabled={!close.enabled}
          data-testid="build-dock-close"
          onClick={() => runOr('factory.dock', () => useUI.getState().setDock({ open: false }))}
        />
      </div>
      {notListed > 0 && (
        <p className="build-dock__rest" data-testid="build-dock-rest">
          <span className="build-dock__rest-words">{restWords(notListed)}</span>
          <Button size="sm" aria-label={listThemName(notListed)} data-testid="build-dock-list" onClick={listFindings}>
            {LIST_THEM}
          </Button>
        </p>
      )}
      {marksAll && (
        <p className="build-dock__rest" data-testid="build-dock-leave">
          <span className="build-dock__rest-words">{canBeLeftWords(canBeLeft)}</span>
          <Button
            size="sm"
            aria-label={markAllName(canBeLeft)}
            data-testid="build-dock-mark-all"
            onClick={() => {
              pressed.current = true
              markAllIntended()
            }}
          >
            {MARK_ALL}
          </Button>
        </p>
      )}
      <FixList notListed={notListed > 0}>
        {/* The lines scroll with the list, whose rows they are: read on the way in, passed by the arrow keys. */}
        <div className="build-dock__lines" role="rowgroup" data-testid="build-dock-lines">
          {drawing !== '' &&
            drawing.split('\n').map((line, index) => (
              <div key={index} role="row" className="build-dock__line">
                <span role="gridcell">{line}</span>
              </div>
            ))}
          {fromRun && (
            <div role="row" className="build-dock__line" data-testid="build-dock-run">
              <span role="gridcell">{fromRun}</span>
            </div>
          )}
        </div>
      </FixList>
    </div>
  )
}
