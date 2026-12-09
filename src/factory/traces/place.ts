import { AWS_ROWS, AWS_TODAY, awsWording } from '../../model/aws'
import { traceWordsRead } from '../../model/traceWords'
import { FACTORY_LIMITS } from '../../model/validate'
import type { FactoryRun, StationId } from '../../model/types'
import type { FactoryGraph, Station } from '../engine'
import { formatCount } from '../words'
import { limitsOf } from './limits'
import { foldName, hashText } from './names'
import type { NamesToKeep, PlaceOptions, PlacedHow, Placing, PlacingRow, SpanWhat, StillPlaced, TraceFile } from './types'

/**
 * Placing: each NAME of a trace gets one shape of the drawing, or none (docs/traces.md). A row of the table is
 * one name, and all its spans go to one shape. Every shape that takes part in a run can hold spans, a shape
 * inside a shape too. Names are compared folded (`foldName`). The first rule wins:
 *
 *  1. the person's word (`choices`, `leftOut`): 'you'
 *  2. kept with the diagram: the name is in the fact "Trace names" of exactly one shape: 'kept'
 *  3. the trace's own word (`superglass.shape`: a shape's id, else the one shape with that text): 'trace', with the
 *     trace's own why where it says one (`superglass.why`). The word `superglass:none` is the trace saying that the span
 *     stands on no shape: no shape, the trace's why, and no later rule guesses
 *  4. by its name: the text on exactly one shape: 'name'. On several: no shape, and the row says why
 *  5. by its service's name, for a step whose spans are all of one service: 'service'
 *  6. by its AWS service, for a step whose spans are all calls of one AWS service: the service's word is the
 *     label or the name of exactly one AWS concept of the catalogue, which has exactly one shape: 'aws'
 *  7. by who serves it, for a model: the AWS concept the provider's word names (`aws.bedrock` is AWS
 *     Bedrock), when exactly one shape is of it: 'provider'
 *  8. by its kind, for a model: the one shape of the catalogue's family of models: 'kind'
 *
 * Rules 5 to 8 are guesses, and the row says so. A tool or an agent is never placed by its kind: a wrong shape
 * lit is worse than a row that asks.
 *
 * One collision of rules 4 and 6 is settled apart (`withTheirCalls`): a step that hangs under a call of an AWS
 * service, and that rule 4 would put on the shape of a span OVER that call (the tool that made the call, named
 * as the function it calls), goes with the call instead: 'aws'. Everywhere else a function's own shape wins.
 */

/** The fact of a shape that keeps the names of a trace that are its own, separated by commas. */
export const TRACE_NAMES_FACT = 'Trace names'

/** Every spelling of the trace's own word for a span that stands on no shape, today's first: what several shapes claim alike goes to none of them. */
const NO_SHAPE_READ = traceWordsRead('noShape')
/** The one spelling of it that a row carries, whatever the file wrote: the earliest, so that a row's key, which a browser remembers, is the same under every word. */
export const NO_SHAPE_WORD = NO_SHAPE_READ[NO_SHAPE_READ.length - 1]

/** A word as an AWS service is looked up by it: folded as a name is, and its spaces taken out ("StepFunctions" is "AWS Step Functions"). */
const squeeze = (word: string): string => foldName(word).replace(/ /g, '')

/**
 * The tables of rules 6 and 7, read from the catalogue on this disk (`src/model/aws.ts`, the one table its AWS
 * part is made from) and holding no row it does not state: every concept that is a service of AWS or a part of
 * one, by its label and by its name. The rows of the AWS part say both (a label written '' is the name); the
 * three concepts of the main list that are AWS's say their name and, as `short`, what stands under their shape.
 * A word that is the label or the name of two concepts names neither. Made at the first question.
 */
let awsWords: Map<string, string | null> | undefined
function awsConceptOf(word: string): string | null {
  if (!awsWords) {
    const words = new Map<string, string | null>()
    const add = (id: string, said: string): void => {
      const key = squeeze(said)
      if (key === '') return
      const before = words.get(key)
      words.set(key, before === undefined || before === id ? id : null)
    }
    // Each as AWS writes it (a trace's own word) and as the app words it (what stands under a new shape).
    for (const [id, name, label] of AWS_ROWS) {
      for (const said of [label === '' ? name : label, name]) {
        add(id, said)
        add(id, awsWording(said))
      }
    }
    for (const [id, name, short] of AWS_TODAY) {
      add(id, short)
      add(id, name)
    }
    awsWords = words
  }
  const key = squeeze(word)
  return key === '' ? null : (awsWords.get(key) ?? null)
}

/**
 * The word of the AWS service a span calls. OpenTelemetry's `rpc.service` and the name of an X-Ray subsegment
 * are the word itself ("DynamoDB"); the `origin` of an X-Ray segment names the service in its middle
 * ("AWS::Lambda::Function" is Lambda).
 */
function awsWordOf(said: string): string {
  const origin = /^AWS::([^:]+)::/i.exec(said)
  return squeeze(origin ? origin[1] : said)
}

/** The AWS concept of the catalogue that a provider's word names: `aws.bedrock` is AWS Bedrock. Null for a provider that is not AWS's, or names none. */
function providerConcept(provider: string): string | null {
  return provider.startsWith('aws.') ? awsConceptOf(provider.slice(4)) : null
}

/** For this folder's tests: the concept an AWS service's word names, and the one a provider's word names, as the catalogue has them. */
export const awsTables = { conceptOf: (word: string): string | null => awsConceptOf(awsWordOf(word)), providerConcept }

/** The catalogue's family of models. */
const MODEL_FAMILY = 'Models'

/**
 * The longest name that is kept with the diagram. It was set where the text for an agent cut a fact; now
 * that text says the names of this one fact whole, in quotes, and the limit stands by itself.
 */
const KEPT_NAME = 60

/**
 * A name that may be kept with the diagram: letters, digits, spaces and a few signs. Braces are among them:
 * OpenTelemetry writes a route as "GET /orders/{id}", and a name that cannot be kept is
 * asked for again with every trace. A name is the value of a fact and never a key: "toString" is plain.
 */
const PLAIN_NAME = /^[\p{L}\p{N} ._\-:/@+(){}]+$/u

const GUESSES: ReadonlySet<PlacedHow> = new Set(['service', 'aws', 'provider', 'kind'])

/** The names a shape keeps in its fact "Trace names". */
function keptNames(station: Station): string[] {
  const fact = station.facts?.[TRACE_NAMES_FACT]
  if (typeof fact !== 'string') return []
  return fact
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name !== '')
}

/** Whether a shape takes part in a run, and so can hold spans. */
const takesPart = (station: Station | undefined): station is Station => station !== undefined && station.role !== 'none'

function push<K>(into: Map<K, StationId[]>, key: K, id: StationId): void {
  const list = into.get(key)
  if (list) list.push(id)
  else into.set(key, [id])
}

/** What a row is built from while the spans are walked. */
interface Building {
  key: string
  what: SpanWhat
  name: string
  fold: string
  spans: number
  /** The services of its spans, folded: null once they are of more than one. */
  service: string | null
  /** The AWS service its spans call, as a word that is looked up: null once they are of more than one, or one of them calls none. */
  aws: string | null
  /** Who serves its spans: null once more than one is said. '' while none is. */
  provider: string | null
  /** The trace's own word for its shape. '' for none. */
  word: string
  /** Why the trace puts it there, in the trace's words: the first of its spans that says. '' for none. */
  why: string
  /** When the first of its spans began. */
  first: number
}

/** How far up a call's parents the collision of rules 4 and 6 is looked for: as deep as calls are shown. */
const OVER = 64

/**
 * The collision of rule 4 and rule 6, settled the narrow way. A step that hangs under a call of an AWS service
 * (X-Ray: a function's own segment under the subsegment of `namespace: 'aws'` that called it) and is named as a
 * shape is, lands on that shape by rule 4. Where that shape is the shape of a span OVER the call in the same
 * trace (the tool that made the call, named as the function it calls), the step is the far end of the tool's own
 * call, not a call back into the tool: it goes with the call, to the shape the call went to, as a guess ('aws').
 *
 * Only where every span of the row is such a span and their calls all went to one shape; a row the person, the
 * diagram or the trace itself placed is never touched, and a function whose own shape is no span's over its call
 * keeps it. `placed` is changed in place; `of` is each span's row.
 */
function withTheirCalls(file: TraceFile, of: Int32Array, rows: readonly Building[], placed: Array<Pick<PlacingRow, 'shape' | 'how' | 'why'>>): void {
  const spans = file.spans
  // 0: not looked at yet. 1: every span so far goes with its call. 2: it does not.
  const state = new Uint8Array(rows.length)
  const goes: Array<StationId | null> = new Array(rows.length).fill(null)
  for (let i = 0; i < spans.length; i++) {
    const row = of[i]
    if (state[row] === 2 || rows[row].what !== 'step' || placed[row].how !== 'name') continue
    const own = placed[row].shape
    const call = spans[i].parent
    // The call it hangs under: of an AWS service, and placed on another shape than rule 4 gave this step.
    const to = call !== -1 && spans[call].aws !== '' ? placed[of[call]].shape : null
    let over = false
    if (to !== null && to !== own) {
      let at = spans[call].parent
      for (let hops = 0; at !== -1 && hops < OVER && !over; hops++) {
        over = placed[of[at]].shape === own
        at = spans[at].parent
      }
    }
    if (!over || (goes[row] !== null && goes[row] !== to)) state[row] = 2
    else {
      state[row] = 1
      goes[row] = to
    }
  }
  for (let row = 0; row < rows.length; row++) if (state[row] === 1) placed[row] = { shape: goes[row], how: 'aws' }
}

export function placeTrace(file: TraceFile, graph: FactoryGraph, opts?: PlaceOptions): Placing {
  const limits = limitsOf(opts?.limits)
  const leftOut = new Set(opts?.leftOut ?? [])

  // The drawing, by what a name is compared with. Every key here is text of the diagram or of the file: Maps.
  const byText = new Map<string, StationId[]>()
  const byKept = new Map<string, StationId[]>()
  const byConcept = new Map<string, StationId[]>()
  const models: StationId[] = []
  for (const [id, station] of graph.stations) {
    if (!takesPart(station)) continue
    const text = foldName(station.label)
    if (text !== '') push(byText, text, id)
    for (const name of new Set(keptNames(station).map(foldName))) if (name !== '') push(byKept, name, id)
    if (station.concept) push(byConcept, station.concept, id)
    if (station.family === MODEL_FAMILY) models.push(id)
  }

  // One row a name. A span that says its own shape is a row of its own. A name that was cut is told from
  // another that is kept alike by the hash of the whole of it: a name is compared whole.
  const rows: Building[] = []
  const rowAt = new Map<string, number>()
  const of = new Int32Array(file.spans.length)
  file.spans.forEach((span, at) => {
    const cut = span.cut ?? ''
    const aws = span.aws === '' ? '' : awsWordOf(span.aws)
    const word = NO_SHAPE_READ.includes(span.shape) ? NO_SHAPE_WORD : span.shape
    const key = cut !== '' ? `${span.what}\n${span.name}\n${word}\n${cut}` : word === '' ? `${span.what}\n${span.name}` : `${span.what}\n${span.name}\n${word}`
    let index = rowAt.get(key)
    if (index === undefined) {
      index = rows.length
      rowAt.set(key, index)
      rows.push({ key, what: span.what, name: span.name, fold: span.fold, spans: 0, service: span.serviceFold, aws: aws === '' ? null : aws, provider: span.provider, word, why: '', first: span.start })
    }
    const row = rows[index]
    row.spans++
    if (row.why === '' && span.why !== undefined) row.why = span.why
    if (span.start < row.first) row.first = span.start
    if (row.service !== null && row.service !== span.serviceFold) row.service = null
    if (row.aws !== null && row.aws !== aws) row.aws = null
    if (row.provider !== null && span.provider !== '' && row.provider !== span.provider) row.provider = row.provider === '' ? span.provider : null
    of[at] = index
  })

  const only = (list: StationId[] | undefined): StationId | null => (list && list.length === 1 ? list[0] : null)

  const place = (row: Building): Pick<PlacingRow, 'shape' | 'how' | 'why'> => {
    // 1. The person's word, by the row's key or by its name; and the names they left out before.
    const said = opts?.choices?.has(row.key) ? opts.choices.get(row.key) : opts?.choices?.has(row.name) ? opts.choices.get(row.name) : undefined
    if (said === null) return { shape: null, how: 'you' }
    if (said !== undefined && takesPart(graph.stations.get(said))) return { shape: said, how: 'you' }
    if (said === undefined && leftOut.has(row.name)) return { shape: null, how: 'you' }
    // 2. Kept with the diagram.
    const kept = row.fold === '' ? null : only(byKept.get(row.fold))
    if (kept !== null) return { shape: kept, how: 'kept' }
    // 3. The trace's own word: a shape's id, else the one shape with that text.
    if (row.word !== '') {
      const told = row.why === '' ? {} : { why: row.why }
      // The trace says it stands on no shape: none, and no later rule guesses.
      if (row.word === NO_SHAPE_WORD) return { shape: null, how: 'none', ...told }
      if (takesPart(graph.stations.get(row.word))) return { shape: row.word, how: 'trace', ...told }
      const worded = only(byText.get(foldName(row.word)))
      if (worded !== null) return { shape: worded, how: 'trace', ...told }
    }
    // 4. By its name: the text on exactly one shape. On several it has no shape, and no later rule guesses.
    const called = row.fold === '' ? undefined : byText.get(row.fold)
    if (called && called.length === 1) return { shape: called[0], how: 'name' }
    if (called && called.length > 1) return { shape: null, how: 'none', why: `${formatCount(called.length)} shapes are called ${row.name}` }
    // 5. By its service's name, for a step whose spans are all of one service.
    if (row.what === 'step' && row.service) {
      const served = only(byText.get(row.service))
      if (served !== null) return { shape: served, how: 'service' }
    }
    // 6. By its AWS service, for a step whose spans are all calls of one: the one shape of the one AWS concept
    //    that the service's word names.
    if (row.what === 'step' && row.aws) {
      const concept = awsConceptOf(row.aws)
      const ofService = concept === null ? null : only(byConcept.get(concept))
      if (ofService !== null) return { shape: ofService, how: 'aws' }
    }
    if (row.what === 'model') {
      // 7. By who serves it.
      const concept = row.provider ? providerConcept(row.provider) : null
      const provided = concept === null ? null : only(byConcept.get(concept))
      if (provided !== null) return { shape: provided, how: 'provider' }
      // 8. By its kind: the one shape of the family of models.
      if (models.length === 1) return { shape: models[0], how: 'kind' }
    }
    return { shape: null, how: 'none' }
  }

  // Every name by the first rule that places it; then the one collision of rules 4 and 6.
  const found = rows.map(place)
  withTheirCalls(file, of, rows, found)

  // The table in an order that is the same however the file lists its spans: by when a name was first met in
  // the run, then by its key; the row that stands for the names past the limit last.
  //
  // The first rule wins before the limit is asked: a name that a rule places, and a name the person has said a
  // word of, always has its row. The limit counts the names that ASK (no shape, and no word of the person's):
  // the first of them in the table's order are rows, the rest are one row with no shape.
  const sorted = rows.map((_, index) => index).sort((a, b) => rows[a].first - rows[b].first || (rows[a].key < rows[b].key ? -1 : rows[a].key > rows[b].key ? 1 : 0))
  const placeOf = new Int32Array(rows.length)
  const placed: PlacingRow[] = []
  const rest: PlacingRow = { key: '\nrest', what: 'step', name: '', spans: 0, shape: null, how: 'none', guess: false, more: 0 }
  // Each row's name whole and folded, as it was compared, and the names of the row that stands for the rest:
  // what `namesToKeep` holds names against one another by.
  const folds: string[] = []
  const restFolds: string[] = []
  const inRest: number[] = []
  let asking = 0
  for (const index of sorted) {
    const row = rows[index]
    const { shape, how, why } = found[index]
    if (shape === null && how === 'none' && asking >= limits.names) {
      rest.spans += row.spans
      rest.more = (rest.more ?? 0) + 1
      inRest.push(index)
      restFolds.push(row.fold)
      continue
    }
    if (shape === null && how === 'none') asking++
    const out: PlacingRow = { key: row.key, what: row.what, name: row.name, spans: row.spans, shape, how, guess: GUESSES.has(how) }
    if (why !== undefined) out.why = why
    placeOf[index] = placed.length
    placed.push(out)
    folds.push(row.fold)
  }
  if (inRest.length > 0) {
    for (const index of inRest) placeOf[index] = placed.length
    placed.push(rest)
    folds.push('')
  }
  for (let i = 0; i < of.length; i++) of[i] = placeOf[of[i]]
  const placing: Placing = { rows: placed, of, folds, hash: hashText(placed.map((row) => `${row.key}\n${row.shape ?? ''}`).join('\n\n')) }
  if (restFolds.length > 0) placing.restFolds = restFolds
  return placing
}

/**
 * Where a row that asks stands, for `namesToKeep`: no shape, and no word of the person's. Never a shape's id, and
 * not '' (the person's "no shape").
 */
const ASKS = '\nasks'

/**
 * What a seat writes into the facts so that the next trace asks nothing: for a shape, the names a person placed
 * and the names that were guessed (rules 1 and 5 to 8), joined to its fact "Trace names". `notKept`: a name that
 * is not plain, is longer than 60 characters or holds no letter and no digit ('plain'), a name that no longer fits
 * the fact's 200 characters ('room'), and a name that would move another name of this trace ('alike', below).
 *
 * A kept name leaves the machine with the diagram: it is saved in the file and read by whoever reads the diagram,
 * the chat's agent too. This is why only plain names are kept.
 *
 * **A kept name moves no other name.** A fact is read folded (rule 2), before a shape's own text is (rule 4), so
 * a name is kept only where the next trace then stands as this one does:
 *  - a name that reads as another name of this trace does ("send-reply", "send_reply") while the two stand in
 *    different places is never kept. A place is a shape, the person's "no shape", and no shape with nothing said:
 *    **a row that ASKS is a place too** (kept, the function "send-reply" that was guessed onto AWS Lambda would
 *    put the tool "send_reply", which asked, on AWS Lambda with it). Names are held against one another whole, as
 *    the next trace compares them (`Placing.folds`): a name that was cut is no exception, and neither is a name
 *    in the one row that stands for the names past the limit (`Placing.restFolds`);
 *  - a GUESSED name that reads as the text on another shape is never kept: it is the step that went with its
 *    call (`withTheirCalls`), and kept on the call's shape it would take the tool's own row there with it. (No
 *    other guess reads as a shape's text: rule 4 comes before every rule that guesses.) A name a PERSON placed is
 *    kept though another shape is called so: the fact wins over a shape's text, and that is their word;
 *  - a name with no letter and no digit ("--") is compared as nothing and is found by no fact: never kept.
 * A guess that is left out so is no name that "cannot be kept": the next trace needs no kept name for it, the
 * rule that guessed decides again and it stands where it stood. A person's word that is left out so is in
 * `notKept`: the next trace asks for it again.
 *
 * **A person's word for a name that ANOTHER shape keeps takes the name out there.** Rule 2 finds a name that
 * exactly one shape keeps: joined to a second fact it would be found by neither, and every later trace would ask
 * again. So the answer holds the other shape's fact too, with the name taken out (`removed`; its `value` is ''
 * where no name is left: a seat then takes the fact away and writes no empty one), and a seat writes every fact
 * that is answered. A guess never takes a name out: where another shape keeps the name it guessed, the guess is
 * not kept.
 *
 * **A word that cannot be kept takes the name out there too**, so that the next trace asks, as the person is told
 * (`sayNotKept`): left in the other shape's fact, the name would stand on the old shape again with nothing asked.
 * Not plain, or no room: no other name of this trace reads as it and stands elsewhere, so nothing moves. Alike:
 * only where exactly one other shape keeps it (where two do, rule 2 reads neither and the trace asks anyway; one
 * of two taken out would make the other the one that is found, and move every name that reads so), and only
 * where no name of this trace that reads as it stands on that shape. **Where one does** (the tool "LOOKUP" put on
 * another shape beside the step "lookup" that stays where the diagram keeps it), taking the name out would move
 * that one: nothing is taken out, and the name is answered with `stays`, the shape that goes on keeping it. The
 * next trace does not ask for such a name: it puts it back there, and `sayNotKept(count, stays)` says so.
 *
 * **A person's "no shape" is answered by the same rule, where it is handed in** (`said.choices`: the words of the
 * table, as `placeTrace` was handed them; a row with no shape and `how: 'you'` whose word there is null, by its
 * key, else by its name). No fact keeps such a word, so it is a word that cannot be kept: left in the fact of a
 * shape that keeps it, the name would stand on that shape again for whoever opens the diagram next. Where no other
 * name of this trace reads as it and stands elsewhere, it leaves every fact that holds it. Where one does: only
 * where exactly one shape keeps it and no name of this trace that reads as it stands on that shape; **where one
 * stands there** nothing is taken out, and the name is answered in `notKept` with `stays` and `noShape` (the
 * only entry there that is of a "no shape": every other such word is answered by the facts alone, or by nothing).
 * These names leave the facts before any name is joined to one, so that the room they leave is there for a name
 * put on that shape in the same table, whatever the order of the rows.
 *
 * **Only a word that is handed in.** A row says "by you", with no shape, of a name that was left out before too
 * (`PlaceOptions.leftOut`: what one browser remembers), and that is no word said now: it takes nothing out of
 * the diagram. With no `said` no "no shape" is answered at all.
 */
export function namesToKeep(placing: Placing, graph: FactoryGraph, said?: Pick<PlaceOptions, 'choices'>): NamesToKeep {
  // A row's name as the next trace compares it: whole and folded.
  const foldOf = (row: PlacingRow, at: number): string => placing.folds?.[at] ?? foldName(row.name)
  // The drawing as rules 2 and 4 read it: the names each shape keeps, and the text on each shape.
  const texts = new Map<string, StationId[]>()
  const keptAt = new Map<string, StationId[]>()
  for (const [id, station] of graph.stations) {
    if (!takesPart(station)) continue
    const text = foldName(station.label)
    if (text !== '') push(texts, text, id)
    for (const name of new Set(keptNames(station).map(foldName))) if (name !== '') push(keptAt, name, id)
  }
  // Where the rows of each folded name stand: a shape, the person's "no shape" (''), or no shape with nothing said.
  const stands = new Map<string, Set<string>>()
  placing.rows.forEach((row, at) => {
    if (row.more !== undefined) return
    const fold = foldOf(row, at)
    const place = row.shape ?? (row.how === 'you' ? '' : ASKS)
    const places = stands.get(fold)
    if (places) places.add(place)
    else stands.set(fold, new Set([place]))
  })
  // The names past the limit of the table ask too, each of them, in the one row that stands for them.
  for (const fold of placing.restFolds ?? []) {
    const places = stands.get(fold)
    if (places) places.add(ASKS)
    else stands.set(fold, new Set([ASKS]))
  }

  // The fact of each shape that is touched, as it will be written: its names in their order.
  const facts = new Map<StationId, { names: string[]; folded: Set<string>; added: string[]; removed: string[] }>()
  const factOf = (shape: StationId, station: Station) => {
    let fact = facts.get(shape)
    if (!fact) {
      const names = keptNames(station)
      fact = { names, folded: new Set(names.map(foldName)), added: [], removed: [] }
      facts.set(shape, fact)
    }
    return fact
  }
  // A name taken out of the facts of the shapes that keep it, in every spelling that reads as it.
  const takeOut = (fold: string, from: readonly StationId[]): void => {
    for (const id of from) {
      const other = factOf(id, graph.stations.get(id) as Station)
      for (const name of other.names) if (foldName(name) === fold) other.removed.push(name)
      other.names = other.names.filter((name) => foldName(name) !== fold)
      other.folded.delete(fold)
    }
  }
  // The person's "no shape" for a name that shapes keep, first: the name leaves their facts where that moves no
  // name of this trace. Where a name that reads as it stands on the ONE shape that keeps it, it stays there.
  // Only a word that was handed in, looked up as placing looks it up: by the row's key, else by its name.
  const choices = said?.choices
  const staying = new Map<number, StationId>()
  placing.rows.forEach((row, at) => {
    if (!choices || row.shape !== null || row.how !== 'you' || row.more !== undefined) return
    if ((choices.has(row.key) ? choices.get(row.key) : choices.get(row.name)) !== null) return
    const fold = foldOf(row, at)
    // A name that is compared as nothing is found by no fact.
    const keeping = fold === '' ? undefined : keptAt.get(fold)
    if (!keeping) return
    const alike = (stands.get(fold)?.size ?? 0) > 1
    if (!alike) takeOut(fold, keeping)
    else if (keeping.length === 1) {
      if (stands.get(fold)?.has(keeping[0])) staying.set(at, keeping[0])
      else takeOut(fold, keeping)
    }
  })
  const notKept: NamesToKeep['notKept'] = []
  placing.rows.forEach((row, at) => {
    const stays = staying.get(at)
    if (stays !== undefined) notKept.push({ name: row.name, why: 'alike', stays, noShape: true })
    if (row.shape === null || row.more !== undefined || (row.how !== 'you' && !row.guess)) return
    const station = graph.stations.get(row.shape)
    if (!station) return
    const fold = foldOf(row, at)
    // A name that is compared as nothing is found by no fact.
    if (fold === '') {
      if (!row.guess) notKept.push({ name: row.name, why: 'plain' })
      return
    }
    const fact = factOf(row.shape, station)
    const here = fact.folded.has(fold)
    // The other shapes that keep it: rule 2 finds a name that exactly ONE shape keeps.
    const elsewhere = (keptAt.get(fold) ?? []).filter((id) => id !== row.shape)
    // A kept name moves no other name. A guess that would is left to the rule that made it; a person's word is said.
    const alike = (stands.get(fold)?.size ?? 0) > 1
    // This shape alone keeps it already: the next trace finds it here.
    if (here && elsewhere.length === 0) return
    if (row.guess) {
      if (alike || elsewhere.length > 0 || (texts.get(fold) ?? []).some((id) => id !== row.shape)) return
    } else if (alike) {
      const one: NamesToKeep['notKept'][number] = { name: row.name, why: 'alike' }
      // The ONE other shape that keeps it is where the next trace would put it, with nothing asked. Where a name
      // of this trace that reads as it stands there, taking it out would move that name: it stays, and that is
      // said. Else it is taken out, and the next trace asks. (Two shapes that keep it are read by no rule.)
      if (!here && elsewhere.length === 1) {
        if (stands.get(fold)?.has(elsewhere[0])) one.stays = elsewhere[0]
        else takeOut(fold, elsewhere)
      }
      notKept.push(one)
      return
    }
    if (!here) {
      const why = row.name.length > KEPT_NAME || !PLAIN_NAME.test(row.name) ? 'plain' : [...fact.names, row.name].join(', ').length > FACTORY_LIMITS.factValue ? 'room' : null
      if (why !== null) {
        notKept.push({ name: row.name, why })
        // The person's word that cannot be kept still takes the name out of the shapes that keep it: the next
        // trace asks, as they are told. (A guess never comes here with another shape that keeps its name.)
        takeOut(fold, elsewhere)
        return
      }
      fact.names.push(row.name)
      fact.folded.add(fold)
      fact.added.push(row.name)
    }
    // The person's word for a name that other shapes keep: it is taken out there, so that this shape alone keeps it.
    takeOut(fold, elsewhere)
  })
  const out: NamesToKeep = { facts: [], notKept }
  for (const [shape, fact] of facts) {
    if (fact.added.length === 0 && fact.removed.length === 0) continue
    const one: NamesToKeep['facts'][number] = { shape, value: fact.names.join(', '), added: fact.added }
    if (fact.removed.length > 0) one.removed = fact.removed
    out.facts.push(one)
  }
  return out
}

/**
 * Which of the shapes and connectors a record is at the drawing still has, and which are gone, by their names in
 * `run.names`: what is said after a shape was deleted, wrapped or unwrapped under a recorded run. Never `basis`:
 * that is the fingerprint of what a simulated run depends on.
 */
export function stillPlaced(run: Pick<FactoryRun, 'spans' | 'names'>, graph: FactoryGraph): StillPlaced {
  const shapes = new Map<string, number>()
  const connectors = new Map<string, number>()
  for (const span of run.spans) {
    const into = span.kind === 'move' ? connectors : shapes
    into.set(span.at, (into.get(span.at) ?? 0) + 1)
  }
  const found: StillPlaced = { here: [], gone: [], connectors: [] }
  // The name the record has for it. One that had no text is said in words: an id is never a name for a person.
  const nameOf = (id: string, none: string): string => (Object.prototype.hasOwnProperty.call(run.names, id) ? String(run.names[id]).trim() : '') || none
  for (const [id, spans] of shapes) {
    if (takesPart(graph.stations.get(id))) found.here.push(id)
    else found.gone.push({ id, name: nameOf(id, 'a shape with no name'), spans })
  }
  for (const [id, spans] of connectors) if (!graph.links.has(id)) found.connectors.push({ id, name: nameOf(id, 'a connector with no name'), spans })
  return found
}
