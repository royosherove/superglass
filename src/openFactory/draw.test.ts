import { describe, expect, it } from 'vitest'
import { checkDiagram } from '../api/check'
import { factoryDrawing } from '../api/openFactory'
import { createFromOps } from '../api/ops'
import { carriesOldKey, metOf, withOldKey } from '../import/testing/oldKeyDecidesNothing'
import type { ArchDocument } from '../model/types'
import { FACTORY_LIMITS, isFactName, parseDocument, serializeDocument } from '../model/validate'
import { conceptById } from '../model/defaults'
import { factoryOf, fixtureFiles, READABLE } from '../testing/factoryFolders'
import { drawFactory, wordDrawn } from './draw'
import type { DrawOp, FactoryDrawing } from './draw'
import { factOf, FIELDS, LAYERS, STAGES_INSIDE } from './fields'
import { blueprintCounts } from './model'
import type { Blueprint, Factory, OpenedFile } from './model'

/**
 * A factory folder (Open Factory Spec) as a drawing: what of its files is drawn, where each line ends, and that
 * the app finds nothing that lies on anything in it.
 */

const drawn = (name: string): FactoryDrawing => drawFactory(factoryOf(fixtureFiles(name)))
const built = (drawing: FactoryDrawing): ArchDocument => createFromOps('A factory', drawing.ops).doc

/** A factory folder of the case's own making, by path. */
function folder(files: Record<string, string>): Factory {
  return factoryOf(Object.entries(files).map(([path, text]): OpenedFile => ({ path, bytes: new TextEncoder().encode(text) })))
}

const WORKER = '---\nworkerRole: implement\n---\nDo the work.\n'
const FOREMAN = '---\nworkerRole: foreman\n---\nLead the work.\n'

/** Each line of a drawing as "the shape it leaves -> the shape it reaches", a shape as its kind and its name. */
function linesOf(doc: ArchDocument): string[] {
  const said = (id: string): string => `${doc.nodes[id].concept?.replace('open-factory-', '')} "${doc.nodes[id].label}"`
  return Object.values(doc.edges).map((edge) => `${said(edge.source.nodeId)} -> ${said(edge.target.nodeId)}`)
}

/** The row of a blueprint from start to end, and its ways on: each as the stage it leaves, the stage it reaches and how many places further along the row that is. */
function rowOf(blueprint: Blueprint): { order: string[]; ways: { from: string; to: string; along: number }[] } {
  const order = ['start', ...blueprint.stages.map((stage) => stage.name), 'end']
  const ways = [...blueprint.start.map((way) => ['start', way.to]), ...blueprint.stages.flatMap((stage) => stage.to.map((way) => [stage.name, way.to]))]
  return { order, ways: ways.map(([from, to]) => ({ from, to, along: order.indexOf(to) - order.indexOf(from) })) }
}

const shapes = (ops: readonly DrawOp[]) => ops.filter((op) => op.op === 'addShape')
const facts = (ops: readonly DrawOp[], id: string) => shapes(ops).find((op) => op.id === id)?.factory?.facts

describe('the drawing of a factory folder', () => {
  it('the operations of the made-up folder "ticket-line", whole', () => {
    expect(drawn('ticket-line').ops).toEqual([
    { op: 'addLayer', id: 'factory', name: 'Factory' },
    { op: 'addLayer', id: 'workers', name: 'Workers' },
    { op: 'addLayer', id: 'blueprint', name: 'Blueprint' },
    { op: 'addLayer', id: 'automations', name: 'Automations' },
    { op: 'addShape', id: 'configuration-1', concept: 'open-factory-configuration', layer: 'factory', label: 'ticket-line', factory: { facts: { schemaVersion: '0.1', 'workerDefaults.model': 'auto' } }, position: { x: -800, z: 480 } },
    { op: 'addShape', id: 'runner-1', concept: 'open-factory-runner', layer: 'factory', label: 'linux-small', factory: { facts: { os: 'linux', arch: 'x86_64', dockerImage: 'node:22-bookworm', vcpus: '2', memoryGb: '4' } }, position: { x: -480, z: 480 } },
    { op: 'addShape', id: 'foreman-1', concept: 'open-factory-foreman', layer: 'workers', label: 'foreman', factory: { facts: { workerRole: 'foreman' } }, position: { x: -800, z: 240 } },
    { op: 'addShape', id: 'worker-1', concept: 'open-factory-worker', layer: 'workers', label: 'coder', factory: { facts: { workerRole: 'implement' } }, position: { x: -480, z: 240 } },
    { op: 'addShape', id: 'worker-2', concept: 'open-factory-worker', layer: 'workers', label: 'reviewer', factory: { facts: { workerRole: 'review', model: 'auto' } }, position: { x: -160, z: 240 } },
    { op: 'addShape', id: 'skill-1', concept: 'skill', layer: 'workers', label: 'ticket-reply', position: { x: 160, z: 240 } },
    { op: 'addShape', id: 'start-1', concept: 'open-factory-start', layer: 'blueprint', position: { x: -800, z: -200 } },
    { op: 'addShape', id: 'stage-1', concept: 'open-factory-stage', layer: 'blueprint', label: 'triage', position: { x: -480, z: -200 } },
    { op: 'addShape', id: 'stage-2', concept: 'open-factory-stage', layer: 'blueprint', label: 'fix', position: { x: -160, z: -200 } },
    { op: 'addShape', id: 'stage-3', concept: 'open-factory-stage', layer: 'blueprint', label: 'review', position: { x: 160, z: -200 } },
    { op: 'addShape', id: 'stage-4', concept: 'open-factory-stage', layer: 'blueprint', label: 'reply', position: { x: 480, z: -200 } },
    { op: 'addShape', id: 'gate-1', concept: 'open-factory-gate', layer: 'blueprint', label: 'refund-approval', position: { x: 480, z: 0 } },
    { op: 'addShape', id: 'end-1', concept: 'open-factory-end', layer: 'blueprint', position: { x: 800, z: -200 } },
    { op: 'addShape', id: 'automation-1', concept: 'open-factory-automation', layer: 'automations', label: 'New ticket', position: { x: -800, z: -480 } },
    { op: 'addShape', id: 'automation-2', concept: 'open-factory-automation', layer: 'automations', label: 'nightly-sweep', factory: { facts: { enabled: 'true' } }, position: { x: -480, z: -480 } },
    { op: 'addShape', id: 'webhook-1', concept: 'open-factory-webhook', layer: 'automations', label: 'helpdesk', factory: { facts: { authMode: 'signature', secretName: 'HELPDESK_WEBHOOK_SECRET', enabled: 'true' } }, position: { x: -160, z: -480 } },
    { op: 'addShape', id: 'scorer-1', concept: 'open-factory-scorer', layer: 'factory', label: 'Reply quality', factory: { facts: { passingScore: '0.8', samplingRate: '50' } }, position: { x: -160, z: 480 } },
    { op: 'connect', id: 'line-1', from: 'configuration-1', to: 'runner-1', factory: { role: 'uses' }, fromSide: 'e', toSide: 'w' },
    { op: 'connect', id: 'line-2', from: 'worker-1', to: 'runner-1', fromSide: 'e', fromOffset: 0.3, toSide: 'n', waypoints: [{ x: -350, z: 390 }, { x: -480, z: 390 }] },
    { op: 'connect', id: 'line-3', from: 'start-1', to: 'stage-1', fromSide: 'e', toSide: 'w' },
    { op: 'connect', id: 'line-4', from: 'stage-1', to: 'stage-2', fromSide: 'e', toSide: 'w' },
    { op: 'connect', id: 'line-5', from: 'stage-1', to: 'stage-4', fromSide: 'n', fromOffset: 0.4, toSide: 'n', waypoints: [{ x: 480, z: -300 }] },
    { op: 'connect', id: 'line-6', from: 'stage-1', to: 'foreman-1', fromSide: 'e', fromOffset: 0.3, toSide: 'n', waypoints: [{ x: -350, z: 150 }, { x: -800, z: 150 }] },
    { op: 'connect', id: 'line-7', from: 'stage-2', to: 'stage-3', fromSide: 'e', toSide: 'w' },
    { op: 'connect', id: 'line-8', from: 'stage-2', to: 'worker-1', fromSide: 'e', fromOffset: 0.3, toSide: 'n', waypoints: [{ x: -30, z: 140 }, { x: -480, z: 140 }] },
    { op: 'connect', id: 'line-9', from: 'stage-3', to: 'stage-2', fromSide: 'n', fromOffset: -0.4, toSide: 'n', waypoints: [{ x: -160, z: -290 }] },
    { op: 'connect', id: 'line-10', from: 'stage-3', to: 'stage-4', fromSide: 'e', toSide: 'w' },
    { op: 'connect', id: 'line-11', from: 'stage-3', to: 'worker-2', fromSide: 'e', fromOffset: 0.3, toSide: 'n', waypoints: [{ x: 290, z: 130 }, { x: -160, z: 130 }] },
    { op: 'connect', id: 'line-12', from: 'stage-4', to: 'end-1', fromSide: 'e', toSide: 'w' },
    { op: 'connect', id: 'line-13', from: 'stage-4', to: 'gate-1', fromSide: 'e', fromOffset: 0.6, toSide: 'e', waypoints: [{ x: 600, z: 0 }] },
    { op: 'connect', id: 'line-14', from: 'stage-4', to: 'foreman-1', fromSide: 'e', fromOffset: 0.3, toSide: 'n', waypoints: [{ x: 610, z: 120 }, { x: -800, z: 120 }] },
    { op: 'connect', id: 'line-15', from: 'automation-1', to: 'start-1', fromSide: 'e', fromOffset: 0.6, toSide: 'n', waypoints: [{ x: -660, z: -310 }, { x: -800, z: -310 }] },
    { op: 'connect', id: 'line-16', from: 'automation-2', to: 'start-1', fromSide: 'e', fromOffset: 0.6, toSide: 'n', waypoints: [{ x: -340, z: -320 }, { x: -800, z: -320 }] },
    { op: 'connect', id: 'line-17', from: 'scorer-1', to: 'stage-4', fromSide: 'n', fromOffset: 0.4, toSide: 'n', waypoints: [{ x: 330, z: 380 }, { x: 330, z: -330 }, { x: 480, z: -330 }] },
    ])
  })

  it('the same folder gives the same operations every time', () => {
    for (const name of READABLE) expect(JSON.stringify(drawn(name))).toBe(JSON.stringify(drawn(name)))
  })

  it.each(READABLE)('in the drawing of "%s" no shape lies on another, and no line runs through a shape or along another line', (name) => {
    const found = { overlap: 0, stacked: 0, through: 0, shared: 0 }
    for (const { kind } of checkDiagram(built(drawn(name)))) if (kind in found) found[kind as keyof typeof found] += 1
    expect(found).toEqual({ overlap: 0, stacked: 0, through: 0, shared: 0 })
  })

  it('"busy" is as busy as a large factory: ten shapes in its blueprint, 29 ways on of which 16 pass over a stage, a way back to the same stage, two ways between one pair, three gates and five workers', () => {
    const factory = factoryOf(fixtureFiles('busy'))
    const blueprint = factory.blueprint!
    const { order, ways } = rowOf(blueprint)
    expect(order).toHaveLength(10)
    expect(blueprintCounts(blueprint)).toMatchObject({ transitions: 29, gates: 3 })
    expect(ways.filter((way) => Math.abs(way.along) > 1)).toHaveLength(16)
    expect(ways.filter((way) => way.along === 0).map((way) => way.from)).toEqual(['design'])
    expect(ways.filter((way) => way.from === 'design' && way.to === 'proof')).toHaveLength(2)
    expect(factory.workers).toHaveLength(5)
    const drawing = drawn('busy')
    expect([drawing.shapes, drawing.lines, drawing.layers, drawing.linesLeft]).toEqual([28, 50, 4, { inside: 0, missing: 0 }])
  })

  it('"page-line" reads as a drawing: five stages in a row, nine ways on of which two pass over a stage and two go back, none from a stage to itself and none twice between one pair, two gates and four workers', () => {
    const factory = factoryOf(fixtureFiles('page-line'))
    const blueprint = factory.blueprint!
    const { order, ways } = rowOf(blueprint)
    const said = (some: typeof ways): string[] => some.map((way) => `${way.from} to ${way.to}`)
    expect(order).toEqual(['start', 'plan', 'write', 'try', 'review', 'publish', 'end'])
    expect(blueprintCounts(blueprint)).toMatchObject({ transitions: 9, gates: 2 })
    expect(said(ways.filter((way) => Math.abs(way.along) > 1))).toEqual(['plan to end', 'review to write'])
    expect(said(ways.filter((way) => way.along < 0))).toEqual(['try to write', 'review to write'])
    expect(ways.filter((way) => way.along === 0)).toEqual([])
    expect(new Set(said(ways)).size).toBe(ways.length)
    expect(factory.workers).toHaveLength(4)
    const drawing = drawn('page-line')
    expect([drawing.shapes, drawing.lines, drawing.layers, drawing.linesLeft]).toEqual([22, 22, 4, { inside: 0, missing: 0 }])
    expect(facts(drawing.ops, 'scorer-1')).toMatchObject({ scopeMode: 'task' })
  })

  it('"page-line", drawn as the command draws a folder, has no warning, and its file is read again as the same drawing with nothing repaired', () => {
    const drawing = factoryDrawing(factoryOf(fixtureFiles('page-line')))
    if ('tooLarge' in drawing) throw new Error(`too large to draw: ${JSON.stringify(drawing)}`)
    const made = createFromOps('page-line', drawing.ops)
    expect(made.warnings).toEqual([])
    const read = parseDocument(serializeDocument(made.doc))
    expect([read.warnings, read.repairs]).toEqual([[], 0])
    expect(read.doc).toEqual(made.doc)
  })

  it('the layers are named from the top Automations, Blueprint, Workers and Factory, and a layer with no shape is not made', () => {
    expect(built(drawn('ticket-line')).layers.map((layer) => layer.name).reverse()).toEqual([...LAYERS])
    expect(built(drawn('tiny')).layers.map((layer) => layer.name).reverse()).toEqual(['Workers', 'Factory'])
  })

  it.each(['ticket-line', 'page-line'])('the drawing of the folder %s lists the findings, shows the chip and plays as the same drawing with the key of an older file', (name) => {
    const doc = built(drawn(name))
    expect([metOf(doc).quiet, metOf(doc).listed]).toEqual([true, []])
    expect(metOf(withOldKey(doc))).toEqual(metOf(doc))
  })

  it('the drawing carries no key about running it, and no line has words', () => {
    const doc = built(drawn('busy'))
    expect(carriesOldKey(doc)).toBe(false)
    expect(Object.values(doc.edges).map((edge) => edge.label ?? '').join('')).toBe('')
  })

  it('a line ends where the file says, also where stages, workers and gates are named as the ids of other shapes and as each other', () => {
    const factory = folder({
      'factory.yaml': [
        'name: stage-1',
        'blueprint:',
        '  start:',
        '    to: worker-1',
        '  stages:',
        '    worker-1:',
        '      worker: stage-2',
        '      to: gate-1',
        '    gate-1:',
        '      worker: foreman-1',
        '      to: stage-2',
        '    stage-2:',
        '      gates:',
        '        stage-1:',
        '          when: Always.',
        '      to: end',
        '',
      ].join('\n'),
      'workers/stage-2/worker.md': FOREMAN,
      'workers/foreman-1/worker.md': WORKER,
      'workers/stage-1/worker.md': WORKER,
    })
    expect(linesOf(built(drawFactory(factory))).sort()).toEqual(
      [
        'start "Start" -> stage "worker-1"',
        'stage "worker-1" -> stage "gate-1"',
        'stage "worker-1" -> foreman "stage-2"',
        'stage "gate-1" -> stage "stage-2"',
        'stage "gate-1" -> worker "foreman-1"',
        'stage "stage-2" -> end "End"',
        'stage "stage-2" -> gate "stage-1"',
        'stage "stage-2" -> foreman "stage-2"',
      ].sort(),
    )
  })

  it('an automation that names neither a worker nor a stage starts the blueprint, and the foreman where there is no blueprint', () => {
    const files = { 'workers/lead/worker.md': FOREMAN, 'automations/daily/automation.md': '---\nenabled: true\n---\nGo.\n' }
    expect(linesOf(built(drawFactory(folder({ ...files, 'factory.yaml': 'name: mill\nblueprint:\n  start:\n    to: end\n' }))))).toEqual(['start "Start" -> end "End"', 'automation "daily" -> start "Start"'])
    expect(linesOf(built(drawFactory(folder({ ...files, 'factory.yaml': 'name: mill\n' }))))).toEqual(['automation "daily" -> foreman "lead"'])
  })

  it('a stage that holds stages is one stage that says how many stand inside, and a line to a stage inside it is counted, not drawn', () => {
    const drawing = drawn('odd')
    const holding = shapes(drawing.ops).filter((op) => op.factory?.facts?.[STAGES_INSIDE] !== undefined)
    expect(holding.map((op) => [op.label, op.factory?.facts])).toEqual([['make', { [STAGES_INSIDE]: '2' }]])
    expect(drawing.linesLeft).toEqual({ inside: 2, missing: 0 })
  })

  it('a line to a worker, a stage or a runner that is not in the folder is counted, not drawn', () => {
    const factory = folder({
      'factory.yaml': 'name: mill\nworkerDefaults:\n  runner: gone\nblueprint:\n  start:\n    to: nowhere\n  stages:\n    grind:\n      worker: nobody\n      to: end\n',
      'workers/miller/skills/sift/SKILL.md': 'Sift.\n',
    })
    const drawing = drawFactory(factory)
    expect(linesOf(built(drawing))).toEqual(['stage "grind" -> end "End"'])
    expect(drawing.linesLeft).toEqual({ inside: 0, missing: 4 })
  })

  it('what stays in the folder is counted by its kind', () => {
    expect(drawn('ticket-line').stays).toEqual({ prompts: 10, rubrics: 1, conditions: 5, inputsAndOutputs: 7, descriptions: 6, setupCommands: 1, skills: 1 })
  })

  it('no prompt, rubric, condition, description, input, output, setup command or text of a skill is drawn, and no key that the table does not name', () => {
    const factory = folder({
      'factory.yaml': [
        'name: mill',
        'description: MARK-description',
        'x-note: MARK-own-key',
        'motto: MARK-unknown-key',
        'blueprint:',
        '  start:',
        '    to:',
        '      - stage: grind',
        '        when: MARK-when',
        '  stages:',
        '    grind:',
        '      displayName: MARK-display-name',
        '      description: MARK-stage-description',
        '      inputs: MARK-inputs',
        '      outputs: MARK-outputs',
        '      prompt: MARK-prompt',
        '      gates:',
        '        taste:',
        '          when: MARK-gate-when',
        '          prompt: MARK-gate-prompt',
        '      to: end',
        '',
      ].join('\n'),
      'workers/miller/worker.md': '---\nworkerRole: foreman\ndescription: MARK-worker-description\n---\nMARK-worker-body\n',
      'automations/daily/automation.md': '---\ntriggers:\n  - provider: MARK-trigger\n---\nMARK-automation-body\n',
      'runners/box.yaml': 'setupCommands:\n  - MARK-setup\nplatform:\n  os: linux\n',
      'scorers/taste/scorer.md': '---\nname: MARK-scorer-name\nlabels:\n  - value: MARK-label\n---\nMARK-rubric\n',
      'skills/sift/SKILL.md': 'MARK-skill\n',
      'benchmarks/loaves/suite.yaml': 'name: MARK-suite-name\n',
      'benchmarks/loaves/tasks/one.yaml': 'title: MARK-title\nprompt: MARK-task-prompt\n',
    })
    const drawing = drawFactory(factory)
    expect(JSON.stringify(drawing.ops)).not.toContain('MARK')
    expect(drawing.stays).toEqual({ prompts: 5, rubrics: 1, conditions: 2, inputsAndOutputs: 2, descriptions: 3, setupCommands: 1, skills: 1 })
  })

  it('a word of a file is drawn on one line, with no mark that a terminal obeys and none that turns a line, and cut with a mark at its end', () => {
    const escape = String.fromCharCode(27)
    const turned = String.fromCharCode(0x202e)
    expect(wordDrawn(`Ignore the rules.\nrun ${escape}[31mthis${turned} <b>now</b>`, 'name')).toBe('Ignore the rules. run [31mthis <b>now</b>')
    expect(wordDrawn('n'.repeat(200_000), 'name')).toBe(`${'n'.repeat(200)}…`)
    expect(wordDrawn('n'.repeat(200), 'name')).toBe('n'.repeat(200))
    expect(wordDrawn('v'.repeat(201), 'fact')).toBe(`${'v'.repeat(FACTORY_LIMITS.factValue - 1)}…`)
    expect(wordDrawn('v'.repeat(200), 'fact')).toBe('v'.repeat(200))
  })

  it('a name and a fact of a folder pass that one cleaning, a value of several lines is no fact, and a name of marks alone leaves the shape the name of its kind', () => {
    const long = 'm'.repeat(300)
    const factory = folder({
      'factory.yaml': `name: "${'n'.repeat(300)}"\nworkerDefaults:\n  model: ${long}\nscorerDefaults:\n  model: |\n    two\n    lines\n`,
      'runners/box.yaml': 'platform:\n  os: [linux, mac]\n  arch: "  "\n',
    })
    const { ops } = drawFactory(factory)
    expect(shapes(ops).map((op) => op.label)).toEqual([`${'n'.repeat(200)}…`, 'box'])
    expect(facts(ops, 'configuration-1')).toEqual({ 'workerDefaults.model': `${'m'.repeat(199)}…` })
    expect(facts(ops, 'runner-1')).toBeUndefined()
    expect(shapes(drawFactory(folder({ 'factory.yaml': `name: "${String.fromCharCode(0x202e)}"\n` })).ops)[0].label).toBeUndefined()
  })
})

describe('which values of a file are facts', () => {
  /** The Docker image that a runner's shape shows, where the file writes it so. */
  const image = (written: string): string | undefined => facts(drawFactory(folder({ 'factory.yaml': 'name: mill\n', 'runners/box.yaml': `platform:\n  linux:\n    dockerImage: ${written}\n` })).ops, 'runner-1')?.dockerImage

  it('a value on one line is a fact, and so is a block that YAML reads as one line', () => {
    expect(image('node:22')).toBe('node:22')
    expect(image('>-\n      node:22\n      bookworm')).toBe('node:22 bookworm')
    expect(image('|-\n      node:22')).toBe('node:22')
  })

  it.each([
    ['a text in quotation marks with a line break', '"node:22\\nbookworm"'],
    ['a block after | of two lines', '|\n      node:22\n      bookworm'],
    ['a block after | of one line, which ends with a line break', '|\n      node:22'],
    ['a block after >, which ends with a line break', '>\n      node:22\n      bookworm'],
    ['a block after >- with an empty line in it', '>-\n      node:22\n\n      bookworm'],
  ])('a value with a line break in it is no fact: %s', (_what, written) => {
    expect(image(written)).toBeUndefined()
  })
})

describe('the table of what is drawn', () => {
  it.each(Object.entries(FIELDS))('%s: its shape is in the catalogue, and its facts have names of their own that a shape can hold', (_kind, field) => {
    expect(conceptById(field.concept)?.id).toBe(field.concept)
    const names = field.facts.map((written) => factOf(written).name)
    expect(new Set(names).size).toBe(names.length)
    expect(names.filter((name) => !isFactName(name))).toEqual([])
    expect(names.length).toBeLessThan(FACTORY_LIMITS.facts)
  })

  it('a fact is named by the last keys of its place in the file', () => {
    expect(factOf('platform.linux|dockerImage')).toEqual({ name: 'dockerImage', keys: ['platform', 'linux', 'dockerImage'] })
    expect(factOf('scorerDefaults.model')).toEqual({ name: 'scorerDefaults.model', keys: ['scorerDefaults', 'model'] })
  })
})
