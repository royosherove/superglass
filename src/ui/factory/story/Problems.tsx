import { TriangleAlert } from 'lucide-react'
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FactoryProblem } from '../../../factory/engine/types'
import type { StepRow } from '../../../factory/story/facts'
import type { ID, Scenario } from '../../../model/types'
import { Button, Row, Section } from '../../kit'
import { goToStep, recordFrom, removeImpossible } from './actions'
import { handInSteps } from './handInSteps'
import { useStory } from './store'
import { CommandButton } from './TellingOptions'

/**
 * "Problems", the fifth part of the Story tab (docs/design/ai-factory-spec.md, 9.4): one sentence for each step
 * that cannot happen, and "Remove the n steps that cannot happen". After that button, kept from the first wave
 * (docs/design/ai-factory-story.md, 4.5): "Record from step n", which keeps the story up to the last step that
 * can happen and turns Record on there. Story never removes such a step behind the person's back: it stays in
 * the list, marked, until one of the two buttons is pressed. Not there at all while every step can happen, and
 * open again, in view, whenever a change breaks the story and whenever `story.problem.next` asks for it
 * (`useStory.focus` is `'problems'`: the section opens, comes into view and clears the wish, as a field does
 * that takes the cursor).
 */
export interface ProblemsProps {
  scenario: Scenario
  rows: readonly StepRow[]
  /** What is wrong with the factory and the scenario in hand (`useRun.advice`): the engine's problems fit as findings do. */
  problems: readonly (Omit<FactoryProblem, 'code'> & { code: string })[]
  /** The beat on the stage; -1 at the start. */
  index: number
}

/** The ids of the steps of a scenario that the engine says cannot happen: what "Remove the steps" removes. */
function rejectedSteps(scenario: Scenario, problems: ProblemsProps['problems']): Set<ID> {
  const named = new Set<ID>()
  for (const { at } of problems) {
    if ('scenario' in at && at.scenario === scenario.id && at.step !== undefined) named.add(at.step)
  }
  const rejected = new Set<ID>()
  for (const step of scenario.steps) if (named.has(step.id)) rejected.add(step.id)
  return rejected
}

/** What "Record from step n" does, for the button's tooltip: `first` is the index of the first step that cannot happen. */
function recordFromHint(first: number): string {
  if (first === 0) return 'Removes every step and records the story again'
  const kept = first === 1 ? 'Keeps step 1' : `Keeps steps 1 to ${first}`
  return `${kept}, removes the steps after, and records on from there`
}

export const Problems = memo(function Problems({ scenario, rows, problems, index }: ProblemsProps) {
  const broken = rows.filter((row) => row.problem !== null)
  const rejected = rejectedSteps(scenario, problems)
  const count = broken.length
  const list = useRef<HTMLUListElement>(null)
  /** How many steps could not happen at the last look, and in which scenario: more of them now is a change that broke the story. */
  const seen = useRef({ scenario: scenario.id, count })
  /** How many times the section was opened from here, and whether it is to come into view that time. */
  const [shown, setShown] = useState({ times: 0, intoView: false })
  const asked = useStory((state) => state.focus === 'problems')

  useEffect(() => {
    const before = seen.current
    seen.current = { scenario: scenario.id, count }
    const more = before.scenario === scenario.id && count > before.count
    if (asked) useStory.setState({ focus: null })
    if ((!asked && !more) || count === 0) return
    // Folded away, it opens again; and it comes into view, unless that would pull the tab from under words being
    // typed or from under a row being moved in the list of steps. A command that asks for it by name is neither.
    const typing = document.activeElement instanceof HTMLElement && document.activeElement.matches('input, textarea')
    setShown((was) => ({ times: was.times + 1, intoView: asked || !(typing || handInSteps()) }))
  }, [scenario.id, count, asked])

  // Into view once the section is drawn open, at its full height: the sentences and both ways out are then to hand.
  useLayoutEffect(() => {
    if (shown.times === 0 || !shown.intoView) return
    const section = list.current?.closest('.k-section')
    if (section && typeof section.scrollIntoView === 'function') section.scrollIntoView({ block: 'nearest' })
  }, [shown])

  if (count === 0) return null

  // The story holds up to the step before the first one that cannot happen: recording goes on from there.
  const first = scenario.steps.findIndex((step) => rejected.has(step.id))
  const many = rejected.size
  return (
    <Section
      key={`${scenario.id}:${shown.times}`}
      title="Problems"
      collapsible
      className="story-problems story-counted"
      actions={<span className="story-count">{count}</span>}
    >
      <ul ref={list} className="story-problems__list">
        {broken.map((row) => (
          <li key={row.index}>
            <button
              type="button"
              className="story-problems__row"
              data-k-control=""
              aria-current={row.index === index ? 'step' : undefined}
              title={`Go to step ${row.number}`}
              onClick={() => goToStep(row.index)}
            >
              <TriangleAlert className="story-problems__mark" aria-hidden="true" />
              <span className="story-problems__say">{row.problem}</span>
            </button>
          </li>
        ))}
      </ul>
      <Row wrap gap={1}>
        <CommandButton size="sm" command="story.removeImpossible" otherwise={removeImpossible}>
          {many === 1 ? 'Remove the step that cannot happen' : `Remove the ${many} steps that cannot happen`}
        </CommandButton>
        {first >= 0 && (
          <Button
            size="sm"
            title={recordFromHint(first)}
            onClick={() => recordFrom(first - 1)}
          >
            {first === 0 ? 'Record from the start' : `Record from step ${first}`}
          </Button>
        )}
      </Row>
    </Section>
  )
})
