import { NAME, TECH } from '../../src/name.mjs'
import { DIAGRAM_ARGUMENT, GLOBAL_HELP, identity } from '../command'
import type { Command } from '../command'
import { EXIT } from '../errors'
import { openDiagram } from '../where'

/** What a diagram shows when it is read as a threat model: one reading, the same from a server, a folder or a file. */
export const threatsCommand: Command = {
  name: 'threats',
  group: 'Diagrams',
  summary: 'read the diagram as a threat model: its trust boundaries, the flows that cross them, what to look at',
  usage: `${NAME.command} threats <diagram> [options]`,
  help: `Reads the diagram as a threat model and says what the drawing shows.

First what was read: how many trust boundaries, shapes and flows, and the boundaries by their names. A trust
boundary is a zone of the kind "Trust boundary" or "Boundary", or a "Trust boundary line"; a zone of another
kind is not read as one, so look at this line first.

Then each flow that crosses a boundary: a connector with one end inside a zone and the other outside it, or
with its two ends on the two sides of a line. The line names its two ends, the words on it, the
boundaries it leaves, those it enters and the boundary lines it goes across, in that order. 100 flows are
listed at the most, and a count says how many more there are.

A drawing on several layers shows levels of trust where each layer that holds a shape holds a trust boundary
and a flow that crosses a boundary ends on another layer: a third line names the levels, the least trusted first,
and such a flow ends with "It falls into more trust." or "It climbs out." A diagram inside a shape that
shows levels has a line of its own, with its name.

Then what to look at, worth fixing first, then ideas: a flow that crosses a boundary and does not say how it
travels or names a protocol that is not encrypted, a flow that skips a level of trust, a data store reached
from outside its boundary. A flow that crosses a trust boundary skips a level where the two layers it joins
and a layer it passes each hold a trust boundary; a layer without one is no level. 100 rows are listed at
the most.

Where the drawing holds STRIDE marks, the lines before the last say what the marks say: each kind of threat
that is named and at which shapes, and where it has a response: a mark of that kind grouped with an Incident,
anywhere in the diagram or in a diagram inside one of its shapes. Then the kinds that are named and have no
response. One line counts the marks that stand in no group with another shape, and one the marks
whose label names no kind, each with the labels. A label of more than 200 letters names no kind.
These lines are no rows to look at and change no exit code, and no line says which kinds are not named. A
drawing with no STRIDE mark has none of them.

Every name and word of the diagram stands in quotes, on one line: it is the drawing's, not the command's.
The last line says what the list is: it is read from the drawing and says nothing about the system as built.

Exits with 0 when nothing is worth fixing and with 4 when something is, so a script can stop on it. Ideas do
not change the exit code.

A drawing whose flows cross too many trust boundaries, or whose trust boundaries overlap too much, is not
read: one sentence says so, nothing is listed, and the command exits with 4.

Arguments
${DIAGRAM_ARGUMENT}

${GLOBAL_HELP}
                         (with --json: { read: { boundaries, shapes, flows, crossing },
                         crossings: [{ diagramId, flow, sentence }],
                         rows: [{ code, name, level, sentence, diagramId, flows, boundaries }], unlisted },
                         with read.levels where the drawing shows levels of trust and
                         read.levelsInside where a diagram inside a shape does,
                         and kinds, the lines about the STRIDE kinds, where a STRIDE mark stands;
                         a drawing that was not read: { notRead } and no list)

Examples
  ${NAME.command} threats checkout
  ${NAME.command} threats ./checkout${TECH.drawing.written} --json`,
  options: {},
  positionals: [1, 1],
  run: async (ctx, args) => {
    const handle = await openDiagram(args.positionals[0], ctx.globals, ctx.io)
    const { text, ...list } = await handle.threatModel()
    const worthFixing = 'notRead' in list || list.rows.some((row) => row.level === 'warning')
    return { json: { ...identity(handle), ...list }, text: text.trimEnd(), exit: worthFixing ? EXIT.refused : EXIT.ok }
  },
}
