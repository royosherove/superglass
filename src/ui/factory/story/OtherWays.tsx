import { memo } from 'react'
import { otherWays } from '../../../factory/story/ways'
import { factoryOf } from '../../../model/factory'
import type { ArchDocument, Scenario } from '../../../model/types'
import { Button, Section } from '../../kit'
import { branch, goToWay } from './actions'
import { BRANCH_TITLE } from './commands'
import { CommandButton } from './TellingOptions'

/**
 * "Other ways this goes" (docs/design/ai-factory-story.md, 4.7): the scenarios that begin as this one does and
 * then differ, each with the step where it parts and a button that goes over to it at the same place, and the
 * button that makes one. No field says "branch": they are found by comparing steps. Kept from the first wave,
 * in the tab after the five parts the specification lists (docs/design/ai-factory-spec.md, 9.4).
 */
export interface OtherWaysProps {
  doc: ArchDocument
  scenario: Scenario
  defaultOpen: boolean
}

type Ways = ReturnType<typeof otherWays>

let found: { scenarios: readonly Scenario[]; scenario: Scenario; ways: Ways } | null = null

/** The other ways a scenario goes, compared again only when a scenario of the document changed, not on every edit of the drawing. */
function waysOf(doc: ArchDocument, scenario: Scenario): Ways {
  const scenarios = factoryOf(doc).scenarios
  if (!found || found.scenarios !== scenarios || found.scenario !== scenario) {
    found = { scenarios, scenario, ways: otherWays(doc, scenario) }
  }
  return found.ways
}

export const OtherWays = memo(function OtherWays({ doc, scenario, defaultOpen }: OtherWaysProps) {
  const ways = waysOf(doc, scenario)
  // Not there when there are none and the story is empty: there is nothing to part from yet.
  if (ways.length === 0 && scenario.steps.length === 0) return null
  return (
    <Section title="Other ways this goes" collapsible defaultOpen={defaultOpen} className="story-ways">
      {ways.length === 0 ? (
        <p className="story-note">No other scenario starts with the same steps as this one.</p>
      ) : (
        <ul className="story-ways__list">
          {ways.map((way) => (
            <li key={way.scenario.id} className="story-ways__way">
              <span className="story-ways__at">At step {way.at}</span>
              <span className="story-ways__name">{way.scenario.name}</span>
              <Button size="sm" className="story-ways__go" aria-label={`Go there: ${way.scenario.name}`} onClick={() => goToWay(way.scenario.id)}>
                Go there
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="story-ways__another">
        <CommandButton size="sm" command="story.branch" otherwise={branch}>
          {BRANCH_TITLE}
        </CommandButton>
      </div>
    </Section>
  )
})
