/**
 * THE MARK OF A CONTROL WHOSE PRESS TURNS THE PHASE SHOWN: the names and the two arrows of the phases' picker,
 * and "All phases at once". Worn where such a control is drawn and read by a window that stands through that
 * press (the options of a shape), so that neither folder reads a class of the other.
 */
const MARK = 'data-turns-phase'

/** Spread onto such a control, or onto what holds several of them. */
export const turnsPhase = { [MARK]: '' } as const

/** The target of an event is such a control, or lies in one. */
export function onPhaseTurn(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(`[${MARK}]`) !== null
}
