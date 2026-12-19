import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { factoryDrawing } from '../api/openFactory'
import { createFromOps } from '../api/ops'
import { arrow, box, bytesOf, drawn, opened } from '../drawio/testing/file'
import { adviseFactory } from '../factory/advice'
import { readFactory } from '../factory/engine/graph'
import { playable } from '../factory/playable'
import { DEPLOY, drawn as drafted, recording } from '../fromFile/draft/testing'
import { readByRow } from '../import/door'
import type { ImportSample } from '../import/format'
import { FORMATS, formatOf } from '../import/formats'
import { loadSample, SAMPLES } from '../samples'
import { factoryOf as folderOf, fixtureFiles } from '../testing/factoryFolders'
import { doors } from '../tutorials/doors'
import { conceptById } from './defaults'
import { everyContent, factoryOf, scenariosOf } from './factory'
import { markNotMeantToRun, notMeantToRun } from './notMeantToRun'
import { saysWork, saysWorkBy } from './saysWork'
import type { ArchDocument } from './types'

/*
 * THE CENSUS: what `saysWorkBy` answers for every drawing that comes with the app (each example, the practice
 * drawing of each tutorial) and for one file of each reader, beside the mark each carries today. It holds only
 * that the table can be made and the few answers that the rule was written for. With SAYS_WORK_CENSUS=<a file>
 * the table is written there, for whoever weighs the table of families.
 */

interface Row {
  from: 'example' | 'tutorial' | 'import'
  name: string
  doc: ArchDocument
}

/**
 * One line of the table. `listsToday` and `listsByRule`: the codes of the findings Build lists with the mark as it
 * is, and with the rule in the mark's place. `playsToday` and `playsByRule`: what Play moves on each.
 */
interface Counted extends Row {
  shapes: number
  connectors: number
  marked: boolean
  by: readonly string[]
  listsToday: readonly string[]
  listsByRule: readonly string[]
  playsToday: string
  playsByRule: string
  families: string
}

const SAMPLE_OF = import.meta.glob<{ sample: ImportSample }>('../import/*/testing/sample.ts', { eager: true })
const sampleOf = (word: string): ImportSample => SAMPLE_OF[`../import/${word}/testing/sample.ts`].sample

const AWS_ICONS = drawn(
  box('web', 'Web server', 0, 0, 'shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.ec2;'),
  box('fn', 'Resize', 240, 0, 'shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.lambda;'),
  arrow('call', 'web', 'fn'),
)
const SANKEY = 'sankey-beta\nOrchard,Press,7\nPress,Bottles,5\nPress,Compost,2\n'

/** A file as its reader makes a drawing of it. */
async function read(word: (typeof FORMATS)[number]['word'], bytes: Uint8Array, name: string): Promise<ArchDocument> {
  const format = formatOf(word)
  if (!format.load) return (await opened(bytes, name)).doc
  const made = await readByRow(format, format.load, bytes, name, name)
  if ('refused' in made) throw new Error(`${name}: ${made.refused}`)
  return made.doc
}

/** The drawing of a folder of an open factory. */
function ofFolder(name: string): ArchDocument {
  const drawing = factoryDrawing(folderOf(fixtureFiles(name)))
  if ('tooLarge' in drawing) throw new Error(`${name} is too large to draw`)
  return createFromOps(name, drawing.ops).doc
}

async function everyDrawing(): Promise<Row[]> {
  const examples = SAMPLES.map(({ id, testing, unlisted }): Row => ({ from: 'example', name: `${id}${testing ? ' (for tests)' : ''}${unlisted ? ' (not listed)' : ''}`, doc: loadSample(id) as ArchDocument }))
  const tutorials: Row[] = []
  for (const door of doors()) if (door.load) tutorials.push({ from: 'tutorial', name: door.id, doc: (await door.load()).drawing() })
  const imports: Row[] = []
  for (const { word } of FORMATS) {
    const { bytes, name } = sampleOf(word)
    imports.push({ from: 'import', name: `${word}: ${name}`, doc: await read(word, bytes, name) })
  }
  imports.push({ from: 'import', name: 'drawio: icons of AWS', doc: await read('drawio', bytesOf(AWS_ICONS), 'cloud.drawio') })
  imports.push({ from: 'import', name: 'mermaid: a Sankey', doc: await read('mermaid', bytesOf(SANKEY), 'juice.mmd') })
  for (const folder of ['page-line', 'ticket-line']) imports.push({ from: 'import', name: `open factory: ${folder}`, doc: ofFolder(folder) })
  imports.push({ from: 'import', name: `a draft from ${DEPLOY.name}`, doc: drafted(DEPLOY, recording(DEPLOY.name)) })
  return [...examples, ...tutorials, ...imports]
}

/** The codes of the findings Build lists for the drawing with the mark set or off, in the order of the alphabet, each as often as it is listed. */
function lists(doc: ArchDocument, marked: boolean): string[] {
  const factory = { ...factoryOf(doc) }
  markNotMeantToRun(factory, marked)
  const as = { ...doc, factory }
  return adviseFactory(as, readFactory(as)).map((finding) => finding.code).sort()
}

/** True where a piece of work would take a step under the first scenario of the drawing. */
function workCanStep(doc: ArchDocument): boolean {
  return playable(readFactory(doc), scenariosOf(doc)[0]).can
}

/** "3: noSource 2, unreached" for the codes listed. */
function said(codes: readonly string[]): string {
  const counts = new Map<string, number>()
  for (const code of codes) counts.set(code, (counts.get(code) ?? 0) + 1)
  return codes.length === 0 ? '0' : `${codes.length}: ${[...counts].map(([code, count]) => (count > 1 ? `${code} ${count}` : code)).join(', ')}`
}

/** The families of the catalogue's own shapes in the drawing with how many shapes each has, the most first; a maker's shapes are counted as one. */
function familiesOf(doc: ArchDocument): string {
  const counts = new Map<string, number>()
  for (const content of everyContent(doc)) {
    for (const node of Object.values(content.nodes)) {
      const concept = conceptById(node.concept)
      const family = !concept ? 'no concept' : concept.aws || concept.like ? 'of a maker' : concept.group
      counts.set(family, (counts.get(family) ?? 0) + 1)
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([family, count]) => `${family} ${count}`).join(', ')
}

function counted(row: Row): Counted {
  const contents = everyContent(row.doc)
  const marked = notMeantToRun(row.doc)
  const steps = workCanStep(row.doc)
  return {
    ...row,
    shapes: contents.reduce((sum, content) => sum + Object.keys(content.nodes).length, 0),
    connectors: contents.reduce((sum, content) => sum + Object.keys(content.edges).length, 0),
    marked,
    by: saysWorkBy(row.doc),
    listsToday: lists(row.doc, marked),
    listsByRule: lists(row.doc, !saysWork(row.doc)),
    playsToday: marked ? 'no run' : steps ? 'work' : 'nothing',
    playsByRule: saysWork(row.doc) && steps ? 'work' : 'the flows',
    families: familiesOf(row.doc),
  }
}

const line = (row: Counted): string =>
  [row.from, row.name, `${row.shapes} shapes`, `${row.connectors} connectors`, row.marked ? 'marked' : 'no mark', row.by.length > 0 ? `says work by ${row.by.join(' + ')}` : 'says nothing of work', `lists ${said(row.listsToday)} today`, `${said(row.listsByRule)} by the rule`, `Play moves ${row.playsToday} today`, `${row.playsByRule} by the rule`, row.families].join(' | ')

/** True where the drawing answers by the rule as it does today: the same findings listed, and work played where it is played today. */
const unchanged = (row: Counted): boolean => row.listsToday.join() === row.listsByRule.join() && (row.playsToday !== 'work' || row.playsByRule === 'work')

/** The table: every drawing a line, then the drawings whose answer the rule turns, and the ones that say work by the family of a shape alone. */
function table(rows: readonly Counted[]): string {
  const named = (some: readonly Counted[]): string[] => (some.length > 0 ? some.map((row) => `  ${line(row)}`) : ['  none'])
  return [
    `${rows.length} drawings: from | name | shapes | connectors | the mark today | what the rule answers | findings listed today | by the rule | what Play moves today | by the rule | families of its shapes`,
    ...rows.map(line),
    '',
    'NO MARK TODAY, ANSWERS OTHERWISE BY THE RULE (other findings listed, or no work played where it is played today):',
    ...named(rows.filter((row) => !row.marked && !unchanged(row))),
    '',
    'NO MARK TODAY, SAYS NOTHING OF WORK BY THE RULE:',
    ...named(rows.filter((row) => !row.marked && row.by.length === 0)),
    '',
    'MARKED TODAY, LISTS OTHER FINDINGS BY THE RULE:',
    ...named(rows.filter((row) => row.marked && row.listsToday.join() !== row.listsByRule.join())),
    '',
    'MARKED TODAY, SAYS WORK BY THE RULE:',
    ...named(rows.filter((row) => row.marked && row.by.length > 0)),
    '',
    'SAYS WORK BY THE FAMILY OF A SHAPE ALONE:',
    ...named(rows.filter((row) => row.by.join() === 'family')),
    '',
    `THE SAME FINDINGS LISTED TODAY AND BY THE RULE: ${rows.filter((row) => row.listsToday.join() === row.listsByRule.join()).length} of ${rows.length}`,
    '',
  ].join('\n')
}

describe('the census of what the rule answers for the drawings that come with the app and for a file of each reader', () => {
  let rows: Counted[] = []
  const answer = (name: string): readonly string[] => (rows.find((row) => row.name === name) as Counted).by

  beforeAll(async () => {
    rows = (await everyDrawing()).map(counted)
  })

  it('can be made: every example, the practice drawing of every tutorial and a file of every reader has a line, and it is written where a file is named', () => {
    expect(rows.filter((row) => row.from === 'example')).toHaveLength(SAMPLES.length)
    expect(rows.filter((row) => row.from === 'tutorial')).toHaveLength(doors().filter((door) => door.load).length)
    expect(rows.filter((row) => row.from === 'import')).toHaveLength(FORMATS.length + 5)
    for (const row of rows) expect(row.shapes + row.connectors, row.name).toBeGreaterThan(0)
    const file = process.env.SAYS_WORK_CENSUS
    if (!file) return
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, table(rows))
  })

  it.each(['page-line', 'ticket-line'])('the drawing of the open factory folder %s says nothing of work, with its stored role "uses" and its skill', (folder) => {
    const { doc } = rows.find((row) => row.name === `open factory: ${folder}`) as Counted
    expect(everyContent(doc).flatMap((content) => Object.values(content.edges)).some((edge) => edge.factory?.role === 'uses')).toBe(true)
    expect(everyContent(doc).flatMap((content) => Object.values(content.nodes)).some((node) => node.concept === 'skill')).toBe(true)
    expect(saysWorkBy(doc)).toEqual([])
  })

  it('a draw.io file of icons of AWS says nothing of work: its server is a shape of a maker', () => {
    const { doc } = rows.find((row) => row.name === 'drawio: icons of AWS') as Counted
    expect(Object.values(doc.nodes).map((node) => node.concept)).toContain('aws-ec2')
    expect(saysWorkBy(doc)).toEqual([])
  })

  it('the example of threats to a bike share, whose warnings store that they take no part, does not say work by what a shape stores', () => {
    const { doc } = rows.find((row) => row.name === 'threats-and-fixes') as Counted
    expect(Object.values(doc.nodes).some((node) => node.factory?.role === 'none')).toBe(true)
    expect(saysWorkBy(doc)).not.toContain('shape')
  })

  it.each([
    ['bike-share-at-night', 'a schedule'],
    ['threats-and-fixes', 'alarms'],
    ['threats-in-layers', 'alarms'],
    ['c4-three-levels', 'three event messages that store a role'],
    ['c4-deployment', 'three event messages that store a role'],
    ['c4-in-layers', 'three event messages that store a role'],
    ['release-in-steps', 'monitoring'],
  ])('the example %s, a drawing of a system with %s, says nothing of work', (name) => {
    expect(answer(name)).toEqual([])
  })

  it.each([
    ['event-pipeline', 'three steps'],
    ['when-an-event-fails', 'three steps'],
    ['layered-system', 'an agent'],
  ])('the example %s, drawn with %s among the parts of a system, says work by the family of a shape', (name) => {
    expect(answer(name)).toEqual(['family'])
  })

  it('the draft from a file of a pipeline, one job of which is drawn as a test, says nothing of work', () => {
    const row = rows.find((row) => row.name === `a draft from ${DEPLOY.name}`) as Counted
    expect(row.families).toContain('Tests')
    expect(row.by).toEqual([])
  })

  it('the example loops-through, eleven plain boxes and one test, says nothing of work: its answer is not the one of today', () => {
    const row = rows.find((row) => row.name === 'loops-through (for tests) (not listed)') as Counted
    expect(row.families).toContain('Tests 1')
    expect(row.by).toEqual([])
  })

  it('the example of a review by risk, one shape of which stores a map with no entry, does not say work by what a shape stores', () => {
    const { doc } = rows.find((row) => row.name === 'review-by-risk') as Counted
    expect(Object.values(doc.nodes).some((node) => node.factory?.outcomes && Object.keys(node.factory.outcomes).length === 0)).toBe(true)
    expect(saysWorkBy(doc)).not.toContain('shape')
  })

  it('a plain file of each of two readers says nothing of work', () => {
    expect(answer(`dot: ${sampleOf('dot').name}`)).toEqual([])
    expect(answer(`drawio: ${sampleOf('drawio').name}`)).toEqual([])
  })
})
