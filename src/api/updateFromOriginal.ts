import { subDiagramsOf } from '../model/diagrams'
import { levelsOfCopy } from '../model/copyNote'
import type { ChangedHere } from '../model/copyNote'
import { followOriginal } from '../model/followCopy'
import type { Followed, Stays, StaysWhy, Thing } from '../model/followCopy'
import type { ArchDocument, DiagramContent, ID, NodeItem, SubDiagram } from '../model/types'
import { INSERT_THING_WORK } from './batchKindsTell'
import { changedInWords } from './copySaid'
import { idToCopy, isRecord, show, showLines, showSome } from './fields'
import type { Fail, Fields } from './fields'
import { count, inWords, takeOut, thingsIn } from './insertDiagram'
import { FOLLOWS_WHILE, whyNoFollowing } from './followSaid'
import type { Follows } from './followSaid'
import { holdsCopyOf, originalId } from './originals'
import type { Originals } from './originals'

/**
 * AN AGENT'S OPERATION THAT BRINGS A COPY UP TO DATE: "updateFromOriginal". A diagram that insertDiagram put inside a
 * shape remembers which diagram of the workspace it is a copy of. The merge is the model's (`followOriginal`); here
 * stands which copies the operation means, what it refuses and what it answers.
 */

/** What the operation is handed by the file that carries operations out: this file imports nothing of it. */
export interface UpdateDoor {
  /** The working copy of the document. */
  doc: ArchDocument
  fail: Fail
  warn: (message: string) => void
  /** The originals of the copies, as they were read for this batch; absent for a drawing that is in no workspace. */
  originals?: Originals
  /** The shapes that "shape" or "shapes" name; undefined where neither is given. */
  shapes: () => readonly NodeItem[] | undefined
  /** The diagram inside a shape that "diagram" names; null for the main one and where it is not given. */
  diagram: ID | null
  named: (shape: NodeItem) => string
  newId: (prefix: 'g' | 'x') => ID
  /** Tells the count of the batch's work so many units, and refuses the operation where that is past what one batch may do. */
  tell: (units: number) => void
  /** Takes what came in: the ids of the diagram are in use from here on, and these shapes stand as they were laid into the look. */
  laid: (id: ID, diagram: DiagramContent, shapes: readonly NodeItem[]) => void
  /** Lets go of the ends of connectors that say a shape which is not inside any more, and says of how many. */
  letGo: () => { say?: string }
}

/** The most things that one line names, and the most such lines of one operation. */
const MOST_NAMED = 8
const MOST_LINES = 20

const FROM_IS = '"from" is the id of the original, a diagram of the workspace such as "bakery"'
const PUTS_ANEW = 'insertDiagram with "replace": true puts a copy in its place.'
const COMES_IF_OUT = 'Take the one here out, and the next update brings the other.'
const TAKES_IT = '"overwrite": true takes the original and loses what was changed here.'

type Copy = SubDiagram & { copyOf: string }

const isCopy = (diagram: SubDiagram | undefined): diagram is Copy => diagram?.copyOf !== undefined
const copiesIn = (doc: ArchDocument): Copy[] => Object.values(subDiagramsOf(doc)).filter(isCopy)

/** Why a diagram that is named is no copy that can be brought up to date. */
function noCopy(doc: ArchDocument, diagram: SubDiagram, opens: string): string {
  const outer = diagram.copyLevel === undefined ? undefined : copiesIn(doc).find((copy) => [...levelsOfCopy(doc, copy).values()].includes(diagram))
  if (outer) return `${opens} ${diagram.id}, a diagram further in of the copy ${outer.id}: a copy is brought up to date whole. Send "diagram": "${outer.id}" and no shape.`
  return `${opens} ${show(diagram.name)} (${diagram.id}), and nothing says that it is a copy of a diagram of the workspace. ${PUTS_ANEW}`
}

/** The copies that the operation means, each once, in the order they are named. */
function copiesMeant({ doc, fail, shapes, diagram, named }: UpdateDoor, from: string | undefined): Copy[] {
  const meant = shapes()
  if (meant && from !== undefined) return fail('give the shapes or "from", not both.')
  if (meant) {
    return [
      ...new Set(
        meant.map((shape) => {
          const inside = shape.explodesTo === undefined ? undefined : subDiagramsOf(doc)[shape.explodesTo]
          if (!inside) return fail(`${named(shape)} has no diagram inside. insertDiagram puts a copy of one there.`)
          return isCopy(inside) ? inside : fail(noCopy(doc, inside, `${named(shape)} opens`))
        }),
      ),
    ]
  }
  if (from !== undefined) {
    const id = originalId(from)
    if (id === null) return fail(`${FROM_IS}, and ${show(from)} is none.`)
    const of = copiesIn(doc).filter((copy) => copy.copyOf === id)
    const others = [...new Set(copiesIn(doc).map((copy) => copy.copyOf))]
    return of.length > 0 ? of : fail(`this drawing holds no copy of ${show(id)}.${others.length === 0 ? '' : ` It holds copies of: ${showSome(others, show, MOST_NAMED)}.`}`)
  }
  if (diagram !== null) {
    const one = subDiagramsOf(doc)[diagram]
    return [isCopy(one) ? one : fail(noCopy(doc, one, `"diagram" names`))]
  }
  return copiesIn(doc)
}

/* ------------------------------------------------------------------ what is said */

const inIds = (copies: readonly Copy[]): string => (copies.length > MOST_NAMED ? showSome(copies, ({ id }) => id, MOST_NAMED) : inWords(copies.map(({ id }) => id)))

const sum = (all: readonly ChangedHere[]): ChangedHere => all.reduce((into, one) => ({ shapes: into.shapes + one.shapes, connectors: into.connectors + one.connectors, others: into.others + one.others }), { shapes: 0, connectors: 0, others: 0 })

const WHY: Record<StaysWhy, (of: string) => string> = {
  both: (of) => `changed here and in ${of}, and left as here`,
  goneThere: (of) => `gone from ${of}, and kept because it was changed here`,
  goneHere: (of) => `taken out here and changed in ${of}, and left out`,
  twice: (of) => `added here and in ${of} under one id, and left as here`,
  inside: (of) => `kept because what is inside was changed here, though ${of} has that inside no more`,
  unknown: (of) => `not as in ${of}, and left as here, because the file does not say what was copied`,
  noShape: () => 'left out because a shape that it joins is not here',
}

const thing = (copy: Copy, { diagram, sort, id, name }: Thing): string =>
  `${sort === 'layer' ? 'layer ' : ''}${sort === 'diagram' ? 'the name of the diagram' : idToCopy(id)}${name === '' ? '' : ` ${show(name)}`}${diagram === copy.id ? '' : ` in ${diagram}`}`

/** One line for each reason that something of a copy stays as it is here. */
function staysSaid(copy: Copy, stays: readonly Stays[]): string[] {
  return (Object.keys(WHY) as StaysWhy[]).flatMap((why) => {
    const those = stays.filter((one) => one.why === why)
    return those.length === 0 ? [] : [`${copy.id}: ${WHY[why](idToCopy(copy.copyOf))}: ${showSome(those, (one) => thing(copy, one), MOST_NAMED)}. ${why === 'twice' ? COMES_IF_OUT : TAKES_IT}`]
  })
}

/** The new shapes that lie on one that stood in the copy, in one line. */
function liesOnSaid(copy: Copy, onAnother: Followed['onAnother']): string[] {
  if (onAnother.length === 0) return []
  const pair = ({ diagram, shape, on }: Followed['onAnother'][number]): string => `${idToCopy(shape.id)} ${show(shape.label)} on ${idToCopy(on.id)} ${show(on.label)}${diagram === copy.id ? '' : ` in ${diagram}`}`
  return [`${copy.id}: new and lying on a shape that stands here: ${showSome(onAnother, pair, MOST_NAMED)}. Move ${onAnother.length === 1 ? 'it' : 'them'}, or lay the diagram out with "layout".`]
}

/** The diagrams that were made or changed here and that go, because no shape opens them after the original was taken. */
function insideGoneSaid(doc: ArchDocument, copy: Copy, gone: readonly ID[]): string[] {
  if (gone.length === 0) return []
  const all = subDiagramsOf(doc)
  const shapes = gone.reduce((into, id) => into + Object.keys(all[id].nodes).length, 0)
  return [`${copy.id}: gone, though made or changed here, because no shape opens ${gone.length === 1 ? 'it' : 'them'} any more: ${showSome(gone, (id) => `${show(all[id].name)} (${id})`, MOST_NAMED)}, with ${count(shapes, 'shape')}. Undo brings ${gone.length === 1 ? 'it' : 'them'} back.`]
}

/** The connectors and loops of this drawing's own that went because the original has a shape that they joined no more. */
function wentAlongSaid(copy: Copy, went: readonly Thing[]): string[] {
  if (went.length === 0) return []
  const loops = went.filter(({ sort }) => sort === 'loop').length
  const which = [...(went.length > loops ? [count(went.length - loops, 'connector')] : []), ...(loops > 0 ? [count(loops, 'loop')] : [])].join(' and ')
  const one = went.length === 1
  return [`${copy.id}: ${which} of this drawing went with a shape that ${one ? 'it' : 'they'} joined: ${showSome(went, (each) => thing(copy, each), MOST_NAMED)}. Undo brings ${one ? 'it' : 'them'} back.`]
}

/** As many lines as one operation says of a kind, then how many more there are. */
const someOf = (lines: readonly string[]): string[] =>
  lines.length <= MOST_LINES ? [...lines] : [...lines.slice(0, MOST_LINES), `${count(lines.length - MOST_LINES, 'more line')} of this kind. Name one copy, with "diagram", to read those of it.`]

/** A copy that was held against its original, and what came of it. */
interface Done {
  copy: Copy
  did: Followed
}

const moved = ({ did }: Done): boolean => [did.came, did.went, did.taken].some((one) => changedInWords(one) !== undefined) || did.looked + did.wentAlong.length > 0

/** What came to the copies of one original. */
function broughtSaid(name: string, done: readonly Done[]): string {
  const all = done.map(({ did }) => did)
  const further = all.flatMap(({ diagrams }) => diagrams)
  const looked = all.reduce((into, { looked: some }) => into + some, 0)
  const parts = [
    [changedInWords(sum(all.map(({ came }) => came))), 'new'],
    [further.length === 0 ? undefined : count(further.length, 'diagram'), `further in new (${showSome(further, (id) => id, MOST_NAMED)})`],
    [changedInWords(sum(all.map(({ went }) => went))), 'gone'],
    [changedInWords(sum(all.map(({ taken }) => taken))), 'changed'],
    [looked === 0 ? undefined : count(looked, 'thing'), 'looking and lying as there'],
  ].flatMap(([what, how]) => (what === undefined ? [] : [`${what} ${how}`]))
  const copies = done.map(({ copy }) => copy)
  const which = `${show(name)} (${idToCopy(copies[0].copyOf)})`
  return `Brought ${copies.length === 1 ? `the copy of ${which} in ${copies[0].id} up to date` : `${copies.length} copies of ${which} up to date, in ${inIds(copies)}`}${parts.length === 0 ? '' : `: ${parts.join(', ')}`}.`
}

/** Turns following off for these copies, and does nothing else to them. */
function turnedOff(copies: readonly Copy[]): { ids: ID[]; say: string; follows: Follows[] } {
  const followed = copies.filter((copy) => copy.copyLive)
  for (const copy of copies) delete copy.copyLive
  const say = followed.length === 0
    ? `${inIds(copies)}: ${copies.length === 1 ? 'this copy does' : 'these copies do'} not follow ${copies.length === 1 ? 'its original' : 'their originals'}, and nothing was changed.`
    : `${inIds(followed)} ${followed.length === 1 ? 'no longer follows its original: it stays as it is' : 'no longer follow their originals: they stay as they are'} until updateFromOriginal brings what is new.`
  return { ids: followed.map(({ id }) => id), say, follows: copies.map(({ id, copyOf }) => ({ diagram: id, from: copyOf, live: false })) }
}

/** Has these copies of one original follow it, and says so, with those that wait because something in them was changed here. */
function turnedOn(of: string, done: readonly Done[]): string {
  const copies = done.map(({ copy }) => copy)
  for (const copy of copies) copy.copyLive = true
  const changed = done.filter(({ did }) => did.stays.length > 0 || changedInWords(did.changedHere) !== undefined).map(({ copy }) => copy)
  const waits = changed.length === 0 ? '' : ` ${inIds(changed)} ${changed.length === 1 ? 'has' : 'have'} changes of this drawing now, so ${changed.length === 1 ? 'it is' : 'they are'} left alone while those stand: updateFromOriginal brings what is new and keeps them.`
  return `${inIds(copies)} ${copies.length === 1 ? 'follows' : 'follow'} ${idToCopy(of)} from now on: ${FOLLOWS_WHILE}${waits}`
}

/** Carries out "updateFromOriginal": the copies hold what their originals have now. */
export function updateFromOriginalBy(f: Fields, door: UpdateDoor): { ids: ID[]; say: string; updated?: Array<{ diagram: ID; from: string }>; lost?: string[]; follows?: Follows[] } {
  const { doc, fail, warn, originals } = door
  const from = f.text('from', { empty: false })
  const overwrite = f.boolean('overwrite')
  const looks = f.text('looks', { empty: false })
  const live = f.boolean('live')
  const copies = copiesMeant(door, from)
  f.finish()
  if (looks !== undefined && looks !== 'original') return fail(`"looks" is "original", which takes the places and the looks of the original too, not ${show(looks)}. Left out, those given here stay.`)
  if (copies.length === 0) return { ids: [], say: 'This drawing holds no copy of another diagram: nothing was changed.' }
  if (live === false) return overwrite || looks !== undefined ? fail('"live": false only ends the following, and brings nothing in: leave "overwrite" and "looks" out, or send them as an operation of their own first.') : turnedOff(copies)
  if (!originals) return fail('updateFromOriginal needs a workspace, where the originals are, and this drawing is in none here.')

  const lines: string[] = []
  const stay: string[] = []
  const followed: string[] = []
  const lostDiagrams: string[] = []
  const lostAlong: string[] = []
  const done: Done[] = []
  const follows: Follows[] = []
  let anyStayed = false
  for (const of of new Set(copies.map((copy) => copy.copyOf))) {
    const those = copies.filter((copy) => copy.copyOf === of)
    const stays = those.length === 1 ? 'The copy stays as it is.' : 'The copies stay as they are.'
    const leave = (why: string): void => {
      anyStayed = true
      lines.push(`${why} ${stays}`)
    }
    const read = originals.read.get(of)
    if (of === originals.itself) leave(`${inIds(those)}: the original ${show(of)} is this diagram itself.`)
    else if (!read) leave(`The original ${show(of)} of ${inIds(those)} is not in this workspace.`)
    else if ('unreadable' in read) leave(`The original ${show(of)} of ${inIds(those)} could not be read: ${showLines(read.unreadable)}`)
    else if (holdsCopyOf(read.doc, originals.itself)) leave(`${show(of)} holds a copy of this diagram, so ${inIds(those)} would grow at every update of either.`)
    else {
      const ofThis: Done[] = []
      for (const copy of those) {
        // An update of the copy around it may have taken this one out.
        if (subDiagramsOf(doc)[copy.id] !== copy) continue
        door.tell(INSERT_THING_WORK * (thingsIn(read.doc) + [...levelsOfCopy(doc, copy).values()].reduce((into, { nodes, edges }) => into + 1 + Object.keys(nodes).length + Object.keys(edges).length, 0)))
        const did = followOriginal(doc, copy, read.doc, { overwrite, ...(looks === 'original' && { looks }), id: door.newId })
        if (!did.ok) {
          if (did.why !== 'noPhase') return fail('say' in did ? did.say : `${copy.id} is not in this document.`)
          anyStayed = true
          lines.push(`${copy.id} shows ${show(read.doc.name)} as of its phase ${show(copy.copyPhase)}, which that has no more. The copy stays as it is: ${PUTS_ANEW}`)
          continue
        }
        lostDiagrams.push(...insideGoneSaid(doc, copy, did.freedChanged))
        lostAlong.push(...wentAlongSaid(copy, did.wentAlong))
        takeOut(doc, did.freed)
        for (const [diagram, shapes] of did.touched) door.laid(diagram.id, diagram, shapes)
        ofThis.push({ copy, did })
        stay.push(...staysSaid(copy, did.stays), ...liesOnSaid(copy, did.onAnother))
      }
      const brought = ofThis.filter(moved)
      if (brought.length > 0) lines.push(broughtSaid(read.doc.name, brought))
      done.push(...ofThis)
      if (!live || ofThis.length === 0) continue
      const whyNot = whyNoFollowing(of, read.doc, originals)
      if (whyNot === undefined) follows.push(...ofThis.map(({ copy }) => ({ diagram: copy.id, from: of, live })))
      followed.push(whyNot === undefined ? turnedOn(of, ofThis) : `${inIds(ofThis.map(({ copy }) => copy))} cannot follow ${idToCopy(of)}: ${whyNot}`)
    }
  }

  const { say: letGo } = door.letGo()
  const all = done.map(({ did }) => did)
  const brought = done.filter(moved)
  const asBefore = done.filter((one) => !moved(one) && one.did.stays.length === 0)
  if (looks === undefined && all.some(({ taken }) => changedInWords(taken) !== undefined)) lines.push('The places and the looks given here stay.')
  const changedHere = changedInWords(sum(all.map((did) => did.changedHere)))
  if (changedHere !== undefined) lines.push(`Changed here and left so: ${changedHere}.`)
  if (asBefore.length > 0) {
    if (brought.length === 0 && !anyStayed && asBefore.length === done.length) lines.unshift(done.length === 1 ? `The copy in ${done[0].copy.id} is as its original${changedHere === undefined ? '' : ' was: nothing new came'}.` : `Every copy is as its original${changedHere === undefined ? '' : ' was: nothing new came'}.`)
    else lines.push(`${inIds(asBefore.map(({ copy }) => copy))}: nothing new in the original.`)
  }
  if (lines.length === 0) lines.push('Nothing came: what the originals changed was changed here too.')
  for (const what of ['file', 'picture'] as const) {
    const left = all.reduce((into, did) => into + ((what === 'file' ? did.filesLeft : did.picturesLeft) ?? 0), 0)
    if (left > 0) lines.push(`${count(left, what)} did not come along: the drawing has no room for more.`)
  }
  if (letGo) lines.push(letGo)
  lines.push(...followed)
  // What was drawn here and is gone comes before what stays, and a whole diagram before a connector.
  const lost = someOf([...lostDiagrams, ...lostAlong])
  for (const line of [...lost, ...someOf(stay)]) warn(line)
  const updated = brought.map(({ copy }) => ({ diagram: copy.id, from: copy.copyOf }))
  return { ids: updated.map(({ diagram }) => diagram), say: lines.join(' '), ...(updated.length > 0 && { updated }), ...(follows.length > 0 && { follows }), ...(lost.length > 0 && { lost }) }
}

/** What of the drawings' own work went with the operations of a batch, a sentence each: read from an answer of any version. */
export const lossesOf = (results: ReadonlyArray<{ lost?: unknown }>): string[] =>
  results.flatMap(({ lost }) => (Array.isArray(lost) ? lost.filter((one): one is string => typeof one === 'string') : []))

/** Which copies the operations of a batch brought up to date, each once, by its original: read from an answer of any version. */
export function updatedBy(results: ReadonlyArray<{ updated?: unknown }>): Array<{ diagram: ID; from: string }> {
  const all = results.flatMap(({ updated }) => (Array.isArray(updated) ? (updated as unknown[]) : [])).filter(isRecord)
  const said = all.flatMap(({ diagram, from }): Array<[string, string]> => (typeof diagram === 'string' && typeof from === 'string' ? [[diagram, from]] : []))
  return [...new Map(said)].map(([diagram, from]) => ({ diagram, from }))
}
