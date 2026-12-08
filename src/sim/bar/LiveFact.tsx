import { liveMark } from './feedText'
import { useFeedNow } from './useFeedNow'
import './liveFeed.css'

/**
 * What the status bar says of live events, in words at every width and in both interfaces: from whom they
 * arrive and how many were shown, or that a person stopped them. Nothing at other times: a count that moves
 * is what tells a room that events arrive.
 */
export function LiveFact() {
  const { feed, now } = useFeedNow()
  const mark = liveMark(feed, now)
  if (mark === null) return null
  return (
    <span className="chrome-status__fact livefact" data-state={mark.state} data-testid="live-fact">
      {mark.fact}
    </span>
  )
}
