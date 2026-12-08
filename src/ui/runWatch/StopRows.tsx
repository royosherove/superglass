import { useEffect } from 'react'
import { stageScope } from '../../factory'
import { AT_THIS_STOP } from '../../factory/words/watch'
import type { ID } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { hoverGivesWay, seenOnCard } from './follow'
import { shortRows, watchRows } from './rows'
import type { ShortForm, WatchList } from './rows'
import { useStopFacts } from './useStopFacts'
import './watch.css'

/**
 * The short rows of a stop, a line each: the ONE part that draws them, for the hover at the stop's mark
 * (./WatchHover.tsx) and for the head of the stopped shape's card. Before a room it draws the room's rows.
 */
export function ShortLines({ list, form }: { list: WatchList; form?: ShortForm }) {
  const room = useUI((s) => s.presenting)
  return (
    <>
      {shortRows(list.rows, { room, form }).map((words) => (
        <span key={words} className="watch-row">
          {words}
        </span>
      ))}
    </>
  )
}

/**
 * The rows of a stop at the head of the card "What … is" of the shape the run stands at (a hover shows
 * everything its item has, never one thing in place of another): under the quiet line "At this
 * stop", over the card's own words. It draws nothing unless the run stands at a stop at that shape, in the
 * diagram the stage shows. A card that comes takes the watch's own hover away: one pointer, one card.
 */
export function StopRows({ node }: { node: ID }) {
  const facts = useStopFacts()
  const shows = facts !== null && facts.stop.shape === node && facts.stop.scope === stageScope()
  useEffect(hoverGivesWay, [])
  useEffect(() => {
    if (shows) seenOnCard()
  }, [shows])
  if (!shows) return null
  return (
    <div className="watch-stop" data-watch-stop="">
      <span className="watch-at">{AT_THIS_STOP}</span>
      <ShortLines list={watchRows(facts)} />
    </div>
  )
}
