import { X } from 'lucide-react'
import { formatClock } from '../../../../factory'
import type { FactoryGraph } from '../../../../factory/engine/types'
import type { Scenario, ScenarioChange } from '../../../../model/types'
import { IconButton } from '../../../kit'
import { describeChange } from '../model/words'
import { dropOwnChange } from '../session'

/**
 * What the scenario in hand changes by itself (docs/design/ai-factory-spec.md, 10.4 and 10.6): the situation
 * every what-if is tried in. The lines stand in "Load", under the sources or what is listed, one for each change
 * in the words of `describeChange`, and only when there are any. A change is taken out here; it is put in from
 * Load (a source's rate) and by "Keep its changes in this scenario".
 */

const DAY = 86_400

/** When a change holds, for one with a start or an end: "Wed 10:00 to 11:00", "From Thu 09:00". Null for one that holds for the whole run. */
function whenWords(change: ScenarioChange, scenario: Scenario): string | null {
  const from = typeof change.from === 'number' && change.from > 0 ? change.from : null
  const until = typeof change.until === 'number' ? change.until : null
  if (from === null && until === null) return null
  const starts = formatClock(scenario.clock, from ?? 0)
  if (until === null) return `From ${starts}`
  const ends = formatClock(scenario.clock, until)
  if (from === null) return `Until ${ends}`
  // Within one day the weekday is said once.
  const [day, hour] = ends.split(' ')
  return until - from < DAY && starts.startsWith(`${day} `) ? `${starts} to ${hour}` : `${starts} to ${ends}`
}

/** The scenario's own changes, one line each with an "x". Nothing at all for a scenario that changes nothing. */
export function OwnChanges({ scenario, graph }: { scenario: Scenario; graph: FactoryGraph }) {
  if (scenario.changes.length === 0) return null
  return (
    <ul className="sim-panel-list sim-panel-own" aria-label="What this scenario changes">
      {scenario.changes.map((change, index) => {
        const when = whenWords(change, scenario)
        const words = describeChange(change, graph)
        return (
          <li key={index} className="sim-panel-change">
            <span className="sim-panel-line">
              {when !== null && <span className="sim-panel-when">{when}</span>}
              {words}
            </span>
            <IconButton size="sm" className="sim-panel-x" icon={<X />} label={`Take out: ${words}`} onClick={() => dropOwnChange(index)} />
          </li>
        )
      })}
    </ul>
  )
}
