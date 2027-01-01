import type { NamePlace, NamePut } from './nameRules'

/**
 * Why a name stands elsewhere than at its own place: `toolbar`, the bar over a selection came to stand on that
 * place; `taken`, its own place was not free at the last rest. Null for a name that no such thing has moved.
 */
export type NameAside = 'toolbar' | 'taken' | null

/** Where a name goes back to (`NameAsk.home`, `homeOut`, and `home` of its two lines), and why it stands elsewhere. */
export interface HomeKept {
  home: NamePlace | null
  homeOut: number
  homeOnTwo: NamePlace | null
  aside: NameAside
}

/** What a rest with nothing in hand knows of a name. */
interface AtRest {
  /** Where the rest before left it. */
  was: HomeKept
  /** Where the names are laid out now; null where it does not show. */
  put: Pick<NamePut, 'place' | 'out' | 'twoLines'> | null
  /** The camera stands as it stood at the rest before. */
  atHome: boolean
  /** For a bar of a Sankey in which a bar stands by hand: its side in the drawing as laid (`NameAsk.asLaid`). */
  asLaid: NamePlace | undefined
}

/**
 * Where a name goes back to from a rest with nothing in hand on: the place where it stands now. But the name of a bar
 * that a bar by hand keeps from its own place goes on asking for that one, so it is back there as soon as the place is
 * free, as after an undo. In another view its own place is the side as laid.
 */
export function homeAtRest({ was, put, atHome, asLaid }: AtRest): HomeKept {
  const own = atHome ? was.home : was.aside === null ? null : (asLaid ?? null)
  const stands = put && !put.twoLines ? put.place : null
  if (asLaid !== undefined && own !== null && stands !== own) return { home: own, homeOut: atHome ? was.homeOut : 0, homeOnTwo: null, aside: 'taken' }
  return { home: stands, homeOut: put?.out ?? 0, homeOnTwo: put?.twoLines ? put.place : null, aside: null }
}
