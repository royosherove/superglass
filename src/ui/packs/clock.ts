import { GRACE_MS } from '../chrome/toastTiming'

/** How long the card "New pack installed" stays, in milliseconds. */
export const CARD_STAYS_MS = 10_000

export interface CardClock {
  /** Holds the clock where it is (true), or lets it go on from there (false). */
  hold: (held: boolean) => void
  /** The share of its time that is left, from 1 down to 0: what the bar draws. */
  left: () => number
}

/**
 * The one clock of a card: it says when the card goes and how much of its time is left, so the bar can never be
 * ahead of the card nor behind it. It is made standing and goes once it is let go of. Held, it stands; let go
 * again, it goes on from where it stood with never less than the grace that a message has, so that a card does
 * not go the moment a pointer leaves it. `onEnd` is called once, when the time has run out.
 */
export function cardClock(onEnd: () => void): CardClock {
  let left = CARD_STAYS_MS
  /** When it last began to go; null while it stands. */
  let since: number | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let over = false
  const leftNow = (): number => (since === null ? left : Math.max(0, left - (Date.now() - since)))
  const end = (): void => {
    over = true
    onEnd()
  }
  return {
    hold(held) {
      if (over || held === (since === null)) return
      left = held ? leftNow() : Math.max(left, GRACE_MS)
      since = held ? null : Date.now()
      clearTimeout(timer)
      if (!held) timer = setTimeout(end, left)
    },
    left: () => leftNow() / CARD_STAYS_MS,
  }
}
