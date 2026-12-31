import { nameInMarksWhole, nameOnOneLine } from '../../api/labelSaid'
import type { InsertPlan } from '../../model/block'
import { phasesOf } from '../../model/phases'
import type { ArchDocument, ID } from '../../model/types'
import { nameOf } from '../../model/unwrap'
import { FACTORY_LIMITS } from '../../model/validate'

/**
 * Every sentence of "Insert a block…": its one name, what the dialog says will happen, and what the toast says
 * did. Both are read from the plan (model/block.ts), so the dialog promises what the insert does.
 */

/** The one name: of the command, of its row in the Insert menu and of the dialog. */
export const INSERT_A_BLOCK = 'Insert a block…'

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

const shape = (doc: ArchDocument, id: ID | undefined): string => (id !== undefined && doc.nodes[id] ? nameOf(doc.nodes[id]) : 'a shape')

const story = (doc: ArchDocument, id: ID | undefined): string => nameInMarksWhole(doc.factory?.scenarios.find((one) => one.id === id)?.name ?? 'the story')

const listed = (numbers: readonly number[]): string => (numbers.length < 2 ? `step ${numbers[0]}` : `steps ${numbers.slice(0, -1).join(', ')} and ${numbers[numbers.length - 1]}`)

/** Where the block goes, after "goes" or "Inserted <name>". `doc` is the diagram before the insert. */
function where(plan: InsertPlan, doc: ArchDocument): string {
  if (plan.from === undefined) return 'in free room, wired to nothing'
  if (plan.to !== undefined) return `between ${shape(doc, plan.from)} and ${shape(doc, plan.to)}`
  return plan.branch ? `after ${shape(doc, plan.from)}, as a second way out: the work that takes it ends at the block` : `after ${shape(doc, plan.from)}`
}

/** What stays as it was: where the block comes in with a phase on a connector that an earlier phase has too, the connector is kept for the phases before, and their stories with it. */
function stays(plan: InsertPlan, doc: ArchDocument): string[] {
  const phase = plan.kept ? phasesOf(doc).find((one) => one.id === plan.holder.phase) : undefined
  if (!plan.kept || !phase) return []
  const told = plan.kept.stories.map((id) => story(doc, id))
  const stories = told.length > 0 ? `, and ${told.join(', ')} ${told.length === 1 ? 'is' : 'are'} told as before` : ''
  return [`Before ${nameOnOneLine(phase.name)} the work still goes from ${shape(doc, plan.from)} straight to ${shape(doc, plan.to)}${stories}.`]
}

/** What becomes of the block's steps, one sentence for each story that is told them or is not. */
function steps(plan: InsertPlan, doc: ArchDocument, done: boolean): string[] {
  if (plan.steps === 0) return []
  const its = `Its ${count(plan.steps, 'step')}`
  const not = `${plan.steps === 1 ? (done ? 'was' : 'is') : done ? 'were' : 'are'} not added to`
  const goes = plan.steps === 1 && !done ? 'goes' : done ? 'went' : 'go'
  // On a connector every story that travels it is told the steps: several are said in one sentence.
  const several = plan.told.length > 1 ? [`${its} ${goes} into the ${plan.told.length} stories that travel that connector (${plan.told.map((one) => story(doc, one.scenario)).join(', ')}), and each goes on to ${shape(doc, plan.to)}.`] : []
  const lines = several.length > 0 ? several : plan.told.map((one) => {
    // Each run goes after the step whose number is its place in the list; they are kept the last first.
    const after = listed([...one.at].reverse())
    const on = plan.to !== undefined ? `, and the story goes on to ${shape(doc, plan.to)}` : ''
    return `${its} ${goes} into ${story(doc, one.scenario)} after ${after}${on}.`
  })
  for (const one of plan.untold) {
    if (one.why === 'cannotHappen') lines.push(`${its} ${not} ${story(doc, one.scenario)}: the story goes on from ${shape(doc, plan.from)} another way, so a step of it could not happen.`)
    else if (one.why === 'tooMany') lines.push(`${its} ${not} ${story(doc, one.scenario)}: a story holds ${FACTORY_LIMITS.steps} steps at the most.`)
    else if (one.scenario !== undefined) lines.push(`${its} ${not} ${story(doc, one.scenario)}: no step of it ends at ${shape(doc, plan.from)}.`)
    else lines.push(`${its} ${plan.steps === 1 ? 'is' : 'are'} told in no story: no step of a story ends at ${shape(doc, plan.from)}.`)
  }
  if (lines.length > 0) return lines
  return [plan.from === undefined ? `${its} ${plan.steps === 1 ? 'is' : 'are'} told in no story yet.` : `${its} ${plan.steps === 1 ? 'is' : 'are'} told in no story: no story travels that connector.`]
}

/** Where what the block sends back goes. */
function backs(plan: InsertPlan, doc: ArchDocument): string[] {
  if (plan.backs === 0) return []
  return [plan.from === undefined ? 'What it sends back goes nowhere yet: draw it to where it should go.' : `What it sends back goes to ${shape(doc, plan.from)}.`]
}

/** What the dialog says will happen, before anything does. */
export function willSay(plan: InsertPlan, doc: ArchDocument): string {
  return [`${plan.name} goes ${where(plan, doc)}.`, ...stays(plan, doc), ...steps(plan, doc, false), ...backs(plan, doc)].join(' ')
}

/**
 * What the toast says was done: what was counted in, the stories, where what is sent back goes, what is new
 * under Build's "To fix" (`newToFix`), and the key that takes it out.
 */
export function didSay(plan: InsertPlan, doc: ArchDocument, newToFix: readonly string[], undo: string | undefined): string {
  const counted = `${count(plan.unwrap.shapes.length, 'shape')}, ${count(plan.wires.length + plan.unwrap.edges.length, 'connector')}`
  const fix = newToFix.length > 0 ? [`New to fix: ${newToFix.join(' ')}`] : []
  return [`Inserted ${plan.name} ${where(plan, doc)}: ${counted}.`, ...stays(plan, doc), ...steps(plan, doc, true), ...backs(plan, doc), ...fix, ...(undo ? [`${undo} takes it out.`] : [])].join(' ')
}
