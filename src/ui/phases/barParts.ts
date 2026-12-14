import type { ReactNode } from 'react'
import type { ID, Phase } from '../../model/types'

/**
 * THE SLOT of the phases' bar: what other seats mount on it without a line in the bar's own files. The roadmap
 * registers its number and its button as parts, the one short fact of a phase, and the slide that closes a walk
 * through the phases before a room. With nothing registered the bar has no part, a phase no fact and the walk
 * no closing slide, and all is whole without them.
 */

export interface BarPart {
  id: string
  /** Where it stands among the parts: lower first. */
  order: number
  render: () => ReactNode
}

/**
 * The one short fact of a phase: a sentence in every state, and what the number in it is from. `stood`, while the
 * fact is worked out again: the sentence it makes way for, whose room a drawer of several lines keeps.
 */
export interface PhaseFact {
  say: string
  from?: string
  stood?: string
}

/**
 * What stands with the window where a phase holds the stage and the open view stands nothing for it (the view
 * "Phases" has both in its own card): `room` tells the stage's room of the window, and `away` is what stays in
 * the window's seat while a person has put it away.
 */
export interface WindowSeat {
  room: () => ReactNode
  away: (phases: readonly Phase[]) => ReactNode
}

type Take = () => void

let parts: readonly BarPart[] = []
let seat: WindowSeat | null = null
let teller: ((phaseId: ID) => PhaseFact | null) | null = null
let closing: { name: string; render: () => ReactNode } | null = null
const listeners = new Set<() => void>()

function changed(): void {
  for (const listener of listeners) listener()
}

/** Mounts a part on the bar. A part of the same id is replaced. Answers the function that takes it off again. */
export function registerBarPart(part: BarPart): Take {
  parts = [...parts.filter((other) => other.id !== part.id), part].sort((a, b) => a.order - b.order)
  changed()
  return () => {
    parts = parts.filter((other) => other !== part)
    changed()
  }
}

/** The parts in their order: the same list until one is registered or taken off. */
export function barParts(): readonly BarPart[] {
  return parts
}

export function onBarPartsChanged(listener: () => void): Take {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Registers the window's seat; who hears of the parts hears of it. Answers the function that takes it off again. */
export function registerWindowSeat(next: WindowSeat): Take {
  seat = next
  changed()
  return () => {
    if (seat !== next) return
    seat = null
    changed()
  }
}

export function windowSeat(): WindowSeat | null {
  return seat
}

/** Registers who tells a phase's one fact: it answers a sentence in EVERY state (the number, "Working out…", or why there is none), and null where it tells none. */
export function registerPhaseFact(tell: (phaseId: ID) => PhaseFact | null): Take {
  teller = tell
  return () => {
    if (teller === tell) teller = null
  }
}

/** The one short fact of a phase. Null when nobody is registered to tell it, and where its teller tells none. */
export function phaseFact(phaseId: ID): PhaseFact | null {
  return teller ? teller(phaseId) : null
}

const factListeners = new Set<() => void>()

/** Said by whoever tells the facts when a fact may read otherwise now (a number was worked out): who drew one draws again. */
export function phaseFactChanged(): void {
  for (const listener of factListeners) listener()
}

export function onPhaseFactChanged(listener: () => void): Take {
  factListeners.add(listener)
  return () => factListeners.delete(listener)
}

/** Registers the one slide after the last phase of a walk before a room, under the name the line while presenting calls it by. */
export function registerClosingSlide(name: string, render: () => ReactNode): Take {
  const slide = { name, render }
  closing = slide
  return () => {
    if (closing === slide) closing = null
  }
}

export function closingSlideName(): string | null {
  return closing?.name ?? null
}

export function closingSlide(): (() => ReactNode) | null {
  return closing?.render ?? null
}
