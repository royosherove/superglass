import { MEASURES } from '../../factory/engine'
import agentsCost from './examples/asked/01-agents-cost.json'
import { BESIDE_THE_BUILT_IN } from './kind'
import costOfEachLayer from './examples/asked/07-cost-of-each-layer.json'
import aButton from './examples/asked/11-a-button-that-adds-a-reviewer.json'
import type { RowsOf } from './types'
import { BLOCKS_BUILT, CANNOT_BE_YET, fieldsOf, NOT_BUILT_YET, PLACES, ROWS_BUILT, SHAPE_MEASURES, UNIT_WORDS, VIEW_CONTRACT, VIEW_ICONS, VIEW_LENSES, VIEW_LIMITS, VIEW_MEASURES } from './vocabulary'
import type { FieldInfo, ViewBlockId } from './vocabulary'

/**
 * The contract of a view's content, in words: the section "A view" of docs/extensions.md, and what an agent is
 * answered when it asks how a view is described. It is ALL the chat's agent ever reads of a view, so beside the
 * vocabulary it says what a view cannot be yet and what to say then, with three asked sentences and their answers.
 *
 * Every word of the vocabulary is read from its list (./vocabulary.ts) and every asked sentence from its file
 * (./examples/asked), so the text cannot say what the check does not hold. It offers only what this build draws.
 * Pure, and loaded late: it brings the vocabulary with it.
 */

const L = VIEW_LIMITS

const quoted = (words: readonly string[]): string => words.map((word) => `"${word}"`).join(' | ')

/** How each block that this build draws is written (a test holds that each has its line). A block the contract names and this build does not draw has none: it is said under "cannot be yet". */
const BLOCK_SYNTAX: Readonly<Partial<Record<ViewBlockId, string>>> = {
  facts: `{ "block": "facts", "title"?, "facts": [ { "name", "value" } ] }: one to ${L.facts} facts.`,
  table: `{ "block": "table", "title"?, "of": ${quoted(ROWS_BUILT)}, "columns": [1 to ${L.columns} fields], "sort"?: field, "order"?: "most" | "least", "top"?: 1 to ${L.rows}, "where"?: { "field", "is": "over" | "under" | "is", "value" } }: sorted by "sort" (else by its first column), the largest first unless "order" is "least"; "where" keeps the rows whose field is over or under a number, or is a text or a number; "top" keeps the first few.`,
}

/** What the rows of a source are, as the text heads their fields. */
const ROWS_ARE: Readonly<Record<RowsOf, string>> = {
  shapes: 'a row for every shape that takes part in the run',
  work: 'a row for every piece of work',
}

/** An asked sentence as its file has it: the description that answers it, or what to say and the nearest view. */
interface Asked {
  asks: string
  can: boolean
  says?: string
  extension: { content: unknown } | null
}

/** The three asked sentences the text carries: one a view answers, one with the nearest view, one with no view. */
const ASKED: readonly Asked[] = [agentsCost, costOfEachLayer, aButton]

function askedLines(asked: Asked, at: number): string[] {
  const lines = [`${at + 1}. "${asked.asks}"`]
  if (asked.says !== undefined) lines.push(`   Say: "${asked.says}"`)
  if (asked.extension === null) lines.push('   Make no view.')
  else lines.push(`   ${asked.can ? 'The view' : 'The nearest view'}, its "content": \`${JSON.stringify(asked.extension.content)}\``)
  return lines
}

/** What a field holds, in the brackets after its name: for a number its unit, which is what a `where` compares. */
function holds(field: FieldInfo): string {
  if (!field.number) return ''
  return ` (${field.unit === undefined ? 'a number' : UNIT_WORDS[field.unit]})`
}

/** What a `where` compares a number with: said once, under the fields that say their units. */
export const WHERE_COMPARES =
  'A table writes a number as the app says it ("4.1 min", "71%", "$22.60"); a "where" with "over" or "under" compares the number itself, in the unit its field names above: ' +
  '"waited more than an hour" is { "field": "longestWait", "is": "over", "value": 3600 }, "busy over 80%" is { "field": "busy", "is": "over", "value": 0.8 }. ' +
  'With "is" the "value" is that number, or the text as the table writes it.'

function fieldLines(of: RowsOf): string[] {
  return [`### Fields of ${of} (${ROWS_ARE[of]})`, '', ...fieldsOf(of).map((field) => `- \`${field.id}\`${holds(field)}: ${field.about}.`), '', WHERE_COMPARES, '']
}

/** The contract of a view's content, number 1, as Markdown: the section "A view". */
export function viewContractText(): string {
  const shapeOnly = Object.entries(SHAPE_MEASURES)
  return [
    '## A view',
    '',
    `A view is a tab of the AI factory beside ${BESIDE_THE_BUILT_IN}. A view that is added is a description: data (contract ${VIEW_CONTRACT}) that the app fills from the run on the stage. It reads the run and changes nothing in the drawing; no code of a description ever runs. Every number is the whole run's.`,
    '',
    '### The content',
    '',
    '    "content": {',
    '      "icon": "coins", "plays": "load", "lens": "cost",',
    '      "hint": "Click a row to find its shape on the stage.",',
    '      "card":   { "say": "...", "facts": [ { "name": "...", "value": "..." } ] },',
    '      "dock":   { "title": "Costs", "open": true, "blocks": [ ... ] },',
    '      "panel":  { "blocks": [ ... ] },',
    '      "plates": { "of": "shapes", "by": "cost", "order": "most", "top": 3, "line": "..." } }',
    '',
    `- \`card\` is required: \`say\` is one sentence of ${L.say} characters at most, with up to ${L.facts} \`facts\` (a name of ${L.factName}, a value of ${L.factValue}). Everything else may be left out.`,
    `- \`icon\`: one of ${VIEW_ICONS.join(', ')}. Left out: ${VIEW_ICONS[0]}.`,
    '- `plays`: "lead" (one piece of work), "load" (everything the scenario sends) or "keep" (what is on the stage). Left out: "load".',
    `- \`lens\`: one of ${VIEW_LENSES.join(', ')}. Left out: none.`,
    `- \`hint\`: one sentence for the status bar, ${L.hint} characters at most.`,
    `- \`dock\` (under the stage): up to ${L.dockBlocks} blocks, a \`title\` of ${L.title} characters, and \`open\` (left out: open). \`panel\` (the side tab): up to ${L.panelBlocks} blocks.`,
    `- \`plates\`: marks the first \`top\` (1 to ${L.platesTop}; left out: 3) shapes by a field that is a number, the most first unless \`order\` is "least", each with a \`line\` of ${L.line} characters; their shapes are lit. Nothing else is drawn on the stage.`,
    `- The whole content has ${L.characters.toLocaleString('en-US')} characters at most.`,
    '',
    '### Blocks',
    '',
    ...BLOCKS_BUILT.map((id) => `- ${BLOCK_SYNTAX[id]}`),
    '',
    ...ROWS_BUILT.flatMap(fieldLines),
    '### Sentences with places',
    '',
    `A \`say\`, a fact's \`value\` and a plate's \`line\` are plain text with places in braces (${PLACES.join(', ')}):`,
    '',
    `- \`{measure.<id>}\`: a measure of the whole run: ${VIEW_MEASURES.map((id) => `${id} (${MEASURES[id].name})`).join(', ')}.`,
    '- `{scenario}`: the scenario in hand, by name.',
    "- `{count}`: how many rows the view's first table has.",
    "- `{top.<field>}`: a field of the first row of the plates' rule, else of the first table.",
    "- in a plate's `line`, `{<field>}`: a field of that plate's shape.",
    '',
    `${shapeOnly.map(([id]) => `\`${id}\``).join(' and ')} are measures of one shape, never of the whole run: write ${shapeOnly.map(([, field]) => `{top.${field}}`).join(' and ')}, or the column in a table.`,
    'Nothing is worked out in a sentence: no sums, no conditions. A brace that is no place is refused. A place may come to 1 as well as to many: word the sentence so that it reads either way ("Finished: {measure.done}").',
    '',
    '### What a view cannot be yet',
    '',
    ...CANNOT_BE_YET.map((item) => `- ${item}`),
    '',
    'Named by the contract and not built in this app yet (the check refuses each):',
    '',
    ...NOT_BUILT_YET.map((item) => `- ${item}`),
    '',
    'For a wish beyond this, make the nearest view that CAN be made and say in one sentence what is missing. Never press the wish into a table and call it done. Where no view is near, make none: say what a view cannot do and what would answer the wish instead.',
    '',
    '### Three asked sentences with their answers',
    '',
    ...ASKED.flatMap(askedLines),
    '',
    '### When a description is refused',
    '',
    'Every fault is said at once, each in a sentence that names the field and what is allowed. Mend all of them and send the description again.',
    '',
  ].join('\n')
}
