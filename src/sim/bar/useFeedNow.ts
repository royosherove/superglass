import { useEffect, useState } from 'react'
import { useLiveFeed } from '../liveFeed'
import type { LiveFeedStatus } from '../liveFeed'
import { LIVE_ARRIVING_MS } from './feedText'

/**
 * The feed with a moment to read it at, for whoever draws where live events stand (`liveNow`). "Arriving" ends
 * by the clock and by no event: the moment is brought up to date when the latest message is no longer new, and
 * the reader is drawn again. Until then an older moment answers the same: a message that came after it is new.
 */
export function useFeedNow(): { feed: LiveFeedStatus; now: number } {
  const feed = useLiveFeed()
  const [now, setNow] = useState(() => Date.now())
  const until = feed.at === null ? null : feed.at + LIVE_ARRIVING_MS
  useEffect(() => {
    if (until === null) return
    // A frame later than the moment itself: a timer may fire a touch early, and nothing would then end "arriving".
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, until - Date.now()) + 16)
    return () => clearTimeout(timer)
  }, [until])
  return { feed, now }
}
