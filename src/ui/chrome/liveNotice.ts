import { useLiveFeed } from '../../sim/liveFeed'
import type { LiveFeedStatus } from '../../sim/liveFeed'
import { useUI } from '../../store/uiStore'

/**
 * The one thing the status bar says about the live feed in the AI factory interface
 * (docs/design/ai-factory-spec.md, 2.10). There a live event lights the shape and the connector it names and
 * sends no packet, which a person who knows the feed from Basic would take for a feed that does nothing. So
 * the first time in a session that an event is shown there, the bar says where the packets are, in the hint's
 * place, for a few seconds. Once: the flag is this module's, so a reload says it again and nothing is stored.
 */

/** How long the sentence stands in the hint's place. */
export const LIVE_NOTICE_MS = 6000

/**
 * The sentence. `chord` is the way to Basic as the registry prints it (`shortcutLabel`): "⇧0" on a Mac,
 * "Shift+0" elsewhere; left out when the command has no key right now.
 */
export function liveNoticeText(chord?: string): string {
  return `Live events light the drawing here. Basic${chord ? ` (${chord})` : ''} plays them as packets.`
}

const listeners = new Set<() => void>()
/** It has been said in this session. */
let said = false
/** When the sentence goes (milliseconds since 1970); 0 while it is not up. */
let until = 0
/** The bar has drawn it, and its time has been counted from then (`liveNoticeDrawn`). */
let drawn = false
let timer: ReturnType<typeof setTimeout> | null = null
let stopFeed: (() => void) | null = null

function tell(): void {
  for (const listener of [...listeners]) listener()
}

/** The sentence is up from now for its six seconds, whatever was left of an earlier count. */
function standFromNow(): void {
  if (timer !== null) clearTimeout(timer)
  until = Date.now() + LIVE_NOTICE_MS
  timer = setTimeout(() => {
    timer = null
    until = 0
    tell()
  }, LIVE_NOTICE_MS)
}

function onFeed(feed: LiveFeedStatus, before: LiveFeedStatus): void {
  // Only an event that was shown, and only where it lights the drawing: in Basic it is a packet, as ever.
  if (said || feed.shown <= before.shown) return
  const ui = useUI.getState()
  // With the interface hidden there is no bar to say it in: it waits for the next event.
  if (ui.appMode !== 'factory' || !ui.showUI) return
  said = true
  drawn = false
  standFromNow()
  tell()
}

/**
 * The status bar has drawn the sentence: its six seconds count from this moment. On a busy page the bar draws
 * some tenths of a second after the event (the feed's counters reach the interface a few times a second, and
 * then the app is drawn), and that wait is not time anyone could read in. Counted once for each time it comes up.
 */
export function liveNoticeDrawn(): void {
  if (drawn || until === 0) return
  drawn = true
  standFromNow()
}

/** True from the first live event shown in AI factory until the sentence's time is up. */
export function liveNoticeIsUp(now: number = Date.now()): boolean {
  return until > 0 && now < until
}

/**
 * Calls `listener` when the sentence comes up and when its time is over. The feed is watched for as long as
 * someone listens. Returns a function that stops listening.
 */
export function onLiveNotice(listener: () => void): () => void {
  listeners.add(listener)
  stopFeed ??= useLiveFeed.subscribe(onFeed)
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0) return
    stopFeed?.()
    stopFeed = null
  }
}

/** For tests: as if the page had just been loaded. */
export function resetLiveNotice(): void {
  if (timer !== null) clearTimeout(timer)
  timer = null
  said = false
  drawn = false
  until = 0
}
