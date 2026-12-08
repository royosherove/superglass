import type { ArchDocument, ID } from '../../model/types'
import { registerRule } from './rulebook'
import type { RuleRow } from './rulebook'
import type { Sighting } from './rules'

/**
 * For the tests of the rulebook and of what follows it (Build's list): a rule made by hand, and how a test puts
 * one in force without leaving it there. Not for the app's own code.
 */

/** A rule that flags those of the named shapes that the main diagram has, one sentence a shape: "x-gate flags coder." */
export function flagging(code: string, level: RuleRow['level'], title: string, nodes: readonly ID[]): RuleRow {
  const find = (doc: ArchDocument): Sighting[] =>
    nodes
      .filter((node) => Object.hasOwn(doc.nodes, node))
      .map((node) => {
        const at = { node }
        return { level, code, at, say: `${code} flags ${node}.`, id: '', title, all: [at], involves: { nodes: [node], edges: [] }, intendedAt: at }
      })
  return { code, level, title, find }
}

const takenIn: Array<() => void> = []

/** Puts a rule in force for a test. Answers what takes it back before the test ends. */
export function putInForce(row: RuleRow): () => void {
  const takeBack = registerRule(row)
  takenIn.push(takeBack)
  return takeBack
}

/** For an `afterEach`: takes back what `putInForce` left in force. The rulebook is one for a whole test file. */
export function takeBackAll(): void {
  for (const takeBack of takenIn.splice(0)) takeBack()
}
