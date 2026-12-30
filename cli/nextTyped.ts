import { nextSaid } from '../src/api/next'
import type { Next, NextFacts } from '../src/api/next'
import { commandName } from './host/installed'

/** A next step as it is typed on this machine: with this command's name, the drawing as a line to copy names it, and behind it the place that was typed (`placeTyped`). */
export const nextTyped = (facts: NextFacts, drawing: string, place = ''): Next => nextSaid(facts, 'cli', { diagram: drawing, command: commandName(), place })
