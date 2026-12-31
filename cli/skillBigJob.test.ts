import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { applyOps, catalogue, checkDocument, createFromOps, OP_NAMES } from '../src/api'
import { subDiagramsOf } from '../src/model/diagrams'
import { NAME } from '../src/name.mjs'
import { GLOBAL_OPTIONS } from './command'
import { skillDir } from './paths'
import { COMMANDS } from './run'
import { listFiles } from './skill'

/**
 * What the skill says to do before the first shape, and the page that leads through many diagrams: each batch,
 * each command and each id that they show, held against the app.
 */

const FILE = 'big-job.md'
const HEADING = '\n## Before the first shape\n'

type Op = Record<string, unknown>

const page = (name: string): Promise<string> => readFile(path.join(skillDir(), name), 'utf8')

/** The blocks of a language between fences, a block inside a step of a list too. */
const fenced = (text: string, language: string): string[] => [...text.matchAll(new RegExp(`\`\`\`${language}\\n([\\s\\S]*?)\\n *\`\`\``, 'g'))].map((fence) => fence[1])

/** The part of SKILL.md on what comes before the first shape. */
const before = async (): Promise<string> => (await page('SKILL.md')).split(HEADING)[1]?.split('\n## ')[0] ?? ''

/** Every command that a text types, with the words behind it: after the name of the command, or after `sg`. */
const typed = (text: string): string[][] =>
  [...text.matchAll(new RegExp(`(?:^|[\`\\s])(?:sg|${NAME.command}) ([a-z][^\`\\n|#>]*)`, 'g'))].map((found) => found[1].trim().split(/\s+/))

describe('what the skill says before the first shape', () => {
  it('stands before the two ways to work, as five numbered points', async () => {
    const skill = await page('SKILL.md')
    expect(skill.indexOf(HEADING)).toBeGreaterThan(0)
    expect(skill.indexOf(HEADING)).toBeLessThan(skill.indexOf('\n## Two ways to work\n'))
    expect((await before()).match(/^\d\. /gm)).toEqual(['1. ', '2. ', '3. ', '4. ', '5. '])
  })

  it('names the browser that takes the pictures, the search of the concepts, the page on a big job, the exit of a refusal and --json', async () => {
    const part = await before()
    for (const said of ['Chromium', `${NAME.command} doctor`, `${NAME.command} catalogue --search`, `\`${FILE}\``, 'Exit 4 of `new` and `apply`', '--json']) expect(part).toContain(said)
  })

  it('says what a concept brings, which is so: a colour for every one, and a picture for more than nine of ten', async () => {
    expect(await before()).toContain('It brings a colour, what the shape does when the diagram runs, and nearly always a picture of the thing, which stands as a figure in 3D')
    const { concepts } = catalogue()
    expect(concepts.filter((concept) => !concept.fill)).toEqual([])
    expect(concepts.filter((concept) => concept.picture).length / concepts.length).toBeGreaterThan(0.9)
  })

  it('is right about the two concepts that it gives as examples', () => {
    const about = (id: string) => catalogue().concepts.find((concept) => concept.id === id)
    expect(about('client')).toMatchObject({ picture: true, hint: expect.stringMatching(/browser/) })
    expect(about('external')).toMatchObject({ picture: true, hint: expect.stringMatching(/outside/) })
  })

  it('leaves the first page of the skill no longer than it was: 27,987 bytes', async () => {
    expect(Buffer.byteLength(await page('SKILL.md'))).toBeLessThanOrEqual(27_987)
  })

  it('types only commands and options that the command line has', async () => {
    const commands = typed(await before())
    expect(commands.length).toBeGreaterThan(3)
    for (const words of commands) expectCommand(words)
  })
})

/** Holds that a command of these words exists, with every option that stands behind it; `--no-open` turns the option `open` off. */
function expectCommand([name, ...words]: string[]): void {
  const command = COMMANDS.find((candidate) => candidate.name === name)
  expect(command, name).toBeDefined()
  const options = Object.entries({ ...GLOBAL_OPTIONS, ...command?.options }).flatMap(([option, { type }]) => (type === 'boolean' ? [option, `no-${option}`] : [option]))
  for (const word of words.filter((candidate) => candidate.startsWith('--'))) expect(options, `${name} ${word}`).toContain(word.slice(2))
}

describe('the page on a big job', () => {
  it('is a file of the skill, and SKILL.md leads to it from its description, before the first shape and in its list of pages', async () => {
    expect(await listFiles(skillDir())).toContain(FILE)
    const skill = await page('SKILL.md')
    expect(/^description: (.*)$/m.exec(skill)?.[1]).toContain(`(then read ${FILE} first)`)
    expect(skill.split('\n').find((line) => line.startsWith('More: '))).toContain(`\`${FILE}\``)
  })

  it('has a batch that makes a whole diagram as it is written: nothing doubtful, nothing to fix on any level, two shapes that open one inner diagram, no layer left empty', async () => {
    const [make] = fenced(await page(FILE), 'json').map((block) => JSON.parse(block) as Op[])
    const { doc, warnings } = createFromOps('Orders', make)
    expect(warnings).toEqual([])
    expect(checkDocument(doc)).toEqual([])
    expect([doc.nodes.orders.explodesTo, doc.nodes.returns.explodesTo]).toEqual(['g1', 'g1'])
    const inner = subDiagramsOf(doc).g1
    expect(inner.layers.map((layer) => layer.name)).toEqual(['Steps'])
    for (const content of [doc, inner]) {
      const used = new Set(Object.values(content.nodes).map((node) => node.layerId))
      expect(content.layers.filter((layer) => !used.has(layer.id))).toEqual([])
    }
  })

  it('checks the diagrams that a script made with one command, once they are all there', async () => {
    const text = await page(FILE)
    expect(text).toContain('`sg check --all`')
    const all = text.indexOf('6. **Then all of them**')
    expect(all).toBeGreaterThan(0)
    expect(text.indexOf('sg new --from-ops . --replace')).toBeGreaterThan(all)
    expect(text.indexOf('sg check --all')).toBeGreaterThan(all)
  })

  it('has a batch for the look that reaches the shapes of every level', async () => {
    const [make, look] = fenced(await page(FILE), 'json').map((block) => JSON.parse(block) as Op[])
    const { doc, warnings } = applyOps(createFromOps('Orders', make).doc, look)
    expect(warnings).toEqual([])
    const shapes = [...Object.values(doc.nodes), ...Object.values(subDiagramsOf(doc).g1.nodes)]
    expect(shapes).toHaveLength(6)
    expect(shapes.map((shape) => shape.style.fill)).toEqual(shapes.map(() => '#2f7d5b'))
  })

  it('writes in its sentences only what an operation takes: a shape that leads to another diagram and a legend of the colours', async () => {
    const text = await page(FILE)
    for (const said of ['"concept": "linked-diagram"', '"linkedDiagram": "returns"', '`linkSubDiagram`']) expect(text).toContain(said)
    const [make] = fenced(text, 'json').map((block) => JSON.parse(block) as Op[])
    const legend = JSON.parse(/`(\{ "op": "addLegend".+?\})`/.exec(text)?.[1] ?? '{}') as Op
    const { warnings, results } = applyOps(createFromOps('Orders', make).doc, [
      { op: 'addShape', concept: 'linked-diagram', label: 'All returns', linkedDiagram: 'returns' },
      legend,
    ])
    expect(results[1].say).toMatch(/^A legend of 2 colours: /)
    expect(warnings).toEqual([])
    for (const op of ['linkSubDiagram', 'addLegend']) expect(OP_NAMES).toContain(op)
  })

  it('types only commands and options that the command line has', async () => {
    const commands = typed(await page(FILE))
    expect(commands.length).toBeGreaterThan(10)
    for (const words of commands) expectCommand(words)
  })
})

describe('what stands in the reference of the skill and not in its first page', () => {
  it('each shape of the packs that the first page names by the pack alone, by an id that the catalogue has', async () => {
    const reference = await page('shape-catalogue.md')
    const known = new Set(catalogue().concepts.map((concept) => concept.id))
    const ids = [...reference.matchAll(/`((?:programs|data-parts|identity-parts|text-blocks)-[a-z-]+)`/g)].map((found) => found[1])
    expect(new Set(ids).size).toBeGreaterThanOrEqual(27)
    expect(ids.filter((id) => !known.has(id))).toEqual([])
  })

  it('a drawing by single commands, each of which the command line has', async () => {
    const steps = fenced(await page('run-and-commands.md'), 'bash').find((block) => block.includes(`${NAME.command} rename-layer`)) ?? ''
    expect(typed(steps).map(([name]) => name)).toEqual(['new', 'rename-layer', 'add-layer', 'add-shape', 'add-shape', 'add-shape', 'connect', 'connect', 'layout', 'check', 'explode', 'outline'])
    for (const words of typed(steps)) expectCommand(words)
  })
})

describe('what the page says of a 3D picture that reads well', () => {
  const part = async (): Promise<string> => (await page(FILE)).split('**A 3D picture that reads well.**')[1]?.split('\n\n')[0] ?? ''

  it('is eight lines at the most, and its view stands where it says: 20 degrees round, 50 up, with no perspective', async () => {
    const said = await part()
    expect(said.split('\n').length).toBeLessThanOrEqual(8)
    const view = JSON.parse(/`(\{ "op": "saveView".*?\})`/.exec(said)?.[1] ?? '{}') as Op & { position: number[]; target: number[] }
    const [x, y, z] = view.position.map((at, axis) => at - view.target[axis])
    expect((Math.atan2(x, z) * 180) / Math.PI).toBeCloseTo(20, 0)
    expect((Math.atan2(y, Math.hypot(x, z)) * 180) / Math.PI).toBeCloseTo(50, 0)
    const { doc, warnings } = createFromOps('Bakery', [{ op: 'addShape', concept: 'service', label: 'Oven' }, view])
    expect(warnings).toEqual([])
    expect(Object.values(doc.views)).toMatchObject([{ name: 'Overview', pose: { projection: 'orthographic' }, start: true }])
  })

  it('names settings that setSettings takes, and a command that the command line has', async () => {
    const said = await part()
    const settings = Object.fromEntries([...said.matchAll(/"(layerSpacing|shapeFontSize|connectorFontSize)": (\d+)/g)].map(([, name, value]) => [name, Number(value)]))
    expect(Object.keys(settings)).toHaveLength(3)
    const { doc, warnings } = createFromOps('Bakery', [{ op: 'setSettings', ...settings }])
    expect(warnings).toEqual([])
    expect(doc.settings).toMatchObject(settings)
    expect(typed(said).map(([name]) => name)).toEqual(['check', 'screenshot'])
    for (const words of typed(said)) expectCommand(words)
  })
})
