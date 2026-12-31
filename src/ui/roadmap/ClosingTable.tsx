import { useSyncExternalStore } from 'react'
import { nameInMarksWhole } from '../../api/labelSaid'
import { newsCounted, PICTURE_SAID, WORKING_OUT } from '../../api/roadmapText'
import { useRoadmapChoice } from './choice'
import { phaseFactNow } from './fact'
import { roadmapStanding, useRoadmapNumbers } from './numbers'
import './roadmap.css'
import { PLATE_TITLE } from './words'

/**
 * THE ROADMAP BEFORE A ROOM: the one slide after the last phase of a walk through the phases. A row a phase:
 * its name, how much it brings and takes away, and the one number with what it was, at a size a room reads
 * from the back. The sheet is not the place there: it covers the drawing and closes when a row is chosen.
 */
export function ClosingTable() {
  const roadmap = useSyncExternalStore(useRoadmapNumbers.subscribe, roadmapStanding)
  const which = useRoadmapChoice((s) => s.which)
  return (
    <section className="roadmap-plate" aria-label={PLATE_TITLE} data-roadmap="plate">
      <h2 className="roadmap-plate__title">{PLATE_TITLE}</h2>
      {roadmap ? (
        <table className="roadmap-plate__table">
          <tbody>
            {roadmap.rows.map((row) => (
              <tr key={row.phase.id}>
                <th scope="row">{row.phase.name}</th>
                <td>{newsCounted(row)}</td>
                {!roadmap.picture && <td className="roadmap-plate__number">{phaseFactNow(row.phase.id, which).say}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p>{WORKING_OUT}</p>
      )}
      {roadmap && <p className="roadmap-plate__from">{roadmap.picture ? PICTURE_SAID : roadmap.scenario ? `Numbers from ${nameInMarksWhole(roadmap.scenario.name)}, simulated.` : ''}</p>}
    </section>
  )
}
