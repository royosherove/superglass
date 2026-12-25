import { describe, expect, it } from 'vitest'
import { createNode } from '../model/defaults'
import type { ArchDocument, EdgeItem, NodeItem } from '../model/types'
import { readYaml } from '../yaml'
import { acrossFiles } from './acrossFiles'
import { drawFactory } from './draw'
import { FIELDS, UNNAMED } from './fields'
import type { Drawn } from './fields'
import { folderByHand } from './folderByHand'
import type { FolderByHand, HandNotWritten, HandRefused } from './folderByHand'
import { splitFrontMatter } from './frontMatter'
import { formRefused, partLines } from './handParts'
import { handRefusedAnswer, handRefusedLines } from './handSaid'
import { isKeptPath } from './keptPath'
import { FACTORY_DRAWING_LIMITS, FACTORY_FOLDER_LIMITS } from './limits'
import type { Factory, OpenedFile } from './model'
import { readFactory } from './read'
import { specChecked } from './schema'
import { workflowByHand } from './workflowByHand'

/**
 * The runners, the webhooks and the skills of a factory that was drawn by hand, with the lines that lead to a
 * runner and to a skill: the bytes of each file, the drawing of them again, each thing that is refused, and
 * where a name of a stranger may lead a path.
 */

type Drawing = Pick<ArchDocument, 'nodes' | 'edges' | 'diagrams'>

const code = (...points: number[]): string => String.fromCodePoint(...points)
const LINE_BREAK = code(0x0a)
const TURNS_THE_LINE = code(0x202e)
const NO_WIDTH = code(0x200b)
const BACKSLASH = code(0x5c)
const text = (...all: string[]): string => all.map((one) => `${one}${LINE_BREAK}`).join('')

let made = 0
function shape(kind: Drawn | null, label: string, facts?: Record<string, string>): NodeItem {
  made += 1
  const node = createNode({ ...(kind === null ? {} : { concept: FIELDS[kind].concept }), layerId: 'hill', id: `shape-${made}` })
  return { ...node, label, ...(facts === undefined ? {} : { factory: { facts } }) }
}
function line(from: NodeItem, to: NodeItem, label = ''): EdgeItem {
  made += 1
  return { id: `line-${made}`, source: { nodeId: from.id, side: 'auto' }, target: { nodeId: to.id, side: 'auto' }, label } as EdgeItem
}
const drawing = (shapes: readonly NodeItem[], lines: readonly EdgeItem[] = []): Drawing => ({ nodes: Object.fromEntries(shapes.map((one) => [one.id, one])), edges: Object.fromEntries(lines.map((one) => [one.id, one])) })

const decoder = new TextDecoder('utf-8', { fatal: true })
const texts = (files: readonly OpenedFile[]): Record<string, string> => Object.fromEntries(files.map((file) => [file.path, decoder.decode(file.bytes)]))

function madeOf(doc: Drawing): Extract<FolderByHand, { files: unknown }> {
  const answer = folderByHand(doc)
  if ('refused' in answer) throw new Error(`refused: ${JSON.stringify(answer.refused).slice(0, 600)}`)
  return answer
}
function refusedOf(doc: Drawing): { found: number; kept: HandRefused[] } {
  const answer = folderByHand(doc)
  if ('files' in answer) throw new Error(`made: ${answer.files.map((file) => file.path).join(', ')}`)
  return answer.refused
}

const card = (facts: Record<string, string> = {}, label = 'Hilltop watch'): NodeItem => shape('configuration', label, { 'workerDefaults.model': 'fable-large', ...facts })
const lead = (label = 'night lead'): NodeItem => shape('foreman', label)
const hand = (label: string): NodeItem => shape('worker', label)
const LINUX = { os: 'linux', dockerImage: 'sky-tools' }
const runner = (label: string, facts: Record<string, string> = LINUX): NodeItem => shape('runner', label, facts)
const webhook = (label: string, facts: Record<string, string> = { secretName: 'ALERT_SIGNING' }): NodeItem => shape('webhook', label, facts)
const skill = (label: string, facts: Record<string, string> = { description: 'When the sky is clear' }): NodeItem => shape('skill', label, facts)

/** What a drawing of the made files shows: each shape by its kind and its name with its facts, and each line by its two ends. */
function redrawn(files: readonly OpenedFile[]): { shapes: Map<string, Record<string, string>>; lines: string[] } {
  const ops = drawFactory(readFactory(files) as Factory).ops
  const nameOf = new Map<string, string>()
  const shapes = new Map<string, Record<string, string>>()
  for (const op of ops) {
    if (op.op !== 'addShape') continue
    // A start and an end are drawn with the names of their shapes.
    const name = `${op.concept} ${op.label ?? (op.concept === FIELDS.start.concept ? UNNAMED.start : UNNAMED.end)}`
    nameOf.set(op.id ?? '', name)
    shapes.set(name, op.factory?.facts ?? {})
  }
  const end = (ref: unknown): string => nameOf.get(typeof ref === 'string' ? ref : (ref as { id: string }).id) ?? '?'
  return { shapes, lines: ops.flatMap((op) => (op.op === 'connect' ? [`${end(op.from)} > ${end(op.to)}`] : [])).sort() }
}
const named = (node: NodeItem): string => `${node.concept} ${node.label}`
const ends = (doc: Drawing, lines: readonly EdgeItem[]): string[] => lines.map((one) => `${named(doc.nodes[one.source.nodeId])} > ${named(doc.nodes[one.target.nodeId])}`).sort()

/** The settings and the text of a SKILL.md, as the reader of the settings reads them. */
function skillRead(file: string): { name?: string; description?: string; keys: string[]; text: string } {
  const split = splitFrontMatter(file)
  if (typeof split === 'string') throw new Error(split)
  const read = readYaml(split.settings)
  if ('refused' in read || read.value?.kind !== 'map') throw new Error(`no keys: ${JSON.stringify(read).slice(0, 200)}`)
  const at = (key: string): string | undefined => read.value?.kind === 'map' ? read.value.entries.flatMap((entry) => (entry.key === key && entry.value.kind === 'text' ? [entry.value.text] : [])).at(0) : undefined
  return { name: at('name'), description: at('description'), keys: read.value.entries.map((entry) => entry.key), text: split.body }
}

const CHART_PROMPT = `Read the chart from the top.${LINE_BREAK}Name each star once.`

/** A made factory: two runners, lines to them from the card, the foreman and a worker, a webhook, a skill of all workers and a skill of one; with a workflow of one stage where it is asked. */
function watch(withWorkflow: boolean): { doc: Drawing; toParts: EdgeItem[]; workflow: EdgeItem[] } {
  const hill = card({ 'scorerDefaults.runner': 'cold shed' })
  const night = lead()
  const reader = shape('worker', 'plate reader', { model: 'fable-small' })
  const shed = runner('cold shed', { os: 'linux', arch: 'x86_64', dockerImage: 'registry.example/sky:7', registryCredentialSecretName: 'SHED_PULL', vcpus: '4', memoryGb: '16', computerUse: 'false' })
  const desk = runner('glass desk', { os: 'macos', arch: 'aarch64', 'mac.version': '15', computerUse: 'true' })
  const alert = webhook('sky alert', { authMode: 'signature', signatureScheme: 'standard-webhooks', secretName: 'ALERT_SIGNING', deliveryIdHeader: 'X-Delivery', enabled: 'true' })
  const chart = skill('star chart', { description: 'How a chart of the night is read: one row a star.', prompt: CHART_PROMPT })
  const care = skill('lens care', { description: 'When a lens is cleaned', prompt: 'Wipe from the middle out.' })
  const toParts = [line(hill, shed), line(night, desk), line(reader, shed, 'when it is cold'), line(reader, care)]
  const start = shape('start', 'Start')
  const survey = shape('stage', 'survey', { prompt: 'Look at each plate.' })
  const end = shape('end', 'End')
  const workflow = withWorkflow ? [line(start, survey), line(survey, end), line(survey, reader)] : []
  return { doc: drawing([hill, night, reader, shed, desk, alert, chart, care, ...(withWorkflow ? [start, survey, end] : [])], [...toParts, ...workflow]), toParts, workflow }
}

const PARTS: Record<string, string> = {
  'workers/night lead/worker.md': text('---', 'workerRole: foreman', 'runner: glass desk', '---'),
  'workers/plate reader/worker.md': text('---', 'model: fable-small', 'runner: cold shed', '---'),
  'runners/cold shed.yaml': text('platform:', '  os: linux', '  arch: x86_64', '  linux:', '    dockerImage: "registry.example/sky:7"', '    registryCredentialSecretName: SHED_PULL', 'instanceShape:', '  vcpus: 4', '  memoryGb: 16', 'capabilities:', '  computerUse: false'),
  'runners/glass desk.yaml': text('platform:', '  os: macos', '  arch: aarch64', '  mac:', '    version: "15"', 'capabilities:', '  computerUse: true'),
  'webhooks/sky alert.yaml': text('authMode: signature', 'signatureScheme: standard-webhooks', 'secretName: ALERT_SIGNING', 'deliveryIdHeader: X-Delivery', 'enabled: true'),
  'skills/star chart/SKILL.md': text('---', 'name: star chart', 'description: "How a chart of the night is read: one row a star."', '---', 'Read the chart from the top.', 'Name each star once.'),
  'workers/plate reader/skills/lens care/SKILL.md': text('---', 'name: lens care', 'description: When a lens is cleaned', '---', 'Wipe from the middle out.'),
}
const CARD = ['schemaVersion: "0.1"', 'name: Hilltop watch', 'repositories: []', 'workerDefaults:', '  model: fable-large', '  runner: cold shed', 'scorerDefaults:', '  runner: cold shed']

describe('a made factory with two runners, a webhook and two skills becomes the files of a factory folder', () => {
  it.each([
    ['with a workflow of one stage', true, 11],
    ['with no start, no stage and no end', false, 8],
  ])('%s: the same files of the parts, to the letter, and no line to a part is counted as not written', (_, withWorkflow, shapes) => {
    const { doc, toParts, workflow } = watch(withWorkflow)
    const { files, notWritten } = madeOf(doc)
    const { 'factory.yaml': factory, ...parts } = texts(files)
    expect(parts).toEqual(PARTS)
    expect(factory.split(LINE_BREAK).slice(0, CARD.length)).toEqual(CARD)
    expect(factory.includes('blueprint:')).toBe(withWorkflow)
    expect(notWritten).toEqual<HandNotWritten[]>([{ why: 'wordsToPart', lines: 1 }, { why: 'noRepository' }])

    const read = readFactory(files) as Factory
    expect([read.unread, specChecked(read).found, acrossFiles(read, { notWhole: [], leftOut: [] }).found]).toEqual([[], 0, 0])
    const again = redrawn(files)
    expect([...again.shapes.keys()].sort()).toEqual(Object.values(doc.nodes).map(named).sort())
    expect(again.shapes.size).toBe(shapes)
    expect(again.shapes.get(`${FIELDS.runner.concept} cold shed`)).toEqual({ os: 'linux', arch: 'x86_64', dockerImage: 'registry.example/sky:7', registryCredentialSecretName: 'SHED_PULL', vcpus: '4', memoryGb: '16', computerUse: 'false' })
    expect(again.shapes.get(`${FIELDS.runner.concept} glass desk`)).toEqual({ os: 'macos', arch: 'aarch64', 'mac.version': '15', computerUse: 'true' })
    expect(again.shapes.get(`${FIELDS.webhook.concept} sky alert`)).toEqual({ authMode: 'signature', signatureScheme: 'standard-webhooks', secretName: 'ALERT_SIGNING', deliveryIdHeader: 'X-Delivery', enabled: 'true' })
    expect(again.shapes.get(`${FIELDS.configuration.concept} Hilltop watch`)).toMatchObject({ 'scorerDefaults.runner': 'cold shed' })
    expect(again.lines).toEqual(ends(doc, [...toParts, ...workflow]))
    expect(again.lines).toHaveLength(withWorkflow ? 7 : 4)
    expect(skillRead(parts['skills/star chart/SKILL.md'])).toEqual({ name: 'star chart', description: 'How a chart of the night is read: one row a star.', keys: ['name', 'description'], text: `${CHART_PROMPT}${LINE_BREAK}` })
    expect(skillRead(parts['workers/plate reader/skills/lens care/SKILL.md'])).toEqual({ name: 'lens care', description: 'When a lens is cleaned', keys: ['name', 'description'], text: `Wipe from the middle out.${LINE_BREAK}` })
  })

  it('writes a runner of Windows with no fact of another system, a webhook with its secret alone, and a skill with no prompt', () => {
    const files = texts(madeOf(drawing([card(), lead(), runner('long table', { os: 'windows' }), webhook('door bell'), skill('dome drill')])).files)
    expect(files['runners/long table.yaml']).toBe(text('platform:', '  os: windows'))
    expect(files['webhooks/door bell.yaml']).toBe(text('secretName: ALERT_SIGNING'))
    expect(files['skills/dome drill/SKILL.md']).toBe(text('---', 'name: dome drill', 'description: When the sky is clear', '---'))
  })

  it('writes a skill of all workers and a skill of one worker that bear one name, and a runner and a webhook that bear one', () => {
    const reader = hand('plate reader')
    const [all, own] = [skill('dome drill'), skill('dome drill')]
    const { files } = madeOf(drawing([card(), lead(), reader, all, own, runner('north'), webhook('north')], [line(reader, own)]))
    expect(files.map((file) => file.path).slice(3)).toEqual(['runners/north.yaml', 'webhooks/north.yaml', 'skills/dome drill/SKILL.md', 'workers/plate reader/skills/dome drill/SKILL.md'])
  })
})

function seeded(seed: number): (below: number) => number {
  let state = seed >>> 0
  return (below) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return Math.floor((state / 0x1_0000_0000) * below)
  }
}

const WORDS = ['sky-tools', 'tools 2', 'cold: 12', 'a #b', '- dash', '12', 'true', 'null', "it's", '"quoted"', '[x]', '{y}', '0.1', '&and', '*star', '!bang', '| bar', '> more', '---', '%', '@at', `caf${code(0xe9)}`]
const NAMES = ['shed', 'Glass desk', 'no. 2', 'x_y', 'SKILL.md', 'a.yaml', 'b.yml', '__proto__', 'constructor', 'runners', 'skills', 'worker.md', 'true', '12', `caf${code(0xe9)}`, 'x.', '-rf', '~', 'a b.md']
const PROMPTS = ['Look up.', `---${LINE_BREAK}name: other${LINE_BREAK}---${LINE_BREAK}after`, `first${LINE_BREAK}---${LINE_BREAK}second`, `key: value${LINE_BREAK}${LINE_BREAK}# a heading${LINE_BREAK}`, '--- ', `${LINE_BREAK}led by a line`, 'true']

/** A made drawing that the maker takes: a card, a foreman and workers with runners, webhooks and skills, lines to them, and lines that say no part. */
function seededDrawing(next: (below: number) => number): { doc: Drawing; written: EdgeItem[]; skills: Array<{ path: string; facts: Record<string, string> }> } {
  const word = (): string => WORDS[next(WORDS.length)]
  const some = <One>(of: readonly One[]): One => of[next(of.length)]
  const name = (nth: number): string => `${some(NAMES)} ${nth}`
  const hill = card({}, `Watch ${next(1000)}`)
  const staff = [lead(), ...Array.from({ length: next(4) }, (_, nth) => hand(name(nth)))]
  const runners = Array.from({ length: next(4) }, (_, nth) => {
    const os = some(['', 'linux', 'macos', 'windows'])
    const size: Record<string, string> = next(2) === 0 ? { vcpus: String(1 + next(999_999_999)), memoryGb: String(1 + next(64)) } : {}
    const system: Record<string, string> = os === '' || os === 'linux' ? { dockerImage: word(), ...(next(2) === 0 ? { registryCredentialSecretName: word() } : {}) } : os === 'macos' && next(2) === 0 ? { 'mac.version': word() } : {}
    return runner(name(nth), { ...(os === '' ? {} : { os }), ...(next(2) === 0 ? { arch: some(['x86_64', 'aarch64']) } : {}), ...system, ...size, ...(next(2) === 0 ? { computerUse: some(['true', 'false']) } : {}) })
  })
  const webhooks = Array.from({ length: next(3) }, (_, nth) => {
    const mode = some(['', 'token', 'url-token', 'signature'])
    return webhook(name(nth), { ...(mode === '' ? {} : { authMode: mode }), ...(mode === 'signature' ? { signatureScheme: word() } : {}), secretName: word(), ...(next(2) === 0 ? { deliveryIdHeader: word() } : {}), ...(next(2) === 0 ? { enabled: some(['true', 'false']) } : {}) })
  })
  const written: EdgeItem[] = []
  const said: EdgeItem[] = []
  const skills: Array<{ path: string; facts: Record<string, string> }> = []
  const skillShapes = Array.from({ length: next(4) }, (_, nth) => {
    const facts = { description: word(), ...(next(3) > 0 ? { prompt: some(PROMPTS) } : {}) }
    const one = skill(name(nth), facts)
    const owner = next(2) === 0 ? some(staff) : undefined
    if (owner !== undefined) written.push(line(owner, one, next(3) === 0 ? 'with words' : ''))
    skills.push({ path: `${owner === undefined ? '' : `workers/${owner.label}/`}skills/${one.label}/SKILL.md`, facts })
    return one
  })
  for (const from of [hill, ...staff]) if (runners.length > 0 && next(2) === 0) written.push(line(from, some(runners), next(3) === 0 ? 'with words' : ''))
  if (runners.length > 0 && next(3) === 0) said.push(line(some(runners), some(staff)))
  if (skillShapes.length > 0 && next(3) === 0) said.push(line(hill, some(skillShapes)), line(some(skillShapes), some(staff)))
  return { doc: drawing([hill, ...staff, ...runners, ...webhooks, ...skillShapes], [...said, ...written]), written, skills }
}

const FOLDER_OF: Partial<Record<Drawn, RegExp>> = { runner: /^runners\/[^/]+\.yaml$/, webhook: /^webhooks\/[^/]+\.yaml$/, skill: /^(?:workers\/[^/]+\/)?skills\/[^/]+\/SKILL\.md$/, foreman: /^workers\/[^/]+\/worker\.md$/, worker: /^workers\/[^/]+\/worker\.md$/ }

describe('the round trip of the parts loses nothing', () => {
  it('draws, of each of 200 seeded drawings, the same shapes with every fact of a runner and of a webhook and the same lines to the count, holds the two facts of a skill by its bytes, and makes no path outside the folder of its kind', () => {
    const next = seeded(9241)
    let files = 0
    let lines = 0
    for (let nth = 0; nth < 200; nth += 1) {
      const { doc, written, skills } = seededDrawing(next)
      const answer = madeOf(doc)
      const again = redrawn(answer.files)
      expect([...again.shapes.keys()].sort()).toEqual(Object.values(doc.nodes).map(named).sort())
      for (const node of Object.values(doc.nodes)) if (node.concept === FIELDS.runner.concept || node.concept === FIELDS.webhook.concept) expect(again.shapes.get(named(node))).toEqual(node.factory?.facts)
      expect(again.lines).toEqual(ends(doc, written))
      const said = Object.keys(doc.edges).length - written.length
      expect(answer.notWritten.flatMap((one) => (one.why === 'lines' ? [one.lines] : []))).toEqual(said === 0 ? [] : [said])
      const byPath = texts(answer.files)
      for (const { path, facts } of skills) expect(skillRead(byPath[path])).toMatchObject({ description: facts.description, keys: ['name', 'description'], text: facts.prompt === undefined ? '' : `${facts.prompt}${LINE_BREAK}` })
      const patterns = Object.values(doc.nodes).map((node) => Object.entries(FOLDER_OF).find(([kind]) => FIELDS[kind as Drawn].concept === node.concept)?.[1])
      for (const [at, file] of answer.files.entries()) {
        expect(isKeptPath(file.path), file.path).toBe(true)
        if (at > 0) expect(file.path).toMatch(/^(?:runners|webhooks|skills|workers)\//)
      }
      expect(answer.files.slice(1).filter((file) => !patterns.some((pattern) => pattern?.test(file.path)))).toEqual([])
      files += answer.files.length
      lines += written.length
    }
    expect([files, lines]).toEqual([FILES_OF_THE_SEED, LINES_OF_THE_SEED])
  })
})
const FILES_OF_THE_SEED = 1474
const LINES_OF_THE_SEED = 383

describe('each thing that is refused of a part bears the name of its shape', () => {
  const DIGITS = '7'
  const base = (...more: NodeItem[]): Drawing => drawing([card(), lead(), ...more])
  const spec = (shapeName: string, kind: string): unknown => ({ why: 'spec', shape: shapeName, finding: expect.objectContaining({ kind }) })

  it.each<[string, () => Drawing, unknown[]]>([
    ['a size that is no whole number', () => base(runner('shed', { ...LINUX, vcpus: '04', memoryGb: '1.5' })), [{ why: 'notWholeNumber', shape: 'shed', fact: 'vcpus' }, { why: 'notWholeNumber', shape: 'shed', fact: 'memoryGb' }]],
    ['a size of nought, below nought and with a power', () => base(runner('a', { ...LINUX, vcpus: '0', memoryGb: '-1' }), runner('b', { ...LINUX, vcpus: '1e3', memoryGb: '2' })), [{ why: 'notWholeNumber', shape: 'a', fact: 'vcpus' }, { why: 'notWholeNumber', shape: 'a', fact: 'memoryGb' }, { why: 'notWholeNumber', shape: 'b', fact: 'vcpus' }]],
    ['a size of ten digits and of 400', () => base(runner('shed', { ...LINUX, vcpus: DIGITS.repeat(10), memoryGb: DIGITS.repeat(400) })), [{ why: 'notWholeNumber', shape: 'shed', fact: 'vcpus' }, { why: 'notWholeNumber', shape: 'shed', fact: 'memoryGb' }]],
    ['a truth in capitals, and a word such as yes', () => base(runner('shed', { ...LINUX, computerUse: 'True' }), webhook('bell', { secretName: 'S', enabled: 'yes' })), [{ why: 'notTrueOrFalse', shape: 'shed', fact: 'computerUse' }, { why: 'notTrueOrFalse', shape: 'bell', fact: 'enabled' }]],
    ['a runner that says nothing, and one of Linux with no image', () => base(runner('a', {}), runner('b', { os: 'linux', arch: 'x86_64' })), [{ why: 'linuxNoImage', shape: 'a' }, { why: 'linuxNoImage', shape: 'b' }]],
    ['a runner of Linux with the version of a Mac', () => base(runner('shed', { ...LINUX, 'mac.version': '15' })), [{ why: 'factOfOtherSystem', shape: 'shed', fact: 'mac.version' }]],
    ['a runner of macOS with a fact of Linux', () => base(runner('desk', { os: 'macos', dockerImage: 'sky-tools' })), [{ why: 'factOfOtherSystem', shape: 'desk', fact: 'dockerImage' }]],
    ['a runner of Windows with facts of both', () => base(runner('table', { os: 'windows', registryCredentialSecretName: 'PULL', 'mac.version': '15' })), [{ why: 'factOfOtherSystem', shape: 'table', fact: 'registryCredentialSecretName' }, { why: 'factOfOtherSystem', shape: 'table', fact: 'mac.version' }]],
    ['a webhook that is signed and names no scheme', () => base(webhook('bell', { secretName: 'S', authMode: 'signature' })), [{ why: 'signatureNoScheme', shape: 'bell' }]],
    ['a webhook that names a scheme and is not signed', () => base(webhook('a', { secretName: 'S', signatureScheme: 'plain' }), webhook('b', { secretName: 'S', authMode: 'token', signatureScheme: 'plain' })), [{ why: 'schemeNoSignature', shape: 'a' }, { why: 'schemeNoSignature', shape: 'b' }]],
    ['a skill with no description, and one whose description is all blanks', () => base(skill('a', { prompt: 'Look up.' }), skill('b', { description: '  ' })), [{ why: 'skillNoDescription', shape: 'a' }, { why: 'skillNoDescription', shape: 'b' }]],
    ['a webhook with no secret: the check of the spec says it', () => base(webhook('bell', { authMode: 'token' })), [spec('bell', 'missingKey')]],
    ['a webhook that says nothing: the check of the spec says it', () => base(webhook('bell', {})), [spec('bell', 'missingKey')]],
    ['a way of signing that the spec does not know: the check of the spec says it', () => base(webhook('bell', { secretName: 'S', authMode: 'basic' })), [spec('bell', 'otherValue')]],
    ['a system and a chip that the spec does not know: the check of the spec says each', () => base(runner('shed', { os: 'Linux', arch: 'arm' })), [spec('shed', 'otherValue'), spec('shed', 'otherValue')]],
    ['a size in part: the check of the spec says it', () => base(runner('shed', { ...LINUX, vcpus: '4' })), [spec('shed', 'missingKey')]],
    ['a secret for an image and no image: the check of the spec says it', () => base(runner('shed', { registryCredentialSecretName: 'PULL' })), [spec('shed', 'missingKey')]],
    ['a worker whose line leads to a runner that the card names for its scorers and is not there', () => base(shape('configuration', 'Second', { 'scorerDefaults.runner': 'shed' })), [{ why: 'secondCard', shape: 'Second' }]],
  ])('%s', (_, doc, kept) => {
    expect(refusedOf(doc())).toEqual({ found: kept.length, kept })
  })

  it('refuses a second line to a runner by the shape that the lines leave, and a second line to a skill by the skill', () => {
    const [hill, night, reader, north, south, drill] = [card(), lead(), hand('plate reader'), runner('north'), runner('south'), skill('dome drill')]
    const doc = drawing([hill, night, reader, north, south, drill], [line(hill, north), line(hill, south), line(reader, north), line(reader, north), line(night, drill), line(reader, drill), line(night, south)])
    expect(refusedOf(doc)).toEqual({ found: 3, kept: [{ why: 'runnerLinesMany', shape: 'Hilltop watch' }, { why: 'runnerLinesMany', shape: 'plate reader' }, { why: 'skillWorkersMany', shape: 'dome drill' }] })
    const twice = drawing([hill, night, drill], [line(night, drill), line(night, drill)])
    expect(refusedOf(twice).kept).toEqual([{ why: 'skillWorkersMany', shape: 'dome drill' }])
  })

  it('counts a line that runs the other way, and a line from the card to a skill, as lines that are not written', () => {
    const [hill, night, north, drill] = [card(), lead(), runner('north'), skill('dome drill')]
    const { files, notWritten } = madeOf(drawing([hill, night, north, drill], [line(north, night), line(drill, night), line(hill, drill), line(north, drill)]))
    expect(notWritten).toEqual<HandNotWritten[]>([{ why: 'lines', lines: 4 }, { why: 'noRepository' }])
    expect(redrawn(files).lines).toEqual([])
  })

  it('keeps every new kind of one drawing in the fixed order', () => {
    const [hill, night, north, south] = [card(), lead(), runner('north', { ...LINUX, vcpus: 'four', memoryGb: '8', computerUse: 'on', 'mac.version': '15' }), runner('south', {})]
    const [signed, plain, drill] = [webhook('signed', { secretName: 'S', authMode: 'signature' }), webhook('plain', { secretName: 'S', signatureScheme: 'x' }), skill('dome drill', {})]
    const doc = drawing([drill, plain, signed, south, north, night, hill], [line(night, drill), line(night, drill), line(hill, north), line(hill, south)])
    expect(refusedOf(doc)).toEqual({
      found: 9,
      kept: [
        { why: 'runnerLinesMany', shape: 'Hilltop watch' },
        { why: 'notWholeNumber', shape: 'north', fact: 'vcpus' },
        { why: 'notTrueOrFalse', shape: 'north', fact: 'computerUse' },
        { why: 'linuxNoImage', shape: 'south' },
        { why: 'factOfOtherSystem', shape: 'north', fact: 'mac.version' },
        { why: 'signatureNoScheme', shape: 'signed' },
        { why: 'schemeNoSignature', shape: 'plain' },
        { why: 'skillNoDescription', shape: 'dome drill' },
        { why: 'skillWorkersMany', shape: 'dome drill' },
      ],
    })
  })
})

describe('a name of a stranger becomes a path under the folder of its kind, or is refused', () => {
  const KINDS = ['runner', 'webhook', 'skill', 'the worker of a skill'] as const
  /** A drawing with one part of the kind that bears the name; for the last kind a worker that bears it, with a skill of its own. */
  function withName(kind: (typeof KINDS)[number], name: string): Drawing {
    if (kind !== 'the worker of a skill') return drawing([card(), lead(), kind === 'runner' ? runner(name) : kind === 'webhook' ? webhook(name) : skill(name)])
    const [owner, drill] = [hand(name), skill('dome drill')]
    return drawing([card(), lead(), owner, drill], [line(owner, drill)])
  }
  /** What becomes of the drawing: the kinds of what is refused, or the paths that are made beside the card and the foreman. */
  function becomes(doc: Drawing): string[] {
    const answer = folderByHand(doc)
    if ('refused' in answer) return answer.refused.kept.map((one) => `${one.why}${one.why === 'nameOnNoDisk' ? ` ${one.disk}` : ''}`)
    for (const file of answer.files.slice(2)) {
      expect(isKeptPath(file.path), file.path).toBe(true)
      expect(file.path).toMatch(/^(?:runners|webhooks|skills|workers)\/[^/]/)
      expect(file.path.split('/').some((part) => part === '..' || part === '.' || part === '')).toBe(false)
    }
    expect([...redrawn(answer.files).shapes.keys()].sort()).toEqual(Object.values(doc.nodes).map(named).sort())
    return answer.files.slice(2).map((file) => file.path)
  }
  const LONG = 'n'.repeat(200)

  it.each<[string, string, string[]]>([
    ['no letter', '', ['nameEmpty']],
    ['blanks alone', '   ', ['nameEmpty']],
    ['a slash', 'a/b', ['nameWithSlash']],
    ['a slash that would climb', '../../up', ['nameWithSlash']],
    ['the mark of a path of Windows', `a${BACKSLASH}b`, ['nameNotKept']],
    ['a colon', 'c:d', ['nameNotKept']],
    ['a name led by a dot', '.hidden', ['nameNotKept']],
    ['two dots', '..', ['nameNotKept']],
    ['a name of 200 letters', LONG, ['nameNotKept']],
    ['a name of 10,000 letters', 'n'.repeat(10_000), ['nameNotDrawn']],
    ['a line break', `a${LINE_BREAK}b`, ['nameNotDrawn']],
    ['a mark that turns a line', `a${TURNS_THE_LINE}b`, ['nameNotDrawn']],
    ['a mark of no width', `a${NO_WIDTH}b`, ['nameNotDrawn']],
  ])('refuses %s, whatever the kind of the part', (_, name, refused) => {
    for (const kind of KINDS) expect(becomes(withName(kind, name)), kind).toEqual(refused)
  })

  it('writes or refuses, by the rule of a disk, a name that Windows keeps and a name that ends with a dot or a blank', () => {
    const table = Object.fromEntries(['con', 'nul', 'x.', 'x '].map((name) => [name, KINDS.map((kind) => becomes(withName(kind, name)).join(' | '))]))
    expect(table).toEqual(ON_A_DISK)
  })

  it('writes a name that is a file of the spec, a name with an ending, and a name that an object keeps for itself', () => {
    expect(becomes(withName('skill', 'SKILL.md'))).toEqual(['skills/SKILL.md/SKILL.md'])
    expect(becomes(withName('runner', 'north.yaml'))).toEqual(['runners/north.yaml.yaml'])
    expect(becomes(withName('webhook', 'bell.yml'))).toEqual(['webhooks/bell.yml.yaml'])
    for (const name of ['__proto__', 'constructor', 'toString']) {
      expect(becomes(withName('runner', name))).toEqual([`runners/${name}.yaml`])
      expect(becomes(withName('webhook', name))).toEqual([`webhooks/${name}.yaml`])
      expect(becomes(withName('skill', name))).toEqual([`skills/${name}/SKILL.md`])
      expect(becomes(withName('the worker of a skill', name))).toEqual([`workers/${name}/worker.md`, `workers/${name}/skills/dome drill/SKILL.md`])
    }
  })

  it('refuses two names that differ by capitals alone and two parts of one kind with one name, and writes a runner and a webhook with one', () => {
    expect(becomes(drawing([card(), lead(), runner('North'), runner('north')]))).toEqual(['nameOnNoDisk oneOnADisk'])
    expect(becomes(drawing([card(), lead(), webhook('bell'), webhook('bell')]))).toEqual(['nameOnNoDisk twice'])
    expect(becomes(drawing([card(), lead(), skill('drill'), skill('drill')]))).toEqual(['nameOnNoDisk twice'])
    expect(becomes(drawing([card(), lead(), runner('north'), webhook('north')]))).toEqual(['runners/north.yaml', 'webhooks/north.yaml'])
    const [reader, own, second] = [hand('plate reader'), skill('drill'), skill('drill')]
    expect(becomes(drawing([card(), lead(), reader, own, second], [line(reader, own), line(reader, second)]))).toEqual(['nameOnNoDisk twice'])
  })

  it('makes no path of a skill under a worker whose own name is refused', () => {
    const [owner, drill] = [hand('../up'), skill('x')]
    const answer = folderByHand(drawing([card(), lead(), owner, drill], [line(owner, drill)]))
    expect(answer).toEqual({ refused: { found: 1, kept: [{ why: 'nameWithSlash', shape: '../up' }] } })
  })
})
/** By the kinds runner, webhook, skill and the worker of a skill: a file of a runner and of a webhook ends in .yaml, so a dot before it ends no name. */
const ON_A_DISK = {
  con: ['nameOnNoDisk device', 'nameOnNoDisk device', 'nameOnNoDisk device', 'nameOnNoDisk device | nameOnNoDisk device'],
  nul: ['nameOnNoDisk device', 'nameOnNoDisk device', 'nameOnNoDisk device', 'nameOnNoDisk device | nameOnNoDisk device'],
  'x.': ['runners/x..yaml', 'webhooks/x..yaml', 'nameOnNoDisk ending', 'nameOnNoDisk ending | nameOnNoDisk ending'],
  'x ': ['nameNotDrawn', 'nameNotDrawn', 'nameNotDrawn', 'nameNotDrawn'],
}

describe('a value of a stranger never leaves its place in a file', () => {
  const KEY = `${'AKIA'}${'QRSTUVWXYZABCDEF'}`

  it.each<[string, () => NodeItem, string]>([
    ['a secretName', () => webhook('bell', { secretName: KEY }), 'bell'],
    ['a dockerImage', () => runner('shed', { dockerImage: KEY }), 'shed'],
    ['the prompt of a skill', () => skill('drill', { description: 'When the sky is clear', prompt: `Look up.${LINE_BREAK}${KEY}` }), 'drill'],
  ])('refuses %s that looks like a key of a cloud, with the shape named and the value nowhere in the answer', (_, part, name) => {
    const refused = refusedOf(drawing([card(), lead(), part()]))
    expect(refused).toEqual({ found: 1, kept: [{ why: 'looksSecret', shape: name, looks: expect.any(String) as never }] })
    for (const answer of [JSON.stringify(refused), handRefusedLines(refused, 'superglass').join(LINE_BREAK), JSON.stringify(handRefusedAnswer(refused, 'superglass'))]) expect(answer).not.toContain(KEY)
  })

  it('refuses a mark that is not seen in a fact and in the prompt of a skill, and a description on two lines', () => {
    const doc = drawing([card(), lead(), webhook('bell', { secretName: `S${NO_WIDTH}` }), skill('a', { description: 'd', prompt: `turn${TURNS_THE_LINE}ed` }), skill('b', { description: `one${LINE_BREAK}two` })])
    expect(refusedOf(doc).kept).toEqual([
      { why: 'valueNotDrawn', shape: 'bell', fact: 'secretName' },
      { why: 'valueNotDrawn', shape: 'a', fact: 'prompt' },
      { why: 'valueNotDrawn', shape: 'b', fact: 'description' },
    ])
  })

  it('refuses a prompt of a skill past the bound of a file', () => {
    expect(refusedOf(drawing([card(), lead(), skill('drill', { description: 'd', prompt: 'p'.repeat(FACTORY_FOLDER_LIMITS.fileBytes) })])).kept).toEqual([{ why: 'tooLarge', shape: 'drill' }])
  })

  it.each([`---${LINE_BREAK}name: other${LINE_BREAK}---`, `Look up.${LINE_BREAK}---${LINE_BREAK}description: other`, '---', `--- ${LINE_BREAK}`, `${LINE_BREAK}${LINE_BREAK}`])('reads the prompt %j back as the one text that was typed: it never closes the settings and never becomes a key', (prompt) => {
    const { files } = madeOf(drawing([card(), lead(), skill('drill', { description: 'When the sky is clear', prompt: `${prompt}x` })]))
    expect(skillRead(texts(files)['skills/drill/SKILL.md'])).toEqual({ name: 'drill', description: 'When the sky is clear', keys: ['name', 'description'], text: `${prompt}x${LINE_BREAK}` })
  })

  it.each(['a: b', 'name: other', '# not a note', 'd #e', '---', '- item', '"quoted" and \'more\'', '{ x: 1 }', 'true', '12', '|', '>-'])('reads the description %j back as the one text that was typed', (description) => {
    const { files } = madeOf(drawing([card(), lead(), skill('drill', { description })]))
    expect(skillRead(texts(files)['skills/drill/SKILL.md'])).toEqual({ name: 'drill', description, keys: ['name', 'description'], text: '' })
  })

  it('judges the form of a fact: a word, a text, a whole number and a truth', () => {
    expect(['4', '1', '999999999'].map((says) => formRefused('wholeNumber', says))).toEqual([undefined, undefined, undefined])
    expect(['', '0', '04', '4.0', '+4', ' 4', '4 ', `4${LINE_BREAK}`, '1000000000'].map((says) => formRefused('wholeNumber', says))).toEqual(Array.from({ length: 9 }, () => 'notWholeNumber'))
    expect(['true', 'false', 'True', 'FALSE', 'yes', '1', ' true', `true${LINE_BREAK}`].map((says) => formRefused('truth', says))).toEqual([undefined, undefined, ...Array.from({ length: 6 }, () => 'notTrueOrFalse')])
    expect([`two${LINE_BREAK}lines`, `no${NO_WIDTH}width`].map((says) => [formRefused('text', says), formRefused('word', says)])).toEqual([[undefined, 'valueNotDrawn'], ['valueNotDrawn', 'valueNotDrawn']])
  })
})

describe('the work grows with the count of the shapes and of the lines', () => {
  /** A card and a foreman beside so many parts, each shape counting how often its name is asked. */
  function counting(parts: NodeItem[]): { doc: Drawing; asked: Map<string, number> } {
    const asked = new Map<string, number>()
    const counted = (node: NodeItem): NodeItem => {
      const name = node.label
      return Object.defineProperty({ ...node }, 'label', {
        enumerable: true,
        get: () => {
          asked.set(node.id, (asked.get(node.id) ?? 0) + 1)
          return name
        },
      })
    }
    return { doc: drawing([card(), lead(), ...parts].map(counted)), asked }
  }
  const model = { runner: runner('model', { os: 'windows' }), webhook: webhook('model'), skill: skill('model') }
  const many = (count: number): NodeItem[] => Array.from({ length: count }, (_, nth) => ({ ...model[(['runner', 'webhook', 'skill'] as const)[nth % 3]], id: `part-${nth}`, label: `part ${nth}` }))

  it('makes the 400 files of the bound of 398 parts and asks each name once', () => {
    const { doc, asked } = counting(many(FACTORY_FOLDER_LIMITS.files - 2))
    expect(madeOf(doc).files).toHaveLength(FACTORY_FOLDER_LIMITS.files)
    expect([asked.size, [...asked.values()].filter((times) => times !== 1)]).toEqual([FACTORY_FOLDER_LIMITS.files, []])
  })

  it('refuses 399 parts, and a card and a foreman with 399 skills, before a name is read', () => {
    const { doc, asked } = counting(many(FACTORY_FOLDER_LIMITS.files - 1))
    expect(refusedOf(doc)).toEqual({ found: 1, kept: [{ why: 'tooManyShapes', shapes: 401 }] })
    const skills = counting(Array.from({ length: 399 }, (_, nth) => ({ ...model.skill, id: `skill-${nth}` })))
    expect(refusedOf(skills.doc)).toEqual({ found: 1, kept: [{ why: 'tooManyShapes', shapes: 401 }] })
    expect(asked.size + skills.asked.size).toBe(0)
  })

  it('counts the lines to runners and to skills against the lines of a drawing of the folder, each line read once', () => {
    const [hill, night, north, drill] = [card(), lead(), runner('north'), skill('dome drill')]
    const read = new Map<string, number>()
    const lines = Array.from({ length: FACTORY_DRAWING_LIMITS.lines + 1 }, (_, nth) => {
      const one = nth % 2 === 0 ? line(night, north) : line(night, drill)
      const source = one.source
      return Object.defineProperty({ ...one }, 'source', {
        enumerable: true,
        get: () => {
          read.set(one.id, (read.get(one.id) ?? 0) + 1)
          return source
        },
      })
    })
    expect(refusedOf(drawing([hill, night, north, drill], lines)).kept).toEqual([{ why: 'runnerLinesMany', shape: 'night lead' }, { why: 'skillWorkersMany', shape: 'dome drill' }, { why: 'tooManyLines', lines: 601, most: 600 }])
    expect([read.size, [...read.values()].filter((times) => times !== 1)]).toEqual([601, []])
    expect(workflowByHand({ starts: [], stages: [], gates: [], ends: [], foreman: undefined, workers: [], lines: [] }, 5, 6).refused).toEqual([{ why: 'tooManyLines', lines: 6, most: 5 }])
    expect(workflowByHand({ starts: [], stages: [], gates: [], ends: [], foreman: undefined, workers: [], lines: [] }, 5, 5).refused).toEqual([])
  })

  it('reads a line with no end, a line of nothing and a line to a shape that is not there as lines that say no part', () => {
    const [hill, night, north] = [card(), lead(), runner('north')].map((node) => ({ name: node.label, node }))
    const said = partLines({ card: hill, workers: [night], runners: [north], skills: [], lines: [null, undefined, {}, { source: null, target: { nodeId: north.node.id } }, { source: { nodeId: 'gone' }, target: { nodeId: north.node.id } }, { source: { nodeId: hill.node.id }, target: { nodeId: north.node.id }, label: 7 }] })
    expect([said.rest.length, said.written, said.withWords, said.refused, said.runnerOf.get(hill)]).toEqual([5, 1, 0, [], 'north'])
  })
})
