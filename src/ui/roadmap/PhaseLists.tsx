import type { RoadmapRow } from '../../api/roadmap'
import { newsSaid, NOT_FITTING_HEAD } from '../../api/roadmapText'
import './roadmap.css'

/**
 * Under the roadmap's table, for the row in hand: what the phase is about, its three lists whole, then where the
 * scenario does not fit it. Mounted by the sheet "Roadmap" and by the dock of the view "Phases".
 */
export function PhaseLists({ row }: { row: RoadmapRow }) {
  return (
    <section className="roadmap__lists" aria-label={row.phase.name} data-roadmap="lists">
      <h3 className="roadmap__lists-head">
        {row.phase.name}
        {row.phase.about && <span>{row.phase.about}</span>}
      </h3>
      {newsSaid(row).map((news) => (
        <div key={news.head} className="roadmap__list">
          <h4>{news.head}</h4>
          {news.names.length > 0 ? (
            <ul>
              {news.names.map((name, index) => (
                <li key={`${index}-${name}`}>{name}</li>
              ))}
            </ul>
          ) : (
            <p>Nothing</p>
          )}
        </div>
      ))}
      {row.ran && row.problems.length > 0 && (
        <div className="roadmap__list roadmap__list--wide" data-roadmap="cannot">
          <h4>{NOT_FITTING_HEAD}</h4>
          <ul>
            {row.problems.map((problem, index) => (
              <li key={`${index}-${problem}`}>{problem}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
