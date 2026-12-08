import type { Vec3 } from '../../model/types'
import type { PickRay } from './hitTest'

/**
 * Decides which ONE of the things within reach of the pointer is being pointed at.
 *
 * Connectors are thin, so each has a generous target round it, and where two run close together their
 * targets overlap. If both answered a ray cast, which one got hovered and which one got the click would
 * depend on bookkeeping order. Here every contender is tested against the ray together and only the one the
 * pointer is nearest to answers, so two close lines split the space between them down the middle.
 */

export interface Candidate {
  /** Distance along the ray. */
  distance: number
  /** The point being pointed at. */
  point: Vec3
  /** How far off the pointer is, as a share of the tolerance: 0 = dead on, 1 = only just within reach. */
  miss: number
}

export interface Contender<View> {
  test: (ray: PickRay, view: View) => Candidate | null
}

export interface PickArena<View> {
  /** Adds a contender; call the returned function to remove it again. */
  enter: (contender: Contender<View>) => () => void
  /**
   * What `contender` should answer to this ray: its candidate when it is the one being pointed at, null when it
   * is out of reach or another contender is nearer. Every contender asked about the same ray, in the same turn
   * of the event loop, gets an answer from the same single round of tests.
   */
  ask: (contender: Contender<View>, ray: PickRay, view: View) => Candidate | null
}

interface Round<View> {
  ox: number
  oy: number
  oz: number
  dx: number
  dy: number
  dz: number
  view: View
  winner: Contender<View> | null
  candidate: Candidate | null
}

/** How much nearer along the ray a contender must be before depth, rather than aim, decides between two. */
const SAME_DEPTH = 1e-6

export function createPickArena<View>(sameView: (a: View, b: View) => boolean): PickArena<View> {
  const contenders = new Set<Contender<View>>()
  let round: Round<View> | null = null

  const play = (ray: PickRay, view: View): Round<View> => {
    let winner: Contender<View> | null = null
    let best: Candidate | null = null
    for (const contender of contenders) {
      const candidate = contender.test(ray, view)
      if (!candidate) continue
      // The better aim wins; on equal aim (two labels, say) the one in front does.
      const better =
        !best || candidate.miss < best.miss - SAME_DEPTH || (Math.abs(candidate.miss - best.miss) <= SAME_DEPTH && candidate.distance < best.distance)
      if (better) {
        winner = contender
        best = candidate
      }
    }
    return {
      ox: ray.origin.x,
      oy: ray.origin.y,
      oz: ray.origin.z,
      dx: ray.direction.x,
      dy: ray.direction.y,
      dz: ray.direction.z,
      view,
      winner,
      candidate: best,
    }
  }

  return {
    enter(contender) {
      contenders.add(contender)
      round = null
      return () => {
        contenders.delete(contender)
        round = null
      }
    },
    ask(contender, ray, view) {
      const current =
        round &&
        round.ox === ray.origin.x &&
        round.oy === ray.origin.y &&
        round.oz === ray.origin.z &&
        round.dx === ray.direction.x &&
        round.dy === ray.direction.y &&
        round.dz === ray.direction.z &&
        sameView(round.view, view)
      if (!current) {
        round = play(ray, view)
        // A round answers one ray cast, which runs to the end before anything else can happen. It is thrown
        // away straight after, so a connector that moves under a resting pointer is never judged by old news.
        queueMicrotask(() => {
          round = null
        })
      }
      return round && round.winner === contender ? round.candidate : null
    },
  }
}
