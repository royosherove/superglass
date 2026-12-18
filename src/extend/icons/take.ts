import { registerShapeTheme } from '../../art/registry'
import type { Extension } from '../format'
import type { Taken } from '../taking'
import { handOver } from './handOver'

/**
 * The taker of the kind "icons": makes a set part of the running app and answers how to give it back.
 *
 * Pure (no React, no DOM): it runs in the tab and in the server's process, so that a script can put a drawing
 * in the set it just made. The set comes in through the one call every set comes through
 * (`registerShapeTheme`, src/art/registry.ts): its row after the shipped sets and before Classic shapes, its pictures,
 * and its grammar as the maker of what it has not drawn. Whoever draws is told by the registry's news, so a
 * drawing that names the set shows the set's own pictures at once, and what stands in the moment it is given
 * back (the registry's rule for a set from outside: no drawing ever loses its look).
 *
 * No `change`: a change is give back and take in, in one tick, so a picture the agent dropped is gone and a
 * drawing shows stand-ins for no frame between.
 *
 * With the set come the papers it had (./papers.ts), said to the registry first (./handOver.ts).
 *
 * The content was read by the kind's check at the door (./work.ts); nothing is looked at here.
 */
export function take(extension: Extension): Taken {
  const theme = { id: extension.id, name: extension.name, description: extension.about }
  return { giveBack: handOver(extension, (pictures, maker) => registerShapeTheme(theme, pictures, maker)) }
}
