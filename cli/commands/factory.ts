import { stat } from 'node:fs/promises'
import path from 'node:path'
import { readRunAsked } from '../../server'
import { AskedError, FactoryRequestError, IMPORT_WORDS, importRun, readFactoryAsked, readImportRequest, STANDARD_INPUT, traceFileName } from '../../src/api'
import { factoryTextTyped, QUIET_LINE } from '../../src/factory/whileQuiet'
import { CAPTION_LIMIT } from '../../src/factory/story/captionFit'
import type { OpResult } from '../../src/api'
import { show, showSome } from '../../src/api/fields'
import { NAME, TECH } from '../../src/name.mjs'
import { flag, number, oneOf, parserSaid, text } from '../args'
import type { Parsed } from '../args'
import { ServerError } from '../client'
import { DIAGRAM_ARGUMENT, GLOBAL_HELP, identity } from '../command'
import type { Command } from '../command'
import { CliError, EXIT, UsageError } from '../errors'
import { readSource } from '../files'
import { plural, resultLine, sentence, sentenceInLines } from '../format'
import { placeOf } from '../many'
import { commandOver, toCopy } from '../toCopy'
import { openDiagram } from '../where'
import { isNone, WORK_WORDS, workNamed } from './view'

/**
 * The AI factory side of a diagram from the command line: how it will run, its scenarios, and a run worked out
 * on the spot (docs/design/ai-factory-core.md, 7.5). None of it needs a browser.
 */

const factoryCommand: Command = {
  name: 'factory',
  group: 'Factory',
  summary: 'say how the diagram will run as a factory, and what is left to fix',
  usage: `${NAME.command} factory <diagram> [options]`,
  help: `Says how the diagram will run: how the drawing is read; the parts with who does the work, how many at
once, how long, how a visit can end and what it costs; the connectors that are not plain hand-offs (a call,
uses, a relation); what is left to fix, numbered, each finding as the Build view of the app says it and under
it its fixes by name; what was marked as intended; the scenarios with what they send; the kinds of work and
the office hours.

The numbers come from each shape's concept; what was set on a shape is marked. Change them with
"${NAME.command} apply" (updateShape / updateConnector with "factory", or updateWhere for many at once). A finding
that is meant to be so is marked as intended on its shape: updateShape with
"factory": { "facts": { "intended.<code>": "yes" } }, the code as the finding gives it.

What holds for a drawing of plain shapes, such as an architecture drawing:
${sentenceInLines(QUIET_LINE, 110)}

Arguments
${DIAGRAM_ARGUMENT}

Options
  --only <part>          one part alone: findings (what is left to fix, the ideas, what was marked as
                         intended), scenarios, or movies (each movie told whole in words: what it
                         plays, its length, every camera mark with its number, its second and what
                         it shows, what is too fast and what is not played)
  --scenario <name>      one scenario, by its id or its name: it is told whole (its steps, changes,
                         what-ifs, what it expects, what cannot happen) and the findings of the other
                         scenarios are left out. Alone it does not shorten the answer: with
                         --only findings it gives the drawing's findings and that scenario's, with
                         --only scenarios that scenario alone.

${GLOBAL_HELP}
                         (with --json: { shapes, apart, connectors, kinds, office, entries, problems: [{ level,
                         group, code, title, say, at, fixes, ops, canBeIntended }], kept, basis, text };
                         with --only: { problems, text }; with --scenario also scenarios: [the one])

Examples
  ${NAME.command} factory ticket-line
  ${NAME.command} factory ticket-line --only findings
  ${NAME.command} factory ticket-line --only findings --scenario "Ticket to merged pull request"
  ${NAME.command} factory ./ticket-line${TECH.drawing.written} --json`,
  options: { only: { type: 'string' }, scenario: { type: 'string' } },
  positionals: [1, 1],
  run: async (ctx, args) => {
    const handle = await openDiagram(args.positionals[0], ctx.globals, ctx.io)
    const flags = { only: text(args, 'only'), scenario: text(args, 'scenario') }
    try {
      const report = await handle.factory(readFactoryAsked(Object.fromEntries(Object.entries(flags).filter(([, word]) => word !== undefined))))
      const said = factoryTextTyped(report.text, commandOver('check', args.positionals[0], placeOf(handle, ctx.globals)))
      return { json: { ...identity(handle), ...report, text: said }, text: said.trimEnd() }
    } catch (error) {
      // A part or a scenario that is none is a refusal, whoever reads it: this command, or the server it asked.
      if (error instanceof AskedError || error instanceof FactoryRequestError || (error instanceof ServerError && error.status === 400)) throw new CliError(error.message, EXIT.refused)
      throw error
    }
  },
}

const scenariosCommand: Command = {
  name: 'scenarios',
  group: 'Factory',
  summary: 'list the scenarios of a diagram',
  usage: `${NAME.command} scenarios <diagram> [options]`,
  help: `Lists the scenarios of the diagram: its own in their order (the first is the one "${NAME.command} run" takes by
default), then the one every diagram has, "A working day".

Arguments
${DIAGRAM_ARGUMENT}

${GLOBAL_HELP}
                         (with --json: { scenarios: [{ id, name, about, load, starts, steps, changes, expects,
                         clock, builtIn, problems, text }] })

Examples
  ${NAME.command} scenarios ticket-line`,
  options: {},
  positionals: [1, 1],
  run: async (ctx, args) => {
    const handle = await openDiagram(args.positionals[0], ctx.globals, ctx.io)
    const listed = await handle.scenarios()
    const lines = listed.scenarios.map((scenario) => {
      // What it sends, in the words the app says a load in ("40 at once", "a stream for a working day", "a tour"):
      // they end the first line of the scenario's own text.
      const first = scenario.text.split('\n')[0]
      const after = first.indexOf('): ', first.lastIndexOf(`(${scenario.id}`))
      const sent = scenario.starts.reduce((sum, start) => sum + (Number.isInteger(start.count) && (start.count as number) > 0 ? (start.count as number) : 1), 0)
      const parts = [after >= 0 ? first.slice(after + 3) : scenario.load === 'stream' ? 'a stream of work' : sent > 1 ? `${sent} pieces of work` : 'one piece of work']
      if (scenario.steps.length > 0) parts.push(plural(scenario.steps.length, 'step'))
      if (scenario.changes.length > 0) parts.push(plural(scenario.changes.length, 'change'))
      if ((scenario.whatIfs ?? []).length > 0) parts.push(plural((scenario.whatIfs ?? []).length, 'what-if'))
      if (scenario.expects.length > 0) parts.push(plural(scenario.expects.length, 'expectation'))
      if (scenario.problems.length > 0) parts.push(`${scenario.problems.length} that cannot happen`)
      return `${JSON.stringify(scenario.name)} (${scenario.id}${scenario.builtIn ? ', built in' : ''}): ${parts.join(', ')}${scenario.about ? `\n    ${scenario.about.replace(/\s+/g, ' ').trim()}` : ''}`
    })
    const own = listed.scenarios.filter((scenario) => !scenario.builtIn).length
    return {
      json: { ...identity(handle), scenarios: listed.scenarios },
      text: `${own === 0 ? 'No scenarios of its own; every diagram has this one' : `${plural(own, 'scenario')} of its own, and the one every diagram has`}:\n${lines.map((line) => `  ${line}`).join('\n')}\nSee one with: ${commandOver('scenario', args.positionals[0])} <name>${placeOf(handle, ctx.globals)}`,
    }
  },
}

/** A step as a flag names it: its number (6), or its id (st7). */
const stepNamed = (written: string): number | string => (/^\d+$/.test(written.trim()) ? Number(written.trim()) : written.trim())

/** The line that says how a scenario is run, for a person to copy: it names the diagram as it was typed and the scenario, each only where a shell hands it on as it is. */
export const runItWith = (diagram: string, name: string, place = ''): string => `Run it with: ${commandOver('run', diagram)} ${toCopy(name, '<the name of the scenario>')}${place}`

/**
 * The fields "addStep", "setStep", "removeSteps" and "removeWhatIf" of setScenario as the flags of "superglass
 * scenario" give them; undefined when none of the four flags is there. A flag that only goes with another is
 * refused without it: nothing is left unread.
 */
function oneAtATimeFields(args: Parsed): Record<string, unknown> | undefined {
  const [add, change, gone, whatIf] = ['add-step', 'set-step', 'remove-step', 'remove-what-if'].map((name) => text(args, name))
  const [at, hop, after, say] = ['at', 'hop', 'after', 'say'].map((name) => text(args, name))
  if (add === undefined && (at !== undefined || hop !== undefined)) throw new UsageError('--at and --hop go with --add-step "<words>": the shape the new step points at, or the connector it travels.', 'scenario')
  if (at !== undefined && hop !== undefined) {
    throw new UsageError('--at and --hop are two ways to place the new step, one of the two in a command: --at <shape> for a step that points at a shape, --hop "<A -> B>" for one that travels a connector. (A step with both is written as JSON, by --from.)', 'scenario')
  }
  if (change === undefined && say !== undefined) throw new UsageError('--say goes with --set-step <step>: the new caption of that step.', 'scenario')
  if (after !== undefined && (add === undefined) === (change === undefined)) {
    throw new UsageError('--after goes with --add-step or with --set-step, one of the two in a command: it is the step the new step, or the moved one, follows.', 'scenario')
  }
  if (change !== undefined && say === undefined && after === undefined) throw new UsageError('--set-step <step> needs --say "<words>" (its new caption) or --after <step> (its new place).', 'scenario')
  const place = after === undefined ? {} : { after: stepNamed(after) }
  const fields: Record<string, unknown> = {}
  if (add !== undefined) fields.addStep = { say: add, ...(at === undefined ? {} : { at }), ...(hop === undefined ? {} : { hop }), ...place }
  if (change !== undefined) fields.setStep = { step: stepNamed(change), ...(say === undefined ? {} : { say }), ...place }
  if (gone !== undefined) fields.removeSteps = gone.split(',').map(stepNamed)
  if (whatIf !== undefined) fields.removeWhatIf = whatIf
  return Object.keys(fields).length > 0 ? fields : undefined
}

const scenarioCommand: Command = {
  name: 'scenario',
  group: 'Factory',
  summary: 'show one scenario, set it from JSON, change one step of its story, or remove it',
  usage: `${NAME.command} scenario <diagram> <name> [--from <file|->] [--add-step <words>] [--set-step <step>] [--remove-step <steps>] [--remove-what-if <name>] [--remove] [options]`,
  help: `With a name alone: shows the scenario (what it sends, its numbered steps, its changes and checks, and what
about it cannot happen on the drawing).

With --from: makes the scenario when the diagram has none of that name, else replaces the fields the JSON
gives. The JSON holds the fields of the setScenario operation, all optional:

  {
    "about": "One ticket becomes a pull request.",
    "load": "one",
    "steps": [
      { "hop": "Ticket -> Coding agent", "say": "The agent picks the ticket up." },
      { "hop": "Coding agent -> Reviewer", "say": "A person reads the change." }
    ]
  }

A step is a hop along a connector that exists: "A -> B" (shape labels or ids), a connector id or label, or
{ "from", "to" }; "hops" for a split or a join; "say" alone is a caption. A step on a connector that is not
there is refused, with what is there; a step that cannot happen on the drawing is accepted and reported.
${CAPTION_LIMIT}
The answer warns for each step whose caption or title will be cut.

A story goes inside a shape along the connectors of its inner diagram: say "diagram" on the step or on the
hop ({ "hop": "Build -> Lint", "diagram": "g1" }), or nothing when its shapes are in one diagram only. A story
that stays outside a shape lets the inside run by itself.

Also: "starts" (with "label", a name for the first piece of work), "addWhatIf" ({ "name", "changes" }: ONE change
to try without touching the drawing, added to the what-ifs the scenario has, or the one of that name changed;
a change may be { "preset": "A second reviewer" }; a line that "${NAME.command} run --plays" gives for a thing to try is
taken as it is), "whatIfs" ([{ "name", "changes" }]: the whole list anew), "changes", "expects", "clock", "name",
"index", and on a step "title", "notes", "shows", "looks", "lights" and "shot" (docs/api.md, setScenario).

One step at a time, without sending the story again: --add-step adds ONE step, --set-step changes or moves
ONE, --remove-step takes steps away, and every other step stays as it is (its id, notes, camera and shown
shapes); --remove-what-if takes ONE what-if away. They are the fields "addStep", "setStep", "removeSteps" and
"removeWhatIf" of setScenario, which the JSON of --from takes as well, and they go without --from. A <step>
is its number (1 the first, as the steps are numbered when the scenario is shown) or its id (st4); the answer
says what was done and gives the ids of all steps in order. The list a person sees in the app numbers ROWS: a
step that is shown indented is told on the row of the step before it, so for "row 5" count the lines that
are not indented.

With --remove: removes the scenario. "${NAME.command} undo" brings it back.

Arguments
${DIAGRAM_ARGUMENT}
  <name>                 the scenario's name ("Ticket to pull request") or id (s1)

Options
  --from <file|->        set the scenario from this JSON file, or - for standard input
  --add-step <words>     add ONE step with this caption (with --at or --hop, and --after)
  --at <shape>           with --add-step: the shape the caption points at
  --hop <A -> B>         with --add-step: the connector the step travels
  --after <step>         with --add-step or --set-step: the step it follows; 0 puts it first
  --set-step <step>      change ONE step (with --say, --after): the rest of it and every other step stay
  --say <words>          with --set-step: its new caption
  --remove-step <steps>  take steps away: one (st4), or several with commas between (st4,st5)
  --remove-what-if <name>  take ONE what-if away, by its name or id
  --remove               remove the scenario
  --dry-run              with a change: say what would happen, change nothing
  --strict               with a change: refuse it where it would leave a warning, such as a step that
                         cannot happen, and change nothing
${GLOBAL_HELP}
                         (with --json: the scenario, or { results, warnings } for a change)

Examples
  ${NAME.command} scenario ticket-line "Ticket to pull request"
  ${NAME.command} scenario ticket-line "Ticket to pull request" --from story.json
  ${NAME.command} scenario ticket-line "Ticket to pull request" --add-step "The reviewer reads the diff." --at Reviewer --after 5
  ${NAME.command} scenario ticket-line "Ticket to pull request" --set-step st7 --say "The reviewer asks for a test."
  ${NAME.command} scenario ticket-line "Ticket to pull request" --set-step 6 --after 2
  ${NAME.command} scenario ticket-line "Ticket to pull request" --remove-step st7
  ${NAME.command} scenario ticket-line "A busy day" --remove-what-if "A second reviewer"
  ${NAME.command} scenario ticket-line "Old idea" --remove`,
  options: {
    from: { type: 'string' },
    'add-step': { type: 'string' },
    at: { type: 'string' },
    hop: { type: 'string' },
    after: { type: 'string' },
    'set-step': { type: 'string' },
    say: { type: 'string' },
    'remove-step': { type: 'string' },
    'remove-what-if': { type: 'string' },
    remove: { type: 'boolean' },
    'dry-run': { type: 'boolean' },
    strict: { type: 'boolean' },
  },
  positionals: [2, 2],
  run: async (ctx, args) => {
    const [diagram, name] = args.positionals
    const source = text(args, 'from')
    const remove = flag(args, 'remove') === true
    const dryRun = flag(args, 'dry-run') === true
    const strict = flag(args, 'strict') === true
    const oneAtATime = oneAtATimeFields(args)
    if (source !== undefined && remove) throw new UsageError('Give either --from (to set the scenario) or --remove, not both.', 'scenario')
    if (oneAtATime && (source !== undefined || remove)) {
      throw new UsageError('--add-step, --set-step, --remove-step and --remove-what-if change one thing of a scenario: give them without --from and without --remove. (The JSON of --from takes "addStep", "setStep", "removeSteps" and "removeWhatIf" itself.)', 'scenario')
    }
    const handle = await openDiagram(diagram, ctx.globals, ctx.io)

    if (source === undefined && !remove && !oneAtATime) {
      if (dryRun || strict) throw new UsageError('--dry-run and --strict go with a change (--from, --add-step, --set-step, --remove-step, --remove-what-if or --remove): showing a scenario changes nothing anyway.', 'scenario')
      const listed = await handle.scenarios()
      const wanted = name.replace(/\s+/g, ' ').trim().toLowerCase()
      const found = listed.scenarios.find((scenario) => scenario.id === name) ?? listed.scenarios.find((scenario) => scenario.name.replace(/\s+/g, ' ').trim().toLowerCase() === wanted)
      if (!found) {
        // Refused (4), as "superglass run" and "superglass view … scenario" answer the same mistake: 3 is for a diagram or a file that is not there.
        throw new CliError(`There is no scenario called ${show(name)} in ${handle.describe()}. Scenarios: ${showSome(listed.scenarios, (scenario) => `${show(scenario.name)} (${scenario.id})`)}.`, EXIT.refused)
      }
      return { json: { ...identity(handle), scenario: found }, text: found.text.trimEnd() }
    }

    let op: Record<string, unknown>
    if (remove) op = { op: 'removeScenario', scenario: name }
    else if (oneAtATime) op = { ...oneAtATime, op: 'setScenario', scenario: name }
    else {
      const read = await readSource(ctx.io, source as string)
      let fields: unknown
      try {
        fields = JSON.parse(read.text)
      } catch (error) {
        throw new UsageError(`${read.label} is not valid JSON (${parserSaid(error)}). Expected the fields of a scenario: { "steps": [ … ] }.`, 'scenario')
      }
      // A bare list is the steps.
      if (Array.isArray(fields)) fields = { steps: fields }
      if (typeof fields !== 'object' || fields === null) throw new UsageError(`${read.label} must hold the fields of a scenario, { "steps": [ … ], … }, or a list of steps.`, 'scenario')
      const { op: _op, id: _id, scenario: _scenario, ...rest } = fields as Record<string, unknown>
      op = { ...rest, op: 'setScenario', scenario: name }
    }
    const applied = await handle.apply([op], { dryRun, strict })
    // What a change of one step or one what-if tells (the operation's own sentences) is a paragraph of its own, before the scenario as it now is.
    const { say: told = '', ...result } = applied.results[0] ?? {}
    const line = applied.results[0] ? sentence(resultLine(result as OpResult)) : 'Nothing changed'
    const id = applied.results[0]?.id
    let shown = ''
    if (!remove && !dryRun && id !== undefined) {
      const listed = await handle.scenarios()
      shown = listed.scenarios.find((scenario) => scenario.id === id)?.text.trimEnd() ?? ''
    }
    return {
      json: { ...identity(handle), revision: applied.revision, results: applied.results, warnings: applied.warnings, ...applied.kept, ...(dryRun ? { dryRun: true } : {}) },
      text: `${dryRun ? 'Dry run: nothing was changed. ' : ''}${line} in ${handle.describe()}.${told ? `\n\n${told}` : ''}${shown ? `\n\n${shown}` : ''}${!remove && !dryRun ? `\n\n${runItWith(diagram, name, placeOf(handle, ctx.globals))}` : ''}`,
      warnings: applied.warnings.filter((warning) => shown === '' || !warning.startsWith('Scenario "')),
      kept: applied.kept,
    }
  },
}

/**
 * The text of a run with its first line in the words of the command line: where nothing in the drawing says how
 * work runs, that line says how a load is asked for, and whoever typed the command asks with --part load.
 */
function headInFlags(text: string): string {
  const [head, ...rest] = text.split('\n')
  return [head.replaceAll('"part": "load"', '--part load'), ...rest].join('\n')
}

/**
 * A refusal of a run, in the words of the command line. The one reader of run requests names the fields of the
 * API ("whatIf", "compare": "asDrawn"), which is how a request over HTTP and a tool call are written; whoever
 * typed flags is told the flags (--what-if, --compare as-drawn).
 */
export function inFlags(message: string): string {
  // "scenario" stays: it is the command line's own word for its second argument.
  return message
    .replaceAll('("asDrawn": true)', '(--as-drawn)')
    .replaceAll('"compare": "asDrawn"', '--compare as-drawn')
    .replaceAll('"compare": "noWhatIf"', '--compare no-what-if')
    .replaceAll('"keep": "<a name>"', '--keep <a name>')
    .replace(/"whatIf": ("(?:[^"\\]|\\.)*")/g, '--what-if $1')
    // The field at the head of a sentence, and the fields a sentence says to send.
    .replace(/^"asDrawn" leaves/, '--as-drawn leaves')
    // "plays" tries things on the scenario …, and "asDrawn" leaves those out: the two flags of that sentence.
    .replace(/^"(plays|prove)" tries things on the scenario, with its own changes in force, and "asDrawn" leaves those out: send one of the two\.$/, '--$1 tries things on the scenario, with its own changes in force, and --as-drawn leaves those out: give one of the two.')
    .replace(/^"(seed|part|compare|keep|trace|plays|at|prove|lucks|phase)" /, '--$1 ')
    .replace(/^"whatIf" /, '--what-if ')
    .replace(/\b([Ss])end "asDrawn"/g, (_all, s: string) => `${s === 'S' ? 'G' : 'g'}ive --as-drawn`)
    .replace(/\b([Ss])end "whatIf"/g, (_all, s: string) => `${s === 'S' ? 'G' : 'g'}ive --what-if`)
    .replace(/\b([Ss])end (--[a-z-]+)/g, (_all, s: string, option: string) => `${s === 'S' ? 'G' : 'g'}ive ${option}`)
    // What is left of the two words is a value of --compare.
    .replaceAll('"asDrawn"', 'as-drawn')
    .replaceAll('"noWhatIf"', 'no-what-if')
}

/**
 * A refusal of a recorded run, with the flags that were typed: the field a flag wrote is said as that flag
 * ("seed" as --seed, "asDrawn" as --as-drawn), "import" and "trace" as theirs. "scenario" stays, as in `inFlags`.
 * Every other sentence (the trace reader's, of a file that is no trace) is said as it is.
 */
export function importInFlags(message: string): string {
  const flagOf = (field: string): string => `--${field.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`
  return message
    .replace(/^(A recorded run is read as it happened: )"([A-Za-z]+)" reads/, (all, head: string, field: string) => (field === 'scenario' ? all : `${head}${flagOf(field)} reads`))
    .replace(/With "import" send "trace" or nothing\.$/, 'With --import give --trace or nothing.')
    .replace(/^"trace": "costliest" has/, '--trace costliest has')
}

/**
 * The request that the flags of run ask for, read before a diagram is opened. Of two flags that are both wrong,
 * the one that is read first here is the one refused.
 */
export function runWritten(args: Parsed, scenario: string | undefined): Record<string, unknown> {
  // The request as the API takes it; the one reader of run requests checks it, wherever the run is worked out.
  const written: Record<string, unknown> = {}
  if (scenario !== undefined) written.scenario = scenario
  const part = oneOf(text(args, 'part'), '--part', ['lead', 'load'] as const)
  if (part !== undefined) written.part = part
  const whatIf = text(args, 'what-if')
  if (whatIf !== undefined) {
    if (whatIf.trim() === '') throw new UsageError('--what-if needs the name of one of the scenario\'s what-ifs, or none.', 'run')
    written.whatIf = isNone(whatIf) ? 'none' : whatIf
  }
  const seed = number(text(args, 'seed'), '--seed', { integer: true })
  if (seed !== undefined) written.seed = seed
  const phase = text(args, 'phase')
  if (phase !== undefined) written.phase = phase
  // How many lucks to count over: a whole number, as the API takes it. One that is out of range is refused by
  // the one reader of run requests, in its sentence; what is no whole number at all, here, in the same words.
  const lucks = text(args, 'lucks')
  if (lucks !== undefined) {
    const count = lucks.trim() === '' ? Number.NaN : Number(lucks)
    if (!Number.isInteger(count)) throw new UsageError(`--lucks must be a whole number from 2 to 200, not ${show(lucks)}.`, 'run')
    written.lucks = count
  }
  if (flag(args, 'as-drawn')) written.asDrawn = true
  const compare = text(args, 'compare')
  if (compare !== undefined) written.compare = /^as[\s-]?drawn$/i.test(compare.trim()) ? 'asDrawn' : /^no[\s-]?what[\s-]?if$/i.test(compare.trim()) ? 'noWhatIf' : compare
  const keep = text(args, 'keep')
  if (keep !== undefined) {
    if (keep.trim() === '') throw new UsageError('--keep needs a name to keep the run under.', 'run')
    written.keep = keep
  }
  const trace = text(args, 'trace')
  if (trace !== undefined) {
    const work = workNamed(trace)
    if (work === undefined) throw new UsageError(`--trace must be one of ${WORK_WORDS.join(', ')}, or the number of a piece of work; got ${show(trace)}.`, 'run')
    written.trace = work
  }
  // The three of the bottleneck: as the API takes them; a moment is seconds, or the word.
  if (flag(args, 'plays')) written.plays = true
  if (flag(args, 'prove')) written.prove = true
  const at = text(args, 'at')
  if (at !== undefined) {
    const moment = at.trim().toLowerCase()
    const seconds = moment === '' || moment === 'worst' ? Number.NaN : Number(moment)
    if (moment !== 'worst' && !(Number.isFinite(seconds) && seconds >= 0)) throw new UsageError(`--at must be a moment of the run in seconds (0 or more), or worst; got ${show(at)}.`, 'run')
    written.at = moment === 'worst' ? 'worst' : seconds
  }
  return written
}

const runCommand: Command = {
  name: 'run',
  group: 'Factory',
  summary: 'run a scenario and print the scorecard',
  usage: `${NAME.command} run <diagram> [<scenario>] [--part lead|load] [--what-if <name>] [--compare <what>] [--trace <which>] [--import <file>] [--plays] [--at <moment>] [--prove] [--seed <n>] [--lucks <n>] [--as-drawn] [--keep <name>] [--phase <name>] [options]`,
  help: `Works a scenario out and says what it came to. The first line is the headline the app's strip shows for
that run ("Done in 2.1 days, $0.72"; "127 of 437 done, 32 h typical, $6.50 each"), after "What if: <name>"
when a what-if was run. For a load the verdict follows, in one sentence, with what changed against the run it
is compared with, the rows of the card, the scenario's checks passed and failed, and where work waited most;
then what is worth a look, each with its fixes by name. For a load the bottleneck follows: the one place
that limits how much the factory gets done, or that there is none, in the sentence of the app's Bottleneck
card, whether that was tried, and the worst moment. It takes a moment and needs no browser and no server; the
same seed always gives the same run. The result is simulated.

Without a scenario: the diagram's first one, else the built-in "A working day". A scenario has a lead (the
first piece of work it sends, as the Build and Story views play it) and a load (everything it sends, as
Simulate plays it): --part chooses; without it, the load when the scenario has one.

Exits with 0, and with 4 when one of the scenario's checks ("expects") failed or was not checked (the run
ended too big, and the text says where it stopped), so a script can stop on it.
Every drawing is run. Where nothing in the drawing says how work runs, no load is worked out unasked:
without --part the scenario's first piece of work is run, --part load works the load out on the usual
numbers of each kind of shape, and the first line says which.

With --import nothing is simulated. The file is a trace of a run that really happened (OpenTelemetry's
traces as JSON, or what AWS X-Ray's BatchGetTraces answers; docs/traces.md says how to come by one), and
what is printed is that run on this diagram: when it was recorded, how long it took and what it used; its
work, a line a piece (with --trace the steps of one piece, in the order they happened); what is worth a
look; how many of its spans are placed on shapes, each name of the trace that has no shape, each pair of
shapes the trace went between with no connector, and what was left out. The last line says which file it
was read from, and that nothing in it is simulated. Two things are read, by this command, on this machine:
the trace file and the diagram (its file, its folder, or the server it lives on). The trace is sent
nowhere, not to the server either. What is printed holds the names the trace uses for its agents, tools
and models, and nothing of what was said in the run (a prompt, an answer, a tool's arguments are never
read). To give a name of the trace a shape, keep it with the shape and ask again: "${NAME.command} apply" with
{ "op": "updateShape", "shape": "Bedrock", "factory": { "facts": { "Trace names": "a name, another" } } }.
A file that is no trace is refused in one sentence (exit 4), and so is every other option of a run beside
--import but --trace.

Arguments
${DIAGRAM_ARGUMENT}
  <scenario>             its name or id ("A working day" is built in)

Options
  --part <part>          lead (the scenario's first piece of work alone) or load (everything it sends)
  --what-if <name>       run it with this what-if of the scenario (its name or id); none for none.
                         The run is set beside the same run without it, as the app's card shows it
                         ("was" beside every number), unless --compare says otherwise
  --compare <what>       set the run beside another: no-what-if (the same without the what-if), as-drawn
                         (without the scenario's own changes too), the name of another what-if, or the
                         name of a kept run
  --trace <which>        also print what happened to one piece of work: ${WORK_WORDS.join(', ')},
                         or its number
  --import <file>        read a recorded run from this trace file (- for standard input) in place of
                         simulating one. Only --trace goes with it. The file is read here and sent
                         nowhere
  --plays                also print the things to try on the bottleneck, in the playbook's order, each
                         with what to watch and the line to copy into a scenario's "addWhatIf"; what does
                         not fit, with the reason; and what was tried so far (every what-if of the
                         scenario is worked out for it). Not with --as-drawn
  --at <moment>          also print what work waits for at a moment, a line a shape that holds work up:
                         seconds from the start of the run (not after its end), or worst (the
                         bottleneck's worst moment)
  --prove                also print the trials that test the bottleneck (its own lever, one more at once
                         there, one more at once at the second line, then up to five other shapes, the
                         busiest first), a line each; each is worked out here and nothing is written
                         into the diagram. They try the scenario with no what-if, each its one change
                         alone: not together with --what-if. Not with --as-drawn
  --seed <n>             different chances than the scenario's own seed gives
  --phase <name>         the run of the drawing as of one of its phases, by the phase's name or id;
                         without it a drawing with phases is run with all phases at once. Not with --keep
  --lucks <n>            also count over this many runs, each with different chances, 2 to 200 (the app's
                         card counts 40): the scenario's own run and the ones after it, whatever --seed says.
                         Before the last line it prints on how many of them the verdict and each expectation
                         hold, with the runs by number, and where this run stands; with --what-if also the
                         same runs with none. One piece of work is not counted: chance plays no part. The run
                         that is printed and the exit code stay those of the one run
  --as-drawn             leave the scenario's changes out: the factory as it is drawn
  --keep <name>          keep this run's summary in the diagram under this name, to compare with later
${GLOBAL_HELP}
                         (with --json: { scenario, part, whatIf, seed, asDrawn, stopped, outgrew, ended,
                         headline, totals, stations, checks, problems, cases, comparison, kept, bottleneck,
                         plays, waiting, trials, notTried, text };
                         with --import: no comparison, kept, bottleneck, plays,
                         waiting or trials, and recorded: { startedAt, from, file, traces, spans, placed,
                         shapes, tokens, names: [{ what, name, spans, shape, how }], noConnector, unknown,
                         cut, lines }; with --lucks: lucks: { of, from, to, same, digest, verdict: [{ group,
                         count, lucks, little, at }], checks: [{ say, met, notMet, unknown, notOn }], spread,
                         luck, worst, typical, best, without }, or { of: 0, why } where chance plays no part)

Examples
  ${NAME.command} run ticket-line
  ${NAME.command} run ticket-line "A working day" --seed 7
  ${NAME.command} run ticket-line "A working day" --lucks 40
  ${NAME.command} run ticket-line "A busy day" --part load --what-if "A second reviewer" --compare no-what-if
  ${NAME.command} run ticket-line "Six reviewers" --compare as-drawn
  ${NAME.command} run ticket-line "A working day" --keep baseline
  ${NAME.command} run ticket-line "Ticket to pull request" --part lead --trace lead
  ${NAME.command} run review-bottleneck "One pull request in a busy week" --plays --at worst
  ${NAME.command} run review-bottleneck "One pull request in a busy week" --prove
  ${NAME.command} run my-factory${TECH.drawing.written} --import last-night.otlp.json
  ${NAME.command} run my-factory${TECH.drawing.written} --import last-night.otlp.json --trace slowest --json`,
  options: {
    part: { type: 'string' },
    'what-if': { type: 'string' },
    seed: { type: 'string' },
    'as-drawn': { type: 'boolean' },
    compare: { type: 'string' },
    keep: { type: 'string' },
    trace: { type: 'string' },
    plays: { type: 'boolean' },
    at: { type: 'string' },
    prove: { type: 'boolean' },
    import: { type: 'string' },
    lucks: { type: 'string' },
    phase: { type: 'string' },
  },
  positionals: [1, 2],
  run: async (ctx, args) => {
    const [diagram, scenario] = args.positionals
    const written = runWritten(args, scenario)
    // A recorded run (docs/traces.md): the trace file is read by this command, on this machine, and the run is
    // read here too (`importRun`), also where the diagram lives on a server: the trace never goes through
    // `handle.run`. It is named by its base name, never by its path.
    const source = text(args, 'import')
    if (source !== undefined) {
      if (source.trim() === '') throw new UsageError('--import needs a trace file, or - for standard input.', 'run')
      try {
        // Every other flag reads a simulated run: refused by the field it wrote, before a file is opened.
        const asked = readImportRequest({ ...written, import: { text: '', name: STANDARD_INPUT } })
        // A folder where the trace file should be is said as one, in the sentence the MCP tool has for it and not
        // in the system's ("EISDIR: illegal operation…"): asked before the file is read, of the path as
        // `readSource` resolves it, and with the exit code of a file that is not there.
        const at = path.resolve(ctx.io.cwd, source === '~' || source.startsWith('~/') ? path.join(ctx.io.home, source.slice(1)) : source)
        if (source !== '-' && (await stat(at).catch(() => null))?.isDirectory()) throw new CliError(IMPORT_WORDS.folder(at), EXIT.notFound)
        const read = await readSource(ctx.io, source)
        const handle = await openDiagram(diagram, ctx.globals, ctx.io)
        const report = importRun((await handle.read()).document, { ...asked, text: read.text, name: traceFileName(source) })
        return { json: { ...identity(handle), ...report }, text: report.text.trimEnd(), exit: EXIT.ok }
      } catch (error) {
        if (error instanceof FactoryRequestError) throw new CliError(importInFlags(error.message), EXIT.refused)
        throw error
      }
    }
    // A run with a what-if is set beside the same run without it unasked, as the stage does (--compare says otherwise).
    let report
    let handle
    try {
      const request = readRunAsked(written)
      handle = await openDiagram(diagram, ctx.globals, ctx.io)
      report = await handle.run(request)
    } catch (error) {
      // A request that was understood and refused, here or by the server: said again with the flags that were typed.
      if (error instanceof FactoryRequestError || (error instanceof ServerError && error.status === 400)) throw new CliError(inFlags(error.message), EXIT.refused)
      throw error
    }
    // A check that was not judged is not passed: a script that stops on the checks stops on a run that ended too big too.
    const failed = report.checks.some((check) => check.passed === false) || report.notChecked !== undefined
    return { json: { ...identity(handle), ...report }, text: headInFlags(report.text.trimEnd()), exit: failed ? EXIT.refused : EXIT.ok }
  },
}

export const factoryCommands: Command[] = [factoryCommand, scenariosCommand, scenarioCommand, runCommand]
