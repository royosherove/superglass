import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { factoryGraph, openScenario, useRun } from '../../../../factory'
import { fixesFor } from '../../../../factory/advice'
import type { Fix } from '../../../../factory/advice'
import type { FactoryGraph } from '../../../../factory/engine/types'
import { hasLoad, isTour } from '../../../../model/factory'
import type { ArchDocument } from '../../../../model/types'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { loadSaid } from '../../scenarios'
import { scorecard } from '../model/score'
import type { ScoreInput, Scorecard as CardData } from '../model/score'
import { whatIfsOf } from '../model/whatIf'
import { comparedName, onStage, targetsOfSelection } from '../session'
import { useSimulate } from '../store'
import { Foot } from './Foot'
import { Scorecard } from './Scorecard'
import './card.css'

/**
 * The Simulate view's card on the stage (docs/design/ai-factory-spec.md, 10.3): the result of the whole run,
 * led by one sentence, and in its foot the numbers of whatever is selected, where a change is tried.
 *
 * It works nothing out: `scorecard()` is asked once for each run that is ready, and the card draws what it
 * gives. It never reads the playhead, so nothing in it moves while a run plays; the numbers change only when
 * the run is worked out again, and until then the last ones stand, dimmed.
 *
 * The card opens in its short form and stays as the person folds it (`useSimulate.cardFolded`).
 */

/** The card last asked for, and what it was asked with: there is one card on the stage, and one run on it. */
let lastMade: { key: readonly unknown[]; card: CardData } | null = null

/** `scorecard()`, asked once for the same things: reading a run of a week is not done again for a shape that moved. */
function cardFor(input: ScoreInput, key: readonly unknown[]): CardData {
  if (lastMade && lastMade.key.length === key.length && lastMade.key.every((value, at) => value === key[at])) return lastMade.card
  const card = scorecard(input)
  lastMade = { key, card }
  return card
}

/** The fixes last asked for, and for what: the drawing is read for them once, not with every render. */
let lastFixes: { findings: CardData['findings']; doc: ArchDocument; fixes: Array<Fix | null> } | null = null

/** Beside each finding of the run, the first fix of the drawing's finding behind it that is a change and not a place to go; null where there is none. */
function fixesBeside(findings: CardData['findings'], doc: ArchDocument, graph: FactoryGraph): Array<Fix | null> {
  if (lastFixes && lastFixes.findings === findings && lastFixes.doc === doc) return lastFixes.fixes
  // The finding's own outcome goes with it: of two bad ends at one shape each row offers the fix of its own.
  const fixes = findings.map((finding) => (finding.advice ? (fixesFor(finding.advice.code, finding.advice.at, doc, graph, finding.advice.outcome).find((fix) => fix.go === undefined) ?? null) : null))
  lastFixes = { findings, doc, fixes }
  return fixes
}

/** "40 at once", "Work keeps arriving for 5 days": the load as the window says it (`loadSaid`), with a capital first letter. */
function capital(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** The shell's surface the card stands on: it scrolls when the stage is too low for the card. */
const SURFACE = '.factory-card'

/**
 * A change must show its result at once (10.3). On a stage too low for the unfolded card its result would be
 * out of sight while a number of the foot is tried: the what-if, the verdict and the three rows above the edge,
 * the number below everything that is unfolded. So for as long as the keyboard is in the foot THERE, the card
 * is drawn in its short form (parts 1 to 7 and the foot). The fold stays the person's: the card is drawn as
 * they left it again when the keyboard leaves the foot. On a stage with room for the card nothing changes.
 */
function useShortWhileTrying(selection: unknown): { trying: boolean; onCursor: (inside: boolean, foot: HTMLElement) => void } {
  const [trying, setTrying] = useState(false)
  const foot = useRef<HTMLElement | null>(null)

  /** After the act that moved the keyboard: is it still in the foot, or in a list the foot opened? */
  const settle = useCallback(() => {
    const at = foot.current
    const active = document.activeElement
    if (at && at.isConnected && (at.contains(active) || (active?.closest('[role="menu"]') && at.querySelector('[aria-expanded="true"]')))) return
    setTrying(false)
  }, [])

  const onCursor = useCallback(
    (inside: boolean, at: HTMLElement) => {
      foot.current = at
      if (!inside) {
        window.setTimeout(settle, 0)
        return
      }
      const surface = at.closest<HTMLElement>(SURFACE)
      // Measured as the keyboard arrives, on the card as the person left it; once it is drawn short it fits.
      if (surface && surface.scrollHeight > surface.clientHeight + 1) setTrying(true)
    },
    [settle],
  )

  // A list of the foot that closes by a press elsewhere gives the keyboard to nothing in the foot: looked at again.
  useEffect(() => {
    if (!trying) return
    const later = (): void => void window.setTimeout(settle, 0)
    document.addEventListener('focusin', later)
    document.addEventListener('pointerdown', later)
    return () => {
      document.removeEventListener('focusin', later)
      document.removeEventListener('pointerdown', later)
    }
  }, [trying, settle])

  // Another selection takes the number that had the keyboard away with no word from the browser: looked at again.
  useEffect(() => {
    if (!trying) return
    const timer = window.setTimeout(settle, 0)
    return () => window.clearTimeout(timer)
  }, [trying, selection, settle])

  // The card is another height now: whatever has the keyboard in it is brought into view by the least scroll,
  // from the top when it has become short, so that the scenario and the verdict are in sight above the number.
  useLayoutEffect(() => {
    const active = document.activeElement
    const surface = active?.closest<HTMLElement>(SURFACE)
    if (!surface || !foot.current?.isConnected) return
    if (trying) surface.scrollTop = 0
    if (trying || surface.contains(foot.current)) (active?.closest('.sim-card-rowof') ?? active)?.scrollIntoView({ block: 'nearest' })
  }, [trying])

  return { trying, onCursor }
}

export function Card() {
  const run = useRun((s) => s.run)
  const status = useRun((s) => s.status)
  const progress = useRun((s) => s.progress)
  const problems = useRun((s) => s.advice)
  const comparing = useRun((s) => s.comparing)
  const staged = useRun((s) => s.whatIf)
  const doc = useDoc((s) => s.doc)
  const scenarioId = useUI((s) => s.scenarioId)
  const selection = useUI((s) => s.selection)
  const lastWhatIf = useSimulate((s) => s.lastWhatIf)
  const folded = useSimulate((s) => s.cardFolded)

  // Read through the runtime's and the session's own functions; the stores above are what those follow.
  void scenarioId
  void lastWhatIf
  void staged
  void selection
  const graph = factoryGraph()
  const scenario = openScenario()
  const whatIf = onStage()
  const comparedWith = comparedName()
  const targets = targetsOfSelection()

  /** The record that is compared with is worked out after the run itself: until it is whole there is no "was" to show. */
  const awaited = comparing !== null && comparing.what !== 'kept' && comparing.run === null
  const working = status === 'working' || status === 'old' || (status === 'ready' && awaited)
  const ready = status === 'ready' && run !== null && !awaited

  // What the card's words can change with, beside the run: the names of the shapes, and how many things will not run.
  const names = useMemo(() => [...graph.stations.values()].map((station) => station.label).join('\n'), [graph])
  const errors = problems.reduce((count, problem) => count + (problem.level === 'error' ? 1 : 0), 0)

  // `graph` and `problems` are new objects with every edit of the document, a move included: the card is asked
  // for again only when the run, what it is compared with, a name or the count of errors changes.
  const made = cardFor(
    {
      run: ready ? run : null,
      graph,
      scenario,
      whatIf,
      compared: ready && comparing && comparedWith !== null ? { ...(comparing.run ?? comparing.summary), name: comparedWith } : null,
      problems,
    },
    [ready ? run : null, graph.basis, names, scenario, whatIf, ready ? comparing : null, comparedWith, errors],
  )

  /** The last card of a run that was ready: what stands, dimmed, while the next is worked out. */
  const [last, setLast] = useState<CardData | null>(null)
  if (!working && last !== (ready ? made : null)) setLast(ready ? made : null)
  // The names in the header are today's even while the numbers are the last run's.
  const card: CardData = working && last !== null ? { ...last, scenario: scenario.name, whatIf: whatIf ? whatIf.name : null } : made

  /** A scenario that sends its lead and nothing else has nothing to queue; one that only tells the drawing sends nothing. */
  const noLoad = hasLoad(scenario) ? null : isTour(scenario) ? 'tour' : 'onePiece'
  const idle = card.state === 'empty' || card.state === 'nothingTakesPart'
  // The card opens in its short form; from then on the fold is the person's, and nothing else unfolds it:
  // "Try a change here" puts the cursor in the foot, which stands in both forms.
  const { trying, onCursor } = useShortWhileTrying(selection)
  const short = folded !== false || trying
  const hasRun = card.rows.length > 0

  // Part 9: beside a finding of the run, the first fix of the drawing's finding behind it that changes the drawing.
  const fixes = fixesBeside(card.findings, doc, graph)

  return (
    <Scorecard
      card={card}
      load={idle ? null : capital(loadSaid(doc, scenario))}
      noLoad={noLoad}
      short={short}
      working={working}
      progress={working ? progress : null}
      whatIfId={whatIf ? whatIf.id : null}
      canStep={whatIfsOf(scenario).length > 0}
      fixes={fixes}
      foot={hasRun && noLoad === null ? <Foot targets={targets} onCursor={onCursor} /> : null}
    />
  )
}
