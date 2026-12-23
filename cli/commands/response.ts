import { NAME, TECH } from '../../src/name.mjs'
import { RESPONSE_STEPS_BOUND } from '../../src/response/responseRead'
import { LISTED, RESPONSE_LETTERS_MOST, responseTold } from '../../src/response/responseSaid'
import { DIAGRAM_ARGUMENT, GLOBAL_HELP, identity } from '../command'
import type { Command } from '../command'
import { EXIT } from '../errors'
import { openDiagram } from '../where'

const [MOST] = LISTED

/** A bound as the help says it. */
const number = (bound: number): string => bound.toLocaleString('en-US')

/** What a diagram shows when it is read as an incident response: one reading, the same from a server, a folder or a file. */
export const responseCommand: Command = {
  name: 'response',
  group: 'Diagrams',
  summary: 'read the diagram as an incident response: its Incidents, Response phases, steps, forks and Evidence',
  usage: `${NAME.command} response <diagram> [options]`,
  help: `Reads the diagram as an incident response and says what the drawing shows. It changes nothing.

It reads the shapes of the pack "Incident response" in the main diagram. First what was read, as counts:
Incidents, Response phases, steps, forks and Evidence. A Response action counts as a step.

Then each Incident by its name, and the Response phases from west to east; two at the same place from
north to south, then in the order of the file. Under each Response phase stand the shapes of its own layer
whose middle its outline holds, from north to south, then from west to east: a step, a Response action, a
fork (a "Decision") or Evidence, with who holds it where the shape names an owner. A zone, a note, a STRIDE
mark and an Incident are not said there. A shape that two Response phases hold is said once, under the
smaller one. A fork ends with each connector that leaves it: the word on it and the shape that it leads to.

Then the Response actions that stand in no Response phase, and the Evidence wherever it stands, with its
Response phase where it stands in one. Any other shape outside every Response phase is not read. Diagrams
inside shapes are not read: one line counts those that hold a shape of the pack.

Where the drawing names nothing, one plain line says so: no Incident, no Response phase, no Evidence, no
step or fork that names who holds it. A drawing with no shape of the pack gets one line and no list.

Every name, owner and word of the diagram stands in quotes, on one line, cut: it is the drawing's, not the
command's. Nothing is judged: no line gives advice, and no line says what a response is without. The last
line says what the list is: it is read from the drawing and says nothing about how a real response goes.

At the most ${MOST.incidents} Incidents, ${MOST.phases} Response phases, ${MOST.shapes} shapes of one Response phase, ${MOST.ways} ways out of one fork and
${MOST.evidence} Evidence are listed, and a count says how many more there are. The whole text has ${number(RESPONSE_LETTERS_MOST)} letters at
the most: where the names are long, fewer of them are listed, and every count stands.

Exits with 0 for every drawing that was read. Placing the shapes takes one step for each shape against each
Response phase of its layer: a drawing that takes more than ${number(RESPONSE_STEPS_BOUND)} steps is not read. One sentence says
so, nothing is listed, and the command exits with 4.

Arguments
${DIAGRAM_ARGUMENT}

${GLOBAL_HELP}
                         (with --json: { id, revision, drawn, read: { incidents, responsePhases, steps,
                         forks, evidence }, held, incidents, responsePhases: [{ name, shapes: [{ name,
                         is, owner, ways: [{ word, to }], waysUnlisted }], unlisted }], actionsOutside,
                         evidence: [{ name, responsePhase }], unlisted, inside }, each word of the drawing as its
                         line says it; a drawing that was not read: { notRead } and no list)

Examples
  ${NAME.command} response playbook
  ${NAME.command} response ./playbook${TECH.drawing.written} --json`,
  options: {},
  positionals: [1, 1],
  run: async (ctx, args) => {
    const handle = await openDiagram(args.positionals[0], ctx.globals, ctx.io)
    const read = await handle.read()
    const { text, ...list } = responseTold(read.document)
    return {
      json: { ...identity(handle), revision: read.revision, ...list, warnings: read.warnings, ...read.kept },
      text: text.trimEnd(),
      warnings: read.warnings,
      kept: read.kept,
      exit: 'notRead' in list ? EXIT.refused : EXIT.ok,
    }
  },
}
