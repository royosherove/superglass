import { describe, expect, it } from 'vitest'
import { readDrawio } from '../drawio'
import { arrow as drawioArrow, box as drawioBox, bytesOf, drawn, written } from '../drawio/testing/file'
import type { ArchDocument } from '../model/types'
import { arrow, box, scene, text } from './excalidraw/testing/file'
import { formatOf } from './formats'
import type { ImportWord } from './formats'
import { box as gliffyBox, file as gliffyFile, layer as gliffyLayer, line as gliffyLine } from './gliffy/testing/file'
import { LABEL_SIGNS } from './labelSigns'
import { chanceOf, HONEST_WORDS, withSignsLaid, wordOf } from './testing/honestWords'

const sign = (...codes: number[]): string => String.fromCodePoint(...codes)
const everyOf = (runs: ReadonlyArray<readonly [number, number]>): string[] => runs.flatMap(([first, last]) => Array.from({ length: last - first + 1 }, (_, nth) => sign(first + nth)))

/** The signs that go between two Latin letters: those that go everywhere, and the space of no width. */
const GONE = everyOf([...LABEL_SIGNS.gone, ...LABEL_SIGNS.breaks])
const [LINE_END, PARAGRAPH_END] = everyOf(LABEL_SIGNS.lineEnds)
const [NON_JOINER, JOINER] = everyOf(LABEL_SIGNS.joiners)

/** The signs of the same kind that a script draws or that its words need, between two Arabic letters. */
const DRAWN = `${sign(0x0633)}${everyOf([[0x0600, 0x0605], [0x06dd, 0x06dd], [0x070f, 0x070f], [0x0890, 0x0891], [0x08e2, 0x08e2], [0x180e, 0x180e], [0x110bd, 0x110bd], [0x110cd, 0x110cd], [0x13430, 0x1343f]]).join('')}${sign(0x0644)}`

/** Honest words, each sign by its number: Hebrew, Arabic, Persian with its non-joiner, Devanagari with its joiner, and the signs that stay. */
const HONEST = [sign(0x05e9, 0x05dc, 0x05d5, 0x05dd), sign(0x0633, 0x0644, 0x0627, 0x0645), sign(0x0645, 0x06cc, 0x200c, 0x062e, 0x0648, 0x0627, 0x0647, 0x0645), sign(0x0915, 0x094d, 0x200d, 0x0937), DRAWN]

/** The labels of a made file: every sign that goes inside one word, the joiners inside a plain word, a separator between two words, and honest words. */
const TURNED = `al${GONE.join('')}pha`
const JOINED = `be${NON_JOINER}${JOINER}ta`
const BROKEN = `ga${LINE_END}mma de${PARAGRAPH_END}lta`
const SPOKEN = HONEST.join(' ')

const encoded = (written: string): Uint8Array => new TextEncoder().encode(written)
type Labels = readonly [turned: string, joined: string, broken: string, spoken: string]
// A definition file is the app's own file: what a person typed in a label stays, so it has no made file here.
type Laid = Exclude<ImportWord, 'drawio' | 'definition'>

/** A made file of each format with four labels, and its name. */
function filesOf([turned, joined, broken, spoken]: Labels): Readonly<Record<Laid, readonly [name: string, bytes: Uint8Array]>> {
  const mermaid = `flowchart LR\n  a["${turned}"] -->|"${joined}"| b["${broken}"]\n  subgraph s["${spoken}"]\n    c["${turned}"]\n  end\n`
  return {
    mermaid: ['plan.mmd', encoded(mermaid)],
    markdown: ['plan.md', encoded(`# Plan\n\n\`\`\`mermaid\n${mermaid}\`\`\`\n`)],
    dot: ['plan.dot', encoded(`digraph plan {\n  subgraph cluster_s { label="${spoken}"; c [label="${turned}"] }\n  a [label="${turned}"]\n  b [label="${broken}"]\n  a -> b [label="${joined}"]\n}\n`)],
    plantuml: ['plan.puml', encoded(`@startuml\ncomponent "${turned}" as a\ncomponent "${broken}" as b\ncomponent "${spoken}" as c\na --> b : ${joined}\n@enduml\n`)],
    d2: ['plan.d2', encoded(`a: "${turned}"\nb: "${broken}"\nc: "${spoken}"\na -> b: "${joined}"\n`)],
    excalidraw: [
      'plan.excalidraw',
      encoded(scene([box('a', 0, 0), text('ta', turned, { containerId: 'a' }), box('b', 300, 0), text('tb', broken, { containerId: 'b' }), box('c', 600, 0), text('tc', spoken, { containerId: 'c' }), arrow('ab', 'a', 'b'), text('tab', joined, { containerId: 'ab' })])),
    ],
    gliffy: ['plan.gliffy', encoded(JSON.stringify(gliffyFile([gliffyBox(1, 0, 0, turned), gliffyBox(2, 300, 0, broken), gliffyBox(4, 600, 0, spoken), gliffyBox(5, 900, 0, joined), gliffyLine(3, 1, 2)], { layers: [gliffyLayer('g1', 0, turned)] })))],
  }
}

const LABELS: Labels = [TURNED, JOINED, BROKEN, SPOKEN]
const FILES = filesOf(LABELS)

/** A draw.io file with the four labels, plain or as HTML. */
function drawioOf([turned, joined, broken, spoken]: Labels, style: string): Uint8Array {
  return bytesOf(drawn(drawioBox('a', written(turned), 0, 0, style), drawioBox('b', written(broken), 300, 0, style), drawioBox('c', written(spoken), 600, 0, style), drawioArrow('e', 'a', 'b', style, written(joined))))
}
const DRAWIO_STYLES = [
  ['plain', ''],
  ['HTML', 'html=1'],
] as const

/** Every word that a drawing shows: the labels of its shapes and connectors and the names of its layers, a line each. */
const wordsOf = (doc: ArchDocument): string => [...Object.values(doc.nodes).map((node) => node.label), ...Object.values(doc.edges).map((edge) => edge.label ?? ''), ...doc.layers.map((layer) => layer.name)].join('\n')

const countOf = (words: string, one: string): number => words.split(one).length - 1

/** What the words of a drawing that was made of the four labels hold. */
function expectRead(words: string): void {
  for (const one of [...GONE, LINE_END, PARAGRAPH_END]) expect(countOf(words, one), `U+${(one.codePointAt(0) as number).toString(16)}`).toBe(0)
  expect([countOf(words, NON_JOINER), countOf(words, JOINER)]).toEqual([1, 1])
  expect(words).toContain('alpha')
  expect(words).toContain('beta')
  expect(words).toMatch(/ga\smma de\slta/)
  for (const word of HONEST) expect(words).toContain(word)
}

async function read(word: Laid, files = FILES): Promise<ArchDocument> {
  const [name, bytes] = files[word]
  const { importer } = await formatOf(word).load!()
  const answer = await importer.read(bytes, name)
  if ('refused' in answer) throw new Error(`refused: ${JSON.stringify(answer.refused)}`)
  return answer.doc
}

async function readDrawn(labels: Labels, style: string): Promise<ArchDocument> {
  const answer = await readDrawio(drawioOf(labels, style), 'plan.drawio')
  if ('refused' in answer) throw new Error(`refused: ${answer.refused.kind}`)
  return answer.pages[0].doc
}

/** The words of the table that are read as they are written, ten to a label. */
const SAME_WORDS = HONEST_WORDS.filter((word) => word.loses === undefined && !word.tagsGo).map(wordOf)
const TEN_WORDS = Array.from({ length: Math.ceil(SAME_WORDS.length / 10) }, (_, nth) => SAME_WORDS.slice(nth * 10, nth * 10 + 10))

/** The marks that turn a text, and how many made files of each reader a row searches for one. */
const TURNS = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u
const TURNING = everyOf([[0x061c, 0x061c], [0x200e, 0x200f], [0x202a, 0x202e], [0x2066, 0x2069]])
const SEARCHED_OF_EACH = 40

/** Four labels of honest and plain words with one to five marks that turn a text laid in each by chance. */
function labelsByChance(chance: () => number): Labels {
  const word = (): string => wordOf(HONEST_WORDS[Math.floor(chance() * HONEST_WORDS.length)])
  const label = (): string => withSignsLaid(`Intake ${word()} of the quay ${word()}`, TURNING, 1 + Math.floor(chance() * 5), chance)
  return [label(), label(), label(), label()]
}

describe('a label of a file of another format, through every reader', () => {
  it.each(Object.keys(FILES) as Laid[])('%s: no sign that turns a line, no letter of no width, no separator; honest words as they are', async (word) => {
    expectRead(wordsOf(await read(word)))
  })

  it.each(DRAWIO_STYLES)('drawio, a %s label: the same', async (_, style) => {
    expectRead(wordsOf(await readDrawn(LABELS, style)))
  })

  it.each(Object.keys(FILES) as Laid[])('%s: the words of the table that are read as they are written come out to the code point', async (word) => {
    for (const ten of TEN_WORDS) {
      const words = wordsOf(await read(word, filesOf(['alpha', 'beta', 'gamma', ten.join(' ')])))
      expect(words).toContain(ten.join(' '))
    }
  })

  it.each(DRAWIO_STYLES)('drawio, a %s label: the same words to the code point', async (_, style) => {
    for (const ten of TEN_WORDS) expect(wordsOf(await readDrawn(['alpha', 'beta', 'gamma', ten.join(' ')], style))).toContain(ten.join(' '))
  })

  it.each(Object.keys(FILES) as Laid[])(`%s: no mark that turns a text is left in ${SEARCHED_OF_EACH} files with marks laid by chance`, async (word) => {
    const chance = chanceOf(2256)
    const { importer } = await formatOf(word).load!()
    let drawings = 0
    for (let nth = 0; nth < SEARCHED_OF_EACH; nth += 1) {
      const [name, bytes] = filesOf(labelsByChance(chance))[word]
      const answer = await importer.read(bytes, name)
      if ('doc' in answer) drawings += 1
      expect(JSON.stringify(answer)).not.toMatch(TURNS)
    }
    expect(drawings).toBe(SEARCHED_OF_EACH)
  })

  it.each(DRAWIO_STYLES)(`drawio, a %s label: none in ${SEARCHED_OF_EACH} files either`, async (_, style) => {
    const chance = chanceOf(2256)
    let drawings = 0
    for (let nth = 0; nth < SEARCHED_OF_EACH; nth += 1) {
      const answer = await readDrawio(drawioOf(labelsByChance(chance), style), 'plan.drawio')
      if ('pages' in answer) drawings += 1
      expect(JSON.stringify(answer)).not.toMatch(TURNS)
    }
    expect(drawings).toBe(SEARCHED_OF_EACH)
  })

  it('the search for a mark that turns a text has teeth: a made label holds one before it is read', () => {
    expect(labelsByChance(chanceOf(2256)).every((label) => TURNS.test(label))).toBe(true)
  })

  it('mermaid, a Sankey: a name of a bar keeps none of the signs, two names that read the same are one bar, and honest names stay', async () => {
    const [quay, dock, shed] = [`Qu${GONE[2]}ay`, `Do${GONE.join('')}ck`, `Sh${NON_JOINER}${JOINER}ed`]
    const rows = [`${quay},${dock},5`, `Quay,${shed},3`, `${HONEST[2]},${HONEST[3]},2`]
    const { importer } = await formatOf('mermaid').load!()
    const answer = await importer.read(encoded(`sankey-beta\n${rows.join('\n')}\n`), 'flows.mmd')
    if ('refused' in answer) throw new Error(`refused: ${JSON.stringify(answer.refused)}`)
    const names = Object.values(answer.doc.nodes).map((node) => node.label)
    expect(names.filter((name) => ['Quay', 'Dock', 'Shed', HONEST[2], HONEST[3]].includes(name)).sort()).toEqual(['Dock', 'Quay', 'Shed', HONEST[2], HONEST[3]].sort())
    for (const one of [...GONE, LINE_END, PARAGRAPH_END]) expect(countOf(JSON.stringify(answer.doc), one)).toBe(0)
    expect(answer.leftOut).toEqual([])
  })

  it('the made labels hold all 63 signs of the kind: 29 that go, two separators, two joiners and 30 that stay', () => {
    expect([GONE.length, Array.from(DRAWN).length - 2]).toEqual([29, 30])
  })

  it('there is a made file for every format of the list', () => {
    expect([...Object.keys(FILES), 'drawio'].sort()).toEqual(['d2', 'dot', 'drawio', 'excalidraw', 'gliffy', 'markdown', 'mermaid', 'plantuml'])
  })
})
