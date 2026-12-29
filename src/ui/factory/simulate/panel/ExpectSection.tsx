import { Check, Minus, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { openScenario, useRun } from '../../../../factory'
import { sayExpectation } from '../../../../factory/findings'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { useGraphAsDrawn } from '../../../lineCard/graphAsDrawn'
import { cx, IconButton, Section } from '../../../kit'
import { LucksMet } from '../../lucks/LucksMet'
import { expectations } from '../model/expect'
import type { Expectation } from '../model/expect'
import { dropExpectation } from '../session'
import { SHOULD_REACH } from '../simulateWords'

/**
 * "What this scenario should reach" (docs/design/ai-factory-spec.md, 10.4): the expectations of the scenario in hand, each with the answer
 * of the run on the stage: a tick and the value, a cross and the value, or a dash and why it cannot be said.
 * Expectations come with the examples, from the agent and from the Bottleneck view's "Guard the gain"; here each
 * can be taken away, by the "x" at the end of its row, and nothing else is edited. A
 * scenario that expects nothing has no such section. The rows are the pure half's (`expectations(run, graph)` of
 * `../model/expect`), in the words of the findings: one wording for the tab, the copied text and what the agent
 * reads.
 */

const NAMES = { met: 'met', notMet: 'not met', unknown: 'cannot be said' } as const

/** On the "x" of a row, as its tooltip and its name. */
const REMOVE = 'Remove this expectation'

/** A row of a list begins with a capital, also where the scenario's own sentence does not. */
const upperFirst = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

export function ExpectSection() {
  useDoc((s) => s.doc)
  useUI((s) => s.scenarioId)
  const run = useRun((s) => s.run)
  const status = useRun((s) => s.status)
  const list = useRef<HTMLUListElement>(null)
  /**
   * The place of the row the keyboard just took away: the keyboard goes to the "x" of the row that is there now,
   * so that it stays in the list. Null after a press of the pointer, which lets go of the control by itself (the
   * kit's rule).
   */
  const gone = useRef<number | null>(null)
  useEffect(() => {
    if (gone.current === null) return
    const left = list.current?.querySelectorAll<HTMLElement>('.sim-panel-x') ?? []
    left[Math.min(gone.current, left.length - 1)]?.focus()
    gone.current = null
  })
  const graph = useGraphAsDrawn()
  const scenario = openScenario()
  if (scenario.expects.length === 0) return null
  // The answers are those of the run of this scenario. Before there is one, what is expected stands with no answer yet.
  const mine = run !== null && run.scenario.id === scenario.id && run.checks.length === scenario.expects.length
  const rows: Expectation[] = mine ? expectations(run, graph) : scenario.expects.map((check) => ({ met: null, say: upperFirst(sayExpectation(check, graph)), answer: 'cannot be said: no run yet' }))
  // While a run is worked out the answers are the last run's: dimmed until the new ones are in.
  const waiting = !mine || status === 'working' || status === 'old'
  /** The rows stand in the scenario's order, so a row's place is its expectation's. */
  const remove = (index: number, pressed: HTMLElement): void => {
    gone.current = pressed.matches(':focus-visible') ? index : null
    dropExpectation(index)
  }

  return (
    <Section title={SHOULD_REACH} collapsible className="sim-panel-expect">
      <ul ref={list} className={cx('sim-panel-list', 'sim-panel-answers', waiting && 'is-waiting')} aria-label="What this scenario expects" aria-busy={waiting || undefined}>
        {rows.map((row, index) => {
          const state = row.met === null ? 'unknown' : row.met ? 'met' : 'notMet'
          const Mark = row.met === null ? Minus : row.met ? Check : X
          return (
            <li key={index} className="sim-panel-answer" data-met={state}>
              {/* Never colour alone: the mark has a shape of its own, and a name for whoever cannot see it. */}
              <span className="sim-panel-tick" role="img" aria-label={NAMES[state]}>
                <Mark aria-hidden="true" />
              </span>
              <span className="sim-panel-line">
                {row.say}: <span className="sim-panel-value">{row.answer}</span>
                <LucksMet index={index} />
              </span>
              <IconButton size="sm" className="sim-panel-x" icon={<X />} label={REMOVE} onClick={(e) => remove(index, e.currentTarget)} />
            </li>
          )
        })}
      </ul>
    </Section>
  )
}
