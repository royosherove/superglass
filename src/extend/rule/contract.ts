import { RULE_ROWS } from '../../factory/advice/described'
import { intendedFact } from '../../factory/advice/read'
import { FACTORY_LIMITS } from '../../model/validate'
import { EXTENSION_SHAPE_FIELDS, EXTENSION_SHAPE_LIMITS, WITHHELD_SHAPE_FIELDS } from '../shapes/fields'
import example from './examples/gate-before-production.superglass-ext.json'
import { ruleKind } from './kind'
import { headingOf, placesSaid, RULE_LEVELS, RULE_LIMITS } from './vocabulary'

/**
 * The contract of a rule's content, in words: the section "A rule" of docs/extensions.md, and what an agent is
 * answered when it asks how a rule is written. It is ALL the chat's agent ever reads of a rule, so it says what
 * a way is, what "an agent" names and what a rule cannot be yet, and it ends with the one example the kind
 * ships.
 *
 * Every number and every list is read from the code that holds it (./vocabulary.ts, ../shapes/fields.ts, the
 * reader of a described rule, the file's bound of a fact's name), so the text cannot say what the check does
 * not hold. Pure, and loaded late.
 */

/** The longest id whose mark "That is intended" a file keeps: a mark is a fact named "intended." and the id. */
const MOST_ID = FACTORY_LIMITS.factName - intendedFact('').length

/** What a rule of contract 1 cannot be yet. An agent that is asked for one says so and makes the nearest rule. */
export const RULE_CANNOT_YET: readonly string[] = [
  'A fix of its own: a row has "That is intended" and no other button.',
  'A rule about a connector, about a call in the middle of a way, or about what a shape uses: a way goes along hand-offs, and only its last step may be a call.',
  'A row at the END of a way, "from where work starts", or "what judges the work": the app\'s own rule "No review on the way" says those.',
  'What is said about a shape (its model, its owner, a fact), or counting ("more than three agents on a layer").',
  'A rule about a run (how long, how much it costs): that is a check, another kind.',
  '"Will not run"; a rule for one drawing only; one sentence for many shapes.',
]

const bullets = (lines: readonly string[]): string[] => lines.map((line) => `- ${line}`)

export function ruleContractText(): string {
  return [
    '## A rule',
    '',
    `A rule of a drawing is what Build's list "To fix" flags, beside the rules the app ships, in every drawing of the workspace: \`"kind": "${ruleKind.id}", "contract": ${ruleKind.contract}\`. The extension's "name" is the rule's short name (it stands on the plate at a flagged shape) and its "id" names the rule's rows. Keep the id to ${MOST_ID} characters: a row is marked "That is intended" by a fact named "${intendedFact('')}" and the id, and a file keeps ${FACTORY_LIMITS.factName} characters of a fact's name.`,
    '',
    '    "content": {',
    '      "level": "warning",',
    '      "shapes": { "does": "agent", "not": { "family": "Agent processes" } },',
    '      "reaches": { "concept": ["production", "deploy", "release"] },',
    '      "without": { "concept": "approval-gate" },',
    '      "say": "{name} can write to {to} with no gate before it." }',
    '',
    '### What it flags',
    '',
    ...bullets([
      `"level" (required): ${RULE_LEVELS.map((level) => `"${level}" is listed under "${headingOf(level)}"`).join(', ')}. No other: only the engine knows that a drawing will not run.`,
      '"shapes" (required): the shapes the rule looks at. It flags every shape that takes part in a run and that "shapes" names, in every diagram of the drawing, one row a shape.',
      '"reaches": what a shape would have to reach. It flags only the shapes from which a way leads to a shape that "reaches" names. A way goes along hand-offs, and its last step may be a call: a connector to a store, a tool or a model is a call, and "writes to" is exactly that.',
      '"without" (only with "reaches"): what the rule asks for on the way. It flags only where such a way passes no shape that "without" names, its two ends apart. A shape that calls the end is on the way. A shape that "reaches" names is an end of a way and is never one that bars it: where what the rule asks for on the way is itself such a shape (a gateway is of the family "Models"), leave it out of "reaches" with "not".',
      'A shape that takes no part in a run (scenery: a shared filesystem, for one) is never reached, whatever "reaches" names: a connector to it hands on no work and is no call. Where a rule flags nothing for that reason, the line a person reads names the shape.',
      'At a shape with a diagram inside a way goes in, as a run does: at the shape its connector says it goes in at, else where work goes into that diagram. So a shape inside is reached, and a shape inside that "without" names bars all that goes in there: a gate inside a pipeline is a gate on the way. A way leaves a diagram along a connector that says it comes out of a shape inside; and where no hand-off leads on from a shape inside, its work ends there and goes on along the hand-offs of the shape around it that say no shape inside.',
      'The shape a rule looks at is one shape, whatever is inside it: every connector that leaves it, or a shape inside it, leads on, and nothing inside it is on the way. A call that comes out of a shape inside is that shape\'s call; a shape with a diagram inside that a way goes through makes no call of its own, as in a run.',
      `"say" (required): the sentence of a row. One line of ${RULE_LIMITS.say} characters at the most that ends as a sentence ends, with no "<" and no ">". Places: ${placesSaid()}. It must hold {name}, the flagged shape's name; {to} is the name of the shape reached by the shortest way, only with "reaches".`,
      `One row for each flagged shape, ${RULE_ROWS} at the most for one rule in one drawing; one more row then stands for the rest.`,
    ]),
    '',
    '### Which shapes',
    '',
    '"shapes", "reaches" and "without" are each a filter. Every field given must hold, and a list means any of its values. Fields:',
    '',
    ...bullets(Object.entries(EXTENSION_SHAPE_FIELDS).map(([field, words]) => `"${field}": ${words}.`)),
    '',
    `A label holds ${EXTENSION_SHAPE_LIMITS.wildcards} of * and ? and ${EXTENSION_SHAPE_LIMITS.label} characters at the most, a list ${EXTENSION_SHAPE_LIMITS.values} values, and "not" stands inside "not" and no deeper. Not for a rule:`,
    '',
    ...bullets(Object.entries(WITHHELD_SHAPE_FIELDS).map(([field, why]) => `"${field}": ${why}`)),
    '',
    '### "An agent"',
    '',
    '`"does": "agent"` names every shape an agent works: the agents and harnesses, an agent\'s steps (the family "Agent processes": "Ask a person", "Post to conversation") and a workflow or a service that runs like an agent. To leave an agent\'s steps out, add `"not": { "family": "Agent processes" }`. `"family": "Agents"` names that section of the catalogue alone, and leaves out everything else that runs like an agent.',
    '',
    '### What a rule cannot be yet',
    '',
    'Where one of these is asked, say so and make the nearest rule:',
    '',
    ...bullets(RULE_CANNOT_YET),
    '',
    `### An example: ${example.name}`,
    '',
    '```json',
    JSON.stringify(example, null, 2),
    '```',
  ].join('\n')
}
