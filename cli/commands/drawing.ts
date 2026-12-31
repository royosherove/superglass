import { NAME, TECH } from '../../src/name.mjs'
import { compact, flag, names, number, oneOf, point, readOps, size, text } from '../args'
import type { Parsed } from '../args'
import { DIAGRAM_ARGUMENT, GLOBAL_HELP } from '../command'
import type { Command, Context, Outcome } from '../command'
import { CliError, toCliError, UsageError } from '../errors'
import { readSource } from '../files'
import { listKinds } from '../../src/api'
import { copiesBehindSaid } from '../../src/api/copiesCheck'
import { isPlainId, show } from '../../src/api/fields'
import { LINE_MEANINGS, meaningReads } from '../../src/model/lineMeaning'
import { LOOP_LOGIC_KINDS, LOOP_LOGICS } from '../../src/model/loopLogic'
import type { LoopLogic } from '../../src/model/loopLogic'
import { builtWordsTyped } from '../../src/solid/words'
import { counts, resultLine, sentence, wrapped } from '../format'
import { commandName } from '../host/installed'
import { folderTyped, MOST_NAMED, placeOf, placeTyped } from '../many'
import { nextTyped } from '../nextTyped'
import { LONGEST_PATH } from '../pathSaid'
import { commandOver, toCopy } from '../toCopy'
import { OPS_RULES, opsAsked, opsInBrief, opsReference } from '../vocabulary'
import { openDiagram, parseDiagramRef } from '../where'
import type { ApplyOptions } from '../where'
import { APPLY_SEVERAL_OPTIONS, appliedJson, applySeveral, appliesSeveral } from './applySeveral'
import { folderBeside, withFilesRead } from './fromFile'
import { standingUp, svgShape, withWhatCame } from './svgFile'
import { isNone } from './view'

/**
 * The commands that change a diagram. Each one is a batch of operations (src/api) under a friendlier name:
 * `add-shape`, `connect`, `add-layer` and `layout` build one operation from their options; `apply` takes any.
 */

const INSIDE = `  --in <sub-diagram>     work inside the diagram a shape explodes into: its id (g1) or its name`

/**
 * Applies the operations to the diagram a command line names and reports what happened.
 *
 * `own` says the command built the one operation itself: a refusal then reads as being about the command
 * ("to" "Plannr" is not a shape…), not about `ops[0]` of a batch the person never wrote.
 */
export async function change(ctx: Context, diagram: string, ops: readonly unknown[], { own = true, ...options }: ApplyOptions & { own?: boolean } = {}): Promise<Outcome> {
  const { dryRun } = options
  const handle = await openDiagram(diagram, ctx.globals, ctx.io)
  const applied = await handle.apply(ops, options).catch((error: unknown) => {
    const failure = toCliError(error)
    const about = /^ops\[0\] \([A-Za-z]+\): (.*)$/s.exec(failure.message)
    throw own && about ? new CliError(sentence(about[1]), failure.exit, failure.details) : failure
  })
  const where = handle.describe()
  const picture = `${commandOver('screenshot', diagram, placeOf(handle, ctx.globals))} --view 3d`
  const results = applied.results.map((result) => (result.say === undefined ? result : { ...result, say: builtWordsTyped(result.say, picture) }))
  const lines = results.map((result) => sentence(resultLine(result)))
  if (lines.length === 0) lines.push('Nothing to do: the list of operations is empty.')
  if (dryRun) lines.push(`Dry run: nothing was changed. ${where} would be: ${counts(applied.summary)}`)
  else lines.push(`${where}: ${counts(applied.summary)}${applied.revision === null ? '' : ` (revision ${applied.revision})`}`)
  const copies = applied.copies && { ...applied.copies, say: copiesBehindSaid(applied.copies, { door: 'cli', command: commandName(), place: handle.kind === 'file' ? folderTyped(handle.workspace()) : placeTyped(ctx.globals) }) }
  if (copies) lines.push(copies.say)
  return {
    json: { ...appliedJson(handle, applied, results, dryRun), ...(copies && { copies }) },
    text: lines.join('\n'),
    warnings: applied.warnings,
    kept: applied.kept,
    next: applied.next && nextTyped(applied.next, isPlainId(diagram) ? diagram : toCopy(diagram, '<the diagram>', LONGEST_PATH), placeOf(handle, ctx.globals)),
  }
}

const SIDE_NAMES = ['auto', 'n', 's', 'e', 'w', 'up', 'down'] as const
const SIDE_HELP = `  --from-side <side>     where the connector leaves the first shape: n (top of the page), s, e, w, up, down,
                         or auto (default). Use the sides to route a connector around a row it would
  --to-side <side>       otherwise hide behind: --from-side s --to-side s
  --waypoints <points>   bend points the connector passes through, in order: "x,z x,z" (z runs down the page)
  --from-inside <shape>  where the first shape has a diagram inside: the shape inside it (id or label) that the
                         connector comes out of; without it work leaves when the inside is done
  --to-inside <shape>    where the second shape has a diagram inside: the shape inside it that the connector
                         goes in at; without it a run goes in where the app chooses`

/** `"120,40 300,40"` as a list of points. */
function waypoints(written: string | undefined, command: string): Array<{ x: number; z: number }> | undefined {
  if (written === undefined) return undefined
  return written
    .split(/[\s;]+/)
    .filter(Boolean)
    .map((pair) => {
      const at = point(pair, '--waypoints')
      if (at === undefined || at === 'auto') throw new UsageError(`--waypoints takes points like "120,40 300,40"; got ${show(pair)}.`, command)
      return at
    })
}

/** A number as a person or a script writes one, with no sign: 0.25, .25, 1e-1. `Number()` alone also takes 0x1, 0b1 and 0o1. */
const UNSIGNED_DECIMAL = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i

/** `--label-along 0.25`: where the connector's text stands along its line; `auto` (null) is where the app puts it. */
function labelAlong(written: string | undefined, command: string): number | null | undefined {
  if (written === undefined) return undefined
  if (written.trim().toLowerCase() === 'auto') return null
  const share = UNSIGNED_DECIMAL.test(written.trim()) ? Number(written) : Number.NaN
  // With no sign taken, nothing read stands before the line's start: past its end is all that is left to refuse.
  if (Number.isNaN(share) || share > 1) {
    throw new UsageError(`--label-along takes a number from 0 (the start of the line) to 1 (its end), or "auto" for where the app puts the text; got ${show(written)}.`, command)
  }
  return share
}

/** The kinds of logic a loop may say, as a help line offers them: the word a file keeps, then the words a person reads (the model's one table). */
const LOGIC_KINDS = LOOP_LOGIC_KINDS.map((kind) => `${kind} ("${LOOP_LOGICS[kind].words}")`).join(' or ')

/** The kind that lays more than its word for a person who works in AI factory (src/factory/build/loopRound.ts). */
const GOES_ROUND: LoopLogic = 'while'

/** The help of `--logic`: `which` says the connector that takes it, `off` how the logic is taken off where the command can. */
function logicHelp(which: string, off = ''): string {
  return `  --logic <kind>         ${which}:
                         ${LOGIC_KINDS}${off}
                         (in AI factory "${GOES_ROUND}" also makes a run go round it; the answer says what was laid)`
}

/** `none` as the operation's own null, which takes off what the option lays; any other text goes to the operation as it is. */
function orNone(written: string | undefined): string | null | undefined {
  return written !== undefined && isNone(written) ? null : written
}

/**
 * The help of `--means`: every word of the model's one table with the way it reads between `start` and `end`;
 * `off` says how the word is taken off where the command can.
 */
function meansHelp(start: string, end: string, off = ''): string {
  const words = LINE_MEANINGS.map((word) => `${word} (${meaningReads(word, start, end)})`).join(' or ')
  return `  --means <word>         what the connector says of its two shapes, drawn as a double line:
                         ${words}${off}`
}

/**
 * `--means` on a connector that stands: `none` takes the word off. An empty word is refused here, because the
 * operation answers one with a way that only a file of operations can write.
 */
function meansOrNone(written: string | undefined): string | null | undefined {
  if (written !== undefined && written.trim() === '') {
    throw new UsageError(`--means takes ${LINE_MEANINGS.join(' or ')}, not an empty word. To take off what the connector says, give --means none.`, 'update-connector')
  }
  return orNone(written)
}

function revision(args: Parsed): number | undefined {
  return number(text(args, 'if-revision'), '--if-revision', { min: 0, integer: true })
}

const addLayerCommand: Command = {
  name: 'add-layer',
  group: 'Drawing',
  summary: 'add a layer above or below the others',
  usage: `${NAME.command} add-layer <diagram> <name> [--above <layer> | --below <layer> | --bottom] [options]`,
  help: `Adds a layer. Layers stack in 3D: use one per tier of the system (clients, services, data) or per concern.
Without a place, the new layer goes on top of the stack.

Arguments
${DIAGRAM_ARGUMENT}
  <name>                 the layer's name; names are unique within a diagram

Options
  --above <layer>        put it just above this layer (a layer name or id)
  --below <layer>        put it just below this layer
  --bottom               put it underneath the whole stack
  --color <colour>       the sheet's tint: #rrggbb or a name such as teal
${INSIDE}

${GLOBAL_HELP}

Examples
  ${NAME.command} add-layer checkout Data --bottom
  ${NAME.command} add-layer checkout Cache --above Data`,
  options: {
    above: { type: 'string' },
    below: { type: 'string' },
    bottom: { type: 'boolean' },
    color: { type: 'string' },
    in: { type: 'string' },
  },
  positionals: [2, 2],
  run: (ctx, args) => {
    const above = text(args, 'above')
    const below = text(args, 'below')
    const bottom = flag(args, 'bottom') === true
    if ([above !== undefined, below !== undefined, bottom].filter(Boolean).length > 1) {
      throw new UsageError('Give one place: --above <layer>, --below <layer> or --bottom.', 'add-layer')
    }
    const op = compact({
      op: 'addLayer',
      diagram: text(args, 'in'),
      name: args.positionals[1],
      where: below !== undefined || bottom ? 'below' : above !== undefined ? 'above' : undefined,
      relativeTo: above ?? below,
      color: text(args, 'color'),
    })
    return change(ctx, args.positionals[0], [op])
  },
}

const addShapeCommand: Command = {
  name: 'add-shape',
  group: 'Drawing',
  summary: 'add a shape: a concept, a bare kind, or a logo from an SVG file',
  usage: `${NAME.command} add-shape <diagram> (--concept <id> | --kind <kind> | --svg <file> [--standing]) [--label <text>] [--layer <layer>] [--at <x,z>] [options]`,
  help: `Adds one shape. A concept brings its shape, colour, size and label ("${NAME.command} catalogue" lists them); a kind is a
bare shape; --svg draws a logo or any other SVG file. Without --at the shape takes the next free spot: add what you need, then run "${NAME.command} layout".

Arguments
${DIAGRAM_ARGUMENT}

Options
  --concept <id>         a concept from the catalogue: service, database, claude-code, orchestrator…
  --kind <kind>          a bare shape ("${NAME.command} catalogue --kinds" says what each is for):
${wrapped(listKinds().map((kind) => kind.kind), 25, 100)}
                         With --concept: overrides the concept's shape.
  --svg <file>           a logo, or any drawing saved as SVG, in its own colours: it lies flat, 120 on its
                         longer side unless --size says otherwise. At most 300,000 characters, and the
                         file itself, not a link to it. Not with --concept or --kind
  --standing             with --svg: it stands up in 3D and faces the reader. Only its filled shapes stand
  --label <text>         the text on the shape (default: the concept's or the kind's own, or the name of the
                         SVG file)
  --layer <layer>        the layer to put it on, by name or id (default: the ground layer)
  --at <x,z|auto>        the centre of the shape: x runs right, z runs down the page (default: auto)
  --zone <zone>          put it inside this zone (a zone's label or id): it goes on the zone's layer, and
                         "${NAME.command} layout" keeps a zone and the shapes inside it together
  --size <WxD[xH]>       width x depth, and optionally how tall it stands: 200x100 or 200x100x60
  --fill <colour>        #rrggbb or a name: white, smoke, slate, ink, red, orange, yellow, green, teal,
                         sky, blue, violet, pink
  --id <id>              choose the shape's id instead of the next free one (n1, n2…)
${INSIDE}

${GLOBAL_HELP}

Examples
  ${NAME.command} add-shape checkout --concept service --label Orders --layer Services
  ${NAME.command} add-shape checkout --kind cylinder --label Ledger --at 400,120 --fill violet
  ${NAME.command} add-shape checkout --svg logo.svg --standing
  ${NAME.command} add-shape checkout --kind zone --label "Payments team"
  ${NAME.command} add-shape checkout --concept service --label Billing --zone "Payments team"
  ${NAME.command} add-shape ./factory${TECH.drawing.written} --concept claude-code --label "Coding agent"`,
  options: {
    concept: { type: 'string' },
    kind: { type: 'string' },
    svg: { type: 'string' },
    standing: { type: 'boolean' },
    label: { type: 'string' },
    layer: { type: 'string' },
    at: { type: 'string' },
    zone: { type: 'string' },
    size: { type: 'string' },
    fill: { type: 'string' },
    id: { type: 'string' },
    in: { type: 'string' },
  },
  positionals: [1, 1],
  run: async (ctx, args) => {
    const concept = text(args, 'concept')
    const kind = text(args, 'kind')
    const svg = text(args, 'svg')
    const standing = flag(args, 'standing') === true
    const label = text(args, 'label')
    if (concept === undefined && kind === undefined && svg === undefined && label === undefined) {
      throw new UsageError(`Say what to add: --concept <id> (see "${commandName()} catalogue"), --kind <kind>, --svg <file>, or at least a --label.`, 'add-shape')
    }
    if (standing && svg === undefined) throw new UsageError('--standing is for the drawing of --svg: give --svg <file> with it.', 'add-shape')
    if (svg !== undefined && (concept !== undefined || kind !== undefined)) {
      throw new UsageError(`--svg gives the shape a picture of its own: leave --${concept !== undefined ? 'concept' : 'kind'} out.`, 'add-shape')
    }
    const asked = size(text(args, 'size'))
    const drawn = svg === undefined ? undefined : await svgShape(ctx, svg, { diagram: args.positionals[0], standing, size: asked })
    const fill = text(args, 'fill')
    const op = compact({
      op: 'addShape',
      diagram: text(args, 'in'),
      concept,
      kind,
      size: asked,
      ...drawn,
      label: label ?? drawn?.label,
      layer: text(args, 'layer'),
      position: point(text(args, 'at')),
      in: text(args, 'zone'),
      style: fill === undefined ? undefined : { fill },
      id: text(args, 'id'),
    })
    const added = change(ctx, args.positionals[0], [op])
    if (svg === undefined) return added
    return withWhatCame(svg, await (standing ? standingUp(svg, added) : added))
  },
}

const connectCommand: Command = {
  name: 'connect',
  group: 'Drawing',
  summary: 'connect two shapes',
  usage: `${NAME.command} connect <diagram> <from> <to> [--label <text>] [--dashed] [--routing <how>] [options]`,
  help: `Draws a connector from one shape to another. The two may be on different layers: the connector then runs
between the layers in 3D.

Arguments
${DIAGRAM_ARGUMENT}
  <from> <to>            the two shapes, each by id (n4) or by label ("API gateway")

Options
  --label <text>         text on the connector
  --label-along <0..1>   where that text stands along the line: 0 is its start, 1 its end (default: auto,
                         where the app puts it)
  --dashed, --dotted     the line style (default: solid)
  --routing <how>        orthogonal (default), straight or curved
  --color <colour>       #rrggbb, auto, or a name: ink, white, slate, red, orange, yellow, green, teal,
                         blue, violet, pink
  --both-ways            an arrowhead at both ends
  --no-arrows            no arrowheads
${SIDE_HELP}
${meansHelp('<from>', '<to>')}
${logicHelp('what the connector says and which icon it wears, where <from> and <to> are one shape')}
  --id <id>              choose the connector's id instead of the next free one (e1, e2…)
${INSIDE}

${GLOBAL_HELP}

Examples
  ${NAME.command} connect checkout "Web shop" "API gateway" --label HTTPS
  ${NAME.command} connect checkout Orders "Orders DB" --dashed --routing curved
  ${NAME.command} connect checkout Review Plan --label "not yet" --dashed --from-side n --to-side n
  ${NAME.command} connect checkout Review Review --label "not approved" --logic while`,
  options: {
    label: { type: 'string' },
    'label-along': { type: 'string' },
    dashed: { type: 'boolean' },
    dotted: { type: 'boolean' },
    routing: { type: 'string' },
    color: { type: 'string' },
    'both-ways': { type: 'boolean' },
    arrows: { type: 'boolean' },
    'from-side': { type: 'string' },
    'to-side': { type: 'string' },
    'from-inside': { type: 'string' },
    'to-inside': { type: 'string' },
    waypoints: { type: 'string' },
    means: { type: 'string' },
    logic: { type: 'string' },
    id: { type: 'string' },
    in: { type: 'string' },
  },
  positionals: [3, 3],
  run: (ctx, args) => {
    if (flag(args, 'dashed') && flag(args, 'dotted')) throw new UsageError('Give --dashed or --dotted, not both.', 'connect')
    if (flag(args, 'arrows') === true) throw new UsageError('Arrowheads are the default; --no-arrows removes them.', 'connect')
    const noArrows = flag(args, 'arrows') === false
    if (noArrows && flag(args, 'both-ways')) throw new UsageError('Give --both-ways or --no-arrows, not both.', 'connect')
    // Either flag says both ends, so that neither is left to what stands for an end that nobody said.
    const heads = flag(args, 'both-ways') ? 'arrow' : noArrows ? 'none' : undefined
    const style = compact({
      dash: flag(args, 'dashed') ? 'dashed' : flag(args, 'dotted') ? 'dotted' : undefined,
      color: text(args, 'color'),
      arrowStart: heads,
      arrowEnd: heads,
    })
    const op = compact({
      op: 'connect',
      diagram: text(args, 'in'),
      from: args.positionals[1],
      to: args.positionals[2],
      label: text(args, 'label'),
      labelAlong: labelAlong(text(args, 'label-along'), 'connect'),
      routing: oneOf(text(args, 'routing'), '--routing', ['orthogonal', 'straight', 'curved'] as const),
      fromSide: oneOf(text(args, 'from-side'), '--from-side', SIDE_NAMES),
      toSide: oneOf(text(args, 'to-side'), '--to-side', SIDE_NAMES),
      fromInside: text(args, 'from-inside'),
      toInside: text(args, 'to-inside'),
      waypoints: waypoints(text(args, 'waypoints'), 'connect'),
      style: Object.keys(style).length > 0 ? style : undefined,
      means: text(args, 'means'),
      logic: text(args, 'logic'),
      id: text(args, 'id'),
    })
    return change(ctx, args.positionals[0], [op])
  },
}

const updateConnectorCommand: Command = {
  name: 'update-connector',
  group: 'Drawing',
  summary: 'change a connector: its label, its sides and bends, its line, its direction',
  usage: `${NAME.command} update-connector <diagram> <connector> [--label <text>] [--from-side <side>] [--to-side <side>] [options]\n       ${NAME.command} update-connector <diagram> <from> <to> [options]`,
  help: `Changes a connector that is already there. Name it by its id (e7) or its label, or by the two shapes it joins.
The usual use is to route one around something: a connector that runs back along a row hides behind the row
until it is told to leave and arrive by other sides.

Arguments
${DIAGRAM_ARGUMENT}
  <connector>            the connector's id (e7) or label, or
  <from> <to>            the two shapes it joins, each by id or label

Options
  --label <text>         new text on the connector ("" removes it)
  --label-along <0..1>   where the text stands along the line: 0 is its start, 1 its end; auto gives its
                         place back to the app
${SIDE_HELP}
  --clear-waypoints      remove its bend points
  --dashed, --dotted, --solid   the line style
  --routing <how>        orthogonal, straight or curved
  --color <colour>       #rrggbb, auto, or a name
${meansHelp('the shape at its start', 'the shape at its end', '; none takes it off')}
${logicHelp('what a connector from a shape to itself says and which icon it wears', '; none takes it off')}
  --reverse              swap its two ends
  --remove               remove the connector
${INSIDE}

${GLOBAL_HELP}

Examples
  ${NAME.command} update-connector checkout "not yet" --from-side n --to-side n
  ${NAME.command} update-connector checkout Orders "Orders DB" --label SQL --dashed
  ${NAME.command} update-connector checkout e7 --waypoints "120,-80 480,-80"
  ${NAME.command} update-connector checkout Review Review --logic none`,
  options: {
    label: { type: 'string' },
    'label-along': { type: 'string' },
    'from-side': { type: 'string' },
    'to-side': { type: 'string' },
    'from-inside': { type: 'string' },
    'to-inside': { type: 'string' },
    waypoints: { type: 'string' },
    'clear-waypoints': { type: 'boolean' },
    dashed: { type: 'boolean' },
    dotted: { type: 'boolean' },
    solid: { type: 'boolean' },
    routing: { type: 'string' },
    color: { type: 'string' },
    means: { type: 'string' },
    logic: { type: 'string' },
    reverse: { type: 'boolean' },
    remove: { type: 'boolean' },
    in: { type: 'string' },
  },
  positionals: [2, 3],
  run: (ctx, args) => {
    const connector = args.positionals.length === 3 ? { from: args.positionals[1], to: args.positionals[2] } : args.positionals[1]
    if ([flag(args, 'dashed'), flag(args, 'dotted'), flag(args, 'solid')].filter(Boolean).length > 1) {
      throw new UsageError('Give one of --dashed, --dotted and --solid.', 'update-connector')
    }
    if (flag(args, 'remove')) return change(ctx, args.positionals[0], [compact({ op: 'removeConnector', diagram: text(args, 'in'), connector })])
    const style = compact({
      dash: flag(args, 'dashed') ? 'dashed' : flag(args, 'dotted') ? 'dotted' : flag(args, 'solid') ? 'solid' : undefined,
      color: text(args, 'color'),
    })
    const op = compact({
      op: 'updateConnector',
      diagram: text(args, 'in'),
      connector,
      label: text(args, 'label'),
      labelAlong: labelAlong(text(args, 'label-along'), 'update-connector'),
      fromSide: oneOf(text(args, 'from-side'), '--from-side', SIDE_NAMES),
      toSide: oneOf(text(args, 'to-side'), '--to-side', SIDE_NAMES),
      fromInside: text(args, 'from-inside'),
      toInside: text(args, 'to-inside'),
      waypoints: waypoints(text(args, 'waypoints'), 'update-connector'),
      routing: oneOf(text(args, 'routing'), '--routing', ['orthogonal', 'straight', 'curved'] as const),
      style: Object.keys(style).length > 0 ? style : undefined,
      means: meansOrNone(text(args, 'means')),
      logic: orNone(text(args, 'logic')),
      reverse: flag(args, 'reverse') ? true : undefined,
    })
    // An explicit null is how the operation is told to drop the bend points.
    const full: Record<string, unknown> = flag(args, 'clear-waypoints') ? { ...op, waypoints: null } : op
    if (!Object.keys(full).some((key) => key !== 'op' && key !== 'diagram' && key !== 'connector')) {
      throw new UsageError('Say what to change: --label, --label-along, --from-side, --to-side, --from-inside, --to-inside, --waypoints, --dashed, --routing, --means, --color, --logic, --reverse or --remove.', 'update-connector')
    }
    return change(ctx, args.positionals[0], [full])
  },
}

const renameLayerCommand: Command = {
  name: 'rename-layer',
  group: 'Drawing',
  summary: 'rename a layer',
  usage: `${NAME.command} rename-layer <diagram> <layer> <new name> [options]`,
  help: `Renames a layer. A new diagram starts with one layer called "Layer 1": give it the name of the tier it holds.

Arguments
${DIAGRAM_ARGUMENT}
  <layer>                the layer, by name or id (l1)
  <new name>             its new name; names are unique within a diagram

Options
  --color <colour>       also change the sheet's tint: #rrggbb or a name such as teal
${INSIDE}

${GLOBAL_HELP}

Examples
  ${NAME.command} rename-layer checkout "Layer 1" Services`,
  options: { color: { type: 'string' }, in: { type: 'string' } },
  positionals: [3, 3],
  run: (ctx, args) =>
    change(ctx, args.positionals[0], [compact({ op: 'updateLayer', diagram: text(args, 'in'), layer: args.positionals[1], name: args.positionals[2], color: text(args, 'color') })]),
}

const explodeCommand: Command = {
  name: 'explode',
  group: 'Drawing',
  summary: 'give a shape a diagram of its own to open into',
  usage: `${NAME.command} explode <diagram> <shape> [--from <diagram or file>] [--name <text>] [options]`,
  help: `Gives a shape a diagram of its own (a sub-diagram), for the detail that would crowd the main diagram. Prints
its id (g1): build inside it by adding --in g1 to add-layer, add-shape, connect and layout. In the app, the shape
shows a badge and opens into its diagram. A shape that already has one keeps it, and its id is printed.
The new diagram has one empty layer, "Layer 1": use it, or rename it. A batch that adds layers of its own to
the empty diagram (${NAME.command} apply) takes that one out by itself.
With --from it is a copy of a diagram that you already have, with every diagram inside it. A copy of a diagram
of the workspace remembers its original: "${NAME.command} check" says when it is behind.

Arguments
${DIAGRAM_ARGUMENT}
  <shape>                the shape, by id (n4) or label

Options
  --from <diagram|file>  put a copy of this diagram inside: its id in the workspace, or the path of its file
  --replace              with --from: take the place of a diagram that the shape has
  --name <text>          the sub-diagram's name (default: "Inside <the shape's label>", or the original's name)
${INSIDE}

${GLOBAL_HELP}

Examples
  ${NAME.command} explode checkout Orders --name "Inside the order service"
  ${NAME.command} explode town Bread --from bakery
  ${NAME.command} add-shape checkout --concept queue --label Outbox --in g1`,
  options: { from: { type: 'string' }, replace: { type: 'boolean' }, name: { type: 'string' }, in: { type: 'string' } },
  positionals: [2, 2],
  run: async (ctx, args) => {
    const from = text(args, 'from')
    const replace = flag(args, 'replace') === true
    if (from === undefined && replace) throw new UsageError('--replace goes with --from: it puts the copy in the place of the diagram that the shape has.', 'explode')
    const where = { diagram: text(args, 'in'), shape: args.positionals[1], name: text(args, 'name') }
    if (from === undefined) return change(ctx, args.positionals[0], [compact({ op: 'createSubDiagram', ...where })])
    const named = parseDiagramRef(from, ctx.io.cwd, ctx.io.home).kind === 'file' ? { fromFile: from } : { from }
    const ops = await withFilesRead([compact({ op: 'insertDiagram', ...named, ...where, replace: replace || undefined })], ctx.io.cwd, ctx.io)
    return change(ctx, args.positionals[0], ops).catch((error: unknown) => {
      const { message, exit, details } = toCliError(error)
      throw new CliError(asOptions(message), exit, details)
    })
  },
}

/** A refusal of insertDiagram as it reads beside the options of `explode`. */
const asOptions = (said: string): string => said.replace(/^"from" /, '--from ').replace('"replace": true', '--replace')

const layoutCommand: Command = {
  name: 'layout',
  group: 'Drawing',
  summary: 'tidy the diagram: a flow on the grid, nothing overlapping',
  usage: `${NAME.command} layout <diagram> [--layer <layer> | --shapes <a,b,…>] [--direction right|down] [options]`,
  help: `Arranges the shapes as a flow that follows the connectors, on the grid. Every layer gets a band of its own down
the page, and a shape lines up with what it is connected to on the other layers (a database sits straight below
the service that uses it; several shapes that feed one shape stand side by side above it). A zone and the shapes
inside it are kept together. Locked shapes stay where they are. The same diagram always gives the same result.

Afterwards it says, in words, what is still wrong with the picture (a connector through a shape, two connectors
on one line, a label on a shape): the layout places shapes, it does not route connectors around them.

A diagram in which the check finds nothing to fix is left as it is, so an arrangement made by hand is not
thrown away: --force arranges it anyway, and --shapes needs no --force. Any layout can be taken back with
"${NAME.command} undo".

Arguments
${DIAGRAM_ARGUMENT}

Options
  --layer <layer>        arrange this layer only, by name or id (default: every layer)
  --shapes <a,b,…>       arrange these shapes only, among themselves, and move nothing else: two or more ids
                         or labels, separated by commas (a label that holds a comma: use its id); not with --layer
  --direction <way>      right (default): the flow runs left to right; down: top to bottom
  --rank-gap <n>         space between the steps of the flow (default 120)
  --node-gap <n>         space between neighbours (default 60)
  --force                arrange even a diagram the check finds nothing wrong with
  --dry-run              say what it would do (how many shapes move, what would be left to fix); change nothing
${INSIDE}

${GLOBAL_HELP}

Examples
  ${NAME.command} layout checkout
  ${NAME.command} layout checkout --layer Services --direction down
  ${NAME.command} layout checkout --shapes "Orders,Orders DB,Payments"`,
  options: {
    layer: { type: 'string' },
    shapes: { type: 'string' },
    direction: { type: 'string' },
    'rank-gap': { type: 'string' },
    'node-gap': { type: 'string' },
    force: { type: 'boolean' },
    'dry-run': { type: 'boolean' },
    in: { type: 'string' },
  },
  positionals: [1, 1],
  run: (ctx, args) => {
    const spacing = compact({
      rank: number(text(args, 'rank-gap'), '--rank-gap', { min: 0 }),
      node: number(text(args, 'node-gap'), '--node-gap', { min: 0 }),
    })
    const shapes = names(args, 'shapes')
    // The operation would answer with a list written as an operation: at a terminal the option is what to type.
    if (shapes !== undefined && shapes.length < 2) throw new UsageError('--shapes takes two or more shapes, by id or label, separated by commas, like --shapes "Lint,Unit tests".', 'layout')
    const op = compact({
      op: 'layout',
      diagram: text(args, 'in'),
      layer: text(args, 'layer'),
      shapes,
      direction: oneOf(text(args, 'direction'), '--direction', ['right', 'down'] as const),
      spacing: Object.keys(spacing).length > 0 ? spacing : undefined,
      force: flag(args, 'force') ? true : undefined,
    })
    return change(ctx, args.positionals[0], [op], { dryRun: flag(args, 'dry-run') === true })
  },
}

/** The word after `apply --help` that asks for every operation whole. */
const EVERY_OPERATION = 'all'

/** The two ways the help of apply lists the operations: a line each, or whole. */
const LISTED = {
  brief: {
    help: `One operation whole, with its fields and an example: ${NAME.command} apply --help addShape
Every operation whole: ${NAME.command} apply --help ${EVERY_OPERATION}`,
    list: () => opsInBrief('  '),
  },
  whole: {
    help: `This is every operation whole. In brief: ${NAME.command} apply --help`,
    list: () => ({ rules: OPS_RULES.map((rule) => `  - ${rule}`).join('\n'), operations: opsReference('  ') }),
  },
}

/** The help of apply, in brief or whole. */
function applyHelp(asked: keyof typeof LISTED): string {
  const { rules, operations } = LISTED[asked].list()
  return `Applies a batch of operations: the general tool, for anything the other commands do not cover and for doing
many things at once. The batch is a JSON list, [{ "op": "addShape", … }, …], or { "ops": [ … ] }.
${LISTED[asked].help}

With --to or --all each diagram takes the whole batch or none of it, and one that refuses it does not stop the
others. The answer counts them and has a line for each that needs a look. This brings every copy up to date:
  echo '[{"op":"updateFromOriginal"}]' | ${NAME.command} apply --all -

"fromFile" of insertDiagram is the path of a diagram file, read from the folder of <ops.json>:
  { "op": "insertDiagram", "fromFile": "bakery${TECH.drawing.written}", "shape": "Bread" }

Arguments
${DIAGRAM_ARGUMENT}
  <ops.json|->           a JSON file with the operations, or - to read them from standard input

Options
  --to <a,b>             several diagrams of the workspace by their ids, in place of <diagram>
  --all                  every diagram of the workspace, in place of <diagram>
  --if-revision <n>      only when the diagram is still at this revision (needs a running server); exits
                         with 4 and changes nothing when it has moved on
  --dry-run              try the operations and say what they would do; change nothing
  --strict               refuse the batch where it would leave a warning, such as a story step that
                         cannot happen, and change nothing. What a layout or a fix left is not counted

${GLOBAL_HELP}

Rules
${rules}

Operations${asked === 'whole' ? ' (! marks a required field)' : ''}
${operations}

Examples
  ${NAME.command} apply checkout changes.json
  echo '[{"op":"updateShape","shape":"Orders","style":{"fill":"violet"}},{"op":"layout"}]' | ${NAME.command} apply checkout -

docs/api.md describes every operation in full.`
}

/** What the help of apply says of the word after it: one operation and how it is sent, or every operation whole. */
function operationHelp(name: string): string {
  if (name === EVERY_OPERATION) return `${applyCommand.usage}\n\n${applyHelp('whole')}`
  let asked: string
  try {
    asked = opsAsked(name)
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : String(error), 'apply')
  }
  return `${asked}\n\n"!" marks a required field. Operations are sent as a list: ${commandName()} apply <diagram> <ops.json|->\nThe rules of every list: ${commandName()} apply --help`
}

const applyCommand: Command = {
  name: 'apply',
  group: 'Drawing',
  summary: 'apply any operations, from a JSON file or standard input',
  usage: `${NAME.command} apply <diagram> | --to <a,b> | --all <ops.json|-> [--strict] [--dry-run] [--if-revision <n>] [options]\n       ${NAME.command} apply --help <operation>`,
  help: applyHelp('brief'),
  helpOn: operationHelp,
  options: { ...APPLY_SEVERAL_OPTIONS, 'if-revision': { type: 'string' }, 'dry-run': { type: 'boolean' }, strict: { type: 'boolean' } },
  // More than two are refused with the way that names several diagrams.
  positionals: [2, MOST_NAMED],
  fewerWith: Object.keys(APPLY_SEVERAL_OPTIONS),
  run: async (ctx, args) => {
    const several = appliesSeveral(args)
    const [from, ...more] = several ? args.positionals : args.positionals.slice(1)
    if (several && (more.length > 0 || (flag(args, 'all') === true && text(args, 'to') !== undefined))) throw new UsageError('Give one diagram, --to or --all, and then the operations.', 'apply')
    if (more.length > 0) throw new UsageError(`apply takes one diagram and then the operations. For several: ${commandName()} apply --to town,harbour <ops.json|->`, 'apply')
    if (from === undefined) throw new UsageError('Say where the operations are: a JSON file, or - for standard input.', 'apply')
    const ifRevision = revision(args)
    if (several && ifRevision !== undefined) throw new UsageError('--if-revision goes with one diagram: each has a revision of its own.', 'apply')
    const source = await readSource(ctx.io, from)
    const ops = await withFilesRead(readOps(source.text, source.label), folderBeside(ctx.io, from), ctx.io)
    const options = { dryRun: flag(args, 'dry-run') === true, strict: flag(args, 'strict') === true }
    return several ? applySeveral(ctx, args, ops, options) : change(ctx, args.positionals[0], ops, { ...options, ifRevision, own: false })
  },
}

export const drawingCommands: Command[] = [
  addLayerCommand,
  renameLayerCommand,
  addShapeCommand,
  connectCommand,
  updateConnectorCommand,
  explodeCommand,
  layoutCommand,
  applyCommand,
]
