import { useReducer, useSyncExternalStore } from 'react'
import { runCommand } from '../../../../commands/registry'
import { formatCount, useRun } from '../../../../factory'
import { Button, cx, Tooltip } from '../../../kit'
import { useShellCommand } from '../../useShellCommand'
import { FACTORY_VIEW_INFO, useViewsWithTab } from '../../views'
import { takePlayInHand } from '../../whatIfActions'
import { canShow, findingToFix, fixFinding, fixOf, showFinding } from '../actions'
import { findings } from '../reading'
import type { WorthALook } from '../reading'
import { useObserve } from '../store'

/** So many sentences are shown before "Show all". */
export const FINDINGS_SHOWN = 6

/** A level in a word, for whoever cannot tell the dots apart by their colour. */
const LEVELS: Record<WorthALook['level'], string> = { bad: 'Problem', warn: 'Warning', hint: 'Note' }

/** A window this small keeps the first line of each sentence (the design's 3.3). */
const SMALL_WINDOW = '(max-width: 1400px), (max-height: 800px)'

function smallWindow(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(SMALL_WINDOW).matches
}

function watchWindow(changed: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
  const query = window.matchMedia(SMALL_WINDOW)
  query.addEventListener('change', changed)
  return () => query.removeEventListener('change', changed)
}

/** The words on the button of a finding that names a thing to try (ai-factory-toc.md, T6.2). */
export const WHAT_TO_TRY = 'What to try'

/**
 * "What to try" (ai-factory-toc.md, T6.2): opens Bottleneck with the thing to try a finding names in hand. The
 * thing to try is handed over through the shell (`takePlayInHand`: no view imports
 * another's folder), then the view is opened by its own command.
 */
function whatToTry(play: string): void {
  takePlayInHand(play)
  runCommand(FACTORY_VIEW_INFO.bottleneck.command)
}

export interface FindingsProps {
  /** Every sentence is listed, not the first six. */
  all: boolean
  /** "Show all 9", and "Show six" to have the first six again. */
  onAll: (all: boolean) => void
}

/**
 * Worth a look (docs/design/ai-factory-spec.md, 11.4 and 10.5): the few sentences that say what stands out in
 * the run, the worst first: the shared findings about a run, then the view's own. Each is a row: a dot in its
 * level's colour, the sentence, "Show" when there is something to show for it, and, where the finding brings
 * one, its first fix as a button with Build's label ("Send failed work back to Coding agent"). The chord of
 * "Fix it" is printed on the button that the chord presses (11.8): the fix of the finding whose "Show" was
 * pressed last, else the first fix offered. Six at most, then "Show all"; the same button, which stays where it
 * is and keeps the keyboard, brings the six back.
 *
 * A finding that names the thing to try that answers it (the five about the bottleneck; ai-factory-toc.md, T6.2)
 * carries the button "What to try", which opens Bottleneck with it in hand: so no such finding is a sentence
 * with no suggestion. The button is there while Bottleneck is on the strip, and not before: it never leads to a
 * view that is not there.
 */
export function Findings({ all, onAll }: FindingsProps) {
  useObserve((s) => s.revision)
  // A fix that was applied makes the run old at once: its button goes then, before the new run is read.
  useRun((s) => s.status)
  const toTry = useViewsWithTab().includes('bottleneck')
  const fixIt = useShellCommand('observe.fix')
  const cut = useSyncExternalStore(watchWindow, smallWindow, () => false)
  // A "Show" changes which finding "Fix it" is about, whatever else it does: the rows are drawn again after it.
  const [, drawAgain] = useReducer((count: number) => count + 1, 0)
  const found = findings()

  if (found.length === 0) return <p className="observe-panel__muted">Nothing stands out in this run.</p>

  const shown = all ? found : found.slice(0, FINDINGS_SHOWN)
  const fixes = shown.map((finding) => fixOf(finding))
  // The finding "Fix it" would fix as things stand: the actions say, by the rule of the command.
  const toFix = findingToFix()
  return (
    <>
      <ul className="observe-panel__list" data-testid="observe-findings">
        {shown.map((finding, index) => {
          const fix = fixes[index]
          const play = finding.play
          return (
            <li key={finding.id} className="observe-panel__finding" data-level={finding.level} data-code={finding.code}>
              <span className="observe-panel__dot" data-level={finding.level} aria-hidden="true" />
              {/* A sentence that brings a fix, or what to try, is whole in any window: the button is read with what it answers. So is a failure in the trace's own words: they are what its row is for. */}
              {cut && !fix && !(toTry && play !== undefined) && finding.code !== 'failureSaid' ? (
                <Tooltip content={finding.say} side="left">
                  <p className={cx('observe-panel__finding-say', 'is-cut')} tabIndex={0} data-k-control="">
                    <span className="observe-panel__sr">{LEVELS[finding.level]}: </span>
                    {finding.say}
                  </p>
                </Tooltip>
              ) : (
                <p className="observe-panel__finding-say">
                  <span className="observe-panel__sr">{LEVELS[finding.level]}: </span>
                  {finding.say}
                </p>
              )}
              {/* "Show" where it has something to do as things stand: the actions say (a "Show" of its own, a shape, pieces of work to narrow the list to). */}
              {canShow(finding) ? (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Show: ${finding.say}`}
                  onClick={() => {
                    showFinding(finding)
                    drawAgain()
                  }}
                >
                  Show
                </Button>
              ) : (
                <span />
              )}
              {fix && (
                <div className="observe-panel__fix" data-testid="observe-fix">
                  <Button size="sm" shortcut={toFix !== null && finding.id === toFix.id ? fixIt.chord : undefined} onClick={() => void fixFinding(finding)}>
                    {fix.label}
                  </Button>
                </div>
              )}
              {toTry && play !== undefined && (
                <div className="observe-panel__fix" data-testid="observe-what-to-try" data-play={play}>
                  <Button size="sm" aria-label={`${WHAT_TO_TRY}: ${finding.say}`} onClick={() => whatToTry(play)}>
                    {WHAT_TO_TRY}
                  </Button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {found.length > FINDINGS_SHOWN && (
        <div className="observe-panel__more">
          <Button size="sm" variant="ghost" onClick={() => onAll(!all)}>
            {all ? 'Show six' : `Show all ${formatCount(found.length)}`}
          </Button>
        </div>
      )}
    </>
  )
}
