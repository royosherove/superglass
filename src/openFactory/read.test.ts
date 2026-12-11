import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { blueprintCounts, isForeman } from './model'
import type { Factory, OpenedFile } from './model'
import { readFactory } from './read'
import type { FileRefused } from './model'
import { placeOf } from './tree'

/**
 * What the files of a factory folder say. A case makes its files from texts, or takes those of a made-up
 * folder beside this file that the spec names: a test may open them, the app's own door is the command line's.
 */

const FIXTURES = fileURLToPath(new URL('./fixtures', import.meta.url))
const file = (at: string, text: string): OpenedFile => ({ path: at, bytes: new TextEncoder().encode(text) })
const FACTORY = file('factory.yaml', 'name: mill\n')

/** The files of a made-up folder that the spec names, by path. */
function fixture(name: string, at = ''): OpenedFile[] {
  return readdirSync(path.join(FIXTURES, name, at), { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((entry): OpenedFile[] => {
      const here = at === '' ? entry.name : `${at}/${entry.name}`
      if (entry.isDirectory()) return fixture(name, here)
      return placeOf(here) === null ? [] : [{ path: here, bytes: readFileSync(path.join(FIXTURES, name, here)) }]
    })
}

/** The files as a factory; it fails the case where they are refused. */
function read(files: readonly OpenedFile[]): Factory {
  const factory = readFactory(files)
  if ('refused' in factory) throw new Error(`refused: ${JSON.stringify(factory)}`)
  return factory
}

const refused = (files: readonly OpenedFile[]): FileRefused | null => {
  const factory = readFactory(files)
  return 'refused' in factory ? factory : null
}

describe('what the files of a factory folder say', () => {
  it('holds the name and the version as they are written, the blueprint in the file\'s order and who the foreman is: the made-up folder "ticket-line"', () => {
    const factory = read(fixture('ticket-line'))
    expect([factory.name, factory.schemaVersion, factory.blueprint?.worker]).toEqual(['ticket-line', '0.1', 'foreman'])
    expect(factory.blueprint?.start).toEqual([{ to: 'triage', line: 24 }])
    expect(factory.blueprint?.stages.map((stage) => [stage.name, stage.worker, stage.gates.map((gate) => gate.name), stage.to.map((one) => one.to)])).toEqual([
      ['triage', 'foreman', [], ['fix', 'reply']],
      ['fix', 'coder', [], ['review']],
      ['review', 'reviewer', [], ['fix', 'reply']],
      ['reply', 'foreman', ['refund-approval'], ['end']],
    ])
    expect(factory.blueprint?.stages[0].to[0]).toEqual({ to: 'fix', when: 'The ticket reports a fault in the product.', line: 31 })
    expect(blueprintCounts(factory.blueprint ?? { start: [], stages: [] })).toEqual({ stages: 4, stagesInside: 0, gates: 1, transitions: 7 })
    expect(factory.workers.filter(isForeman).map((worker) => worker.name)).toEqual(['foreman'])
  })

  it('holds a worker with its settings and its prompt, an automation, a runner, a webhook, a scorer with its rubric and a skill by its files', () => {
    const factory = read(fixture('ticket-line'))
    expect(factory.workers.map((worker) => [worker.name, worker.role])).toEqual([['coder', 'implement'], ['foreman', 'foreman'], ['reviewer', 'review']])
    expect(factory.workers[1].body.split('\n')[0]).toBe('You are the foreman of the factory `ticket-line`.')
    expect(factory.workers[1].settings?.entries.map((entry) => entry.key)).toEqual(['description', 'workerRole'])
    expect(factory.automations.map((one) => one.name)).toEqual(['New ticket', 'nightly-sweep'])
    expect([factory.runners.map((one) => one.name), factory.webhooks.map((one) => one.name), factory.scorers.map((one) => one.name)]).toEqual([['linux-small'], ['helpdesk'], ['Reply quality']])
    expect(factory.scorers[0].body).toContain('answer')
    expect(factory.skills).toEqual([{ folder: 'skills/ticket-reply', files: ['skills/ticket-reply/SKILL.md', 'skills/ticket-reply/scripts/draft-reply'] }])
  })

  it('holds the less usual forms of the made-up folder "odd": stages inside a stage, a worker that is a prompt alone, settings that are empty, a file that is no text', () => {
    const factory = read(fixture('odd'))
    expect([factory.name, factory.schemaVersion, factory.blueprint?.worker]).toEqual(['paper-mill', '0.1', 'Head Miller'])
    expect(blueprintCounts(factory.blueprint ?? { start: [], stages: [] })).toEqual({ stages: 4, stagesInside: 2, gates: 1, transitions: 7 })
    expect(factory.blueprint?.stages[1].inside?.stages.map((stage) => stage.name)).toEqual(['pulp', 'press'])
    expect(factory.blueprint?.stages[1].to).toEqual([
      { to: 'end', when: 'Every sheet is pressed.', line: 42 },
      { to: 'plan', line: 44 },
    ])
    expect(factory.workers.map((worker) => [worker.name, worker.role, worker.settings === null])).toEqual([['Head Miller', 'Foreman', false], ['night-shift', undefined, true]])
    expect(factory.workers[1].body).toBe('You keep the mill going at night.\nThis file has no settings: it is a prompt alone.\n')
    expect(factory.automations).toEqual([{ name: 'weekly', file: 'automations/weekly/automation.md', settings: null, body: 'Sweep the floor of the mill once a week.\n' }])
    expect(factory.runners[0].settings?.entries.map((entry) => entry.key)).toEqual(['description', 'platform'])
    expect(factory.webhooks[0].settings?.entries.map((entry) => entry.key)).toEqual(['authMode', 'secretName', 'enabled'])
    expect(factory.benchmarks.map((one) => [one.name, one.tasks.map((task) => task.name)])).toEqual([['sheets', ['a4']]])
    expect(factory.skills).toEqual([{ folder: 'skills/sheets', files: ['skills/sheets/SKILL.md', 'skills/sheets/mark.bin'] }])
    expect(factory.stageFiles).toEqual(['stages/plan.md'])
  })

  it('judges nothing: the made-up folder "as-the-examples" is held as it is written, with a foreman in capitals and a scorer by its folder', () => {
    const factory = read(fixture('as-the-examples'))
    expect([factory.name, factory.schemaVersion]).toEqual(['seed-sorter', 'v1alpha1'])
    expect(factory.settings?.entries.map((entry) => entry.key)).toEqual(['schemaVersion', 'name', 'alias', 'credentialStrategy', 'repositories', 'workerDefaults', 'blueprint'])
    expect(factory.workers.filter(isForeman).map((worker) => worker.role)).toEqual(['FOREMAN'])
    expect(factory.scorers.map((scorer) => scorer.name)).toEqual(['sorted-right'])
  })

  it.each(['tiny', 'ticket-line', 'odd', 'as-the-examples'])('holds the files of the made-up folder "%s" as they are, byte for byte', (name) => {
    const files = fixture(name)
    const factory = read(files)
    expect(factory.files.map((one) => one.path)).toEqual(files.map((one) => one.path))
    for (const one of factory.files) expect(Buffer.from(one.bytes).equals(readFileSync(path.join(FIXTURES, name, one.path)))).toBe(true)
  })

  it('counts nothing where a value is not of the form that a count needs, and holds a factory with no blueprint', () => {
    expect(read([file('factory.yaml', 'name: mill\nblueprint:\n  stages: none\n  start: [a]\n')]).blueprint).toEqual({ start: [], stages: [] })
    expect(read([file('factory.yaml', 'name: mill\nblueprint: later\n')]).blueprint).toBeUndefined()
    expect(read([file('factory.yaml', '')])).toMatchObject({ settings: null, workers: [] })
    expect(read([FACTORY, file('benchmarks/b/tasks/t.yaml', 'title: alone\n')]).benchmarks).toEqual([])
  })

  it('passes over one byte order mark at the head of a file and no second: a second one is a letter of the first key', () => {
    expect(read([file('factory.yaml', '\ufeffname: mill\n')]).name).toBe('mill')
    expect(read([file('factory.yaml', '\ufeff\ufeffname: mill\n')]).name).toBeUndefined()
    expect(read([FACTORY, file('workers/w/worker.md', '\ufeff---\nworkerRole: foreman\n---\nLead.\n')]).workers[0].role).toBe('foreman')
    expect(read([FACTORY, file('workers/w/worker.md', '\ufeff\ufeff---\nworkerRole: foreman\n---\nLead.\n')]).workers[0].role).toBeUndefined()
  })

  it('takes "__proto__" as the name of a stage, of a gate and of a worker like any other', () => {
    const factory = read([file('factory.yaml', 'blueprint:\n  stages:\n    __proto__:\n      gates:\n        __proto__:\n          when: x\n      to: end\n'), file('workers/__proto__/worker.md', '---\nworkerRole: foreman\n---\n')])
    expect(factory.blueprint?.stages.map((stage) => [stage.name, stage.gates.map((gate) => gate.name)])).toEqual([['__proto__', ['__proto__']]])
    expect(factory.workers.map((worker) => worker.name)).toEqual(['__proto__'])
  })
})

describe('why the files of a factory folder are not read', () => {
  it.each([
    ['broken-anchor', { refused: 'yaml', file: 'factory.yaml', why: { refused: 'form', form: 'anchor', line: 3 } }],
    ['broken-key-twice', { refused: 'yaml', file: 'factory.yaml', why: { refused: 'twice', key: 'name', line: 4 } }],
    ['broken-not-text', { refused: 'notText', file: 'factory.yaml' }],
  ] as const)('refuses the made-up folder "%s", whose factory.yaml cannot be read, with the line', (name, why) => {
    expect(refused(fixture(name))).toEqual(why)
  })

  it.each([
    ['broken-open-fence', { refused: 'noClosingFence', file: 'workers/foreman/worker.md' }],
    ['broken-a-list', { refused: 'noMapping', file: 'runners/box.yaml', line: 1 }],
  ] as const)('leaves the one file of the made-up folder "%s" that cannot be read, with its reason, and holds the factory', (name, why) => {
    const factory = read(fixture(name))
    expect(factory.unread).toEqual([why])
    expect(factory.name).toBe(name)
    expect([...factory.workers, ...factory.runners]).toEqual([])
  })

  it('leaves each file that cannot be read, in the order of the paths, and holds every other', () => {
    const factory = read([
      FACTORY,
      file('runners/b.yaml', '- a list\n'),
      file('runners/a.yaml', 'image: &x 1\n'),
      file('runners/c.yaml', 'image: box\n'),
      { path: 'webhooks/w.yaml', bytes: new Uint8Array([0xff]) },
      file('workers/w/worker.md', '---\nworkerRole: foreman\n'),
    ])
    expect(factory.unread).toEqual([
      { refused: 'yaml', file: 'runners/a.yaml', why: { refused: 'form', form: 'anchor', line: 1 } },
      { refused: 'noMapping', file: 'runners/b.yaml', line: 1 },
      { refused: 'notText', file: 'webhooks/w.yaml' },
      { refused: 'noClosingFence', file: 'workers/w/worker.md' },
    ])
    expect(factory.runners.map((runner) => runner.name)).toEqual(['c'])
    expect([...factory.workers, ...factory.webhooks]).toEqual([])
  })

  it('says the line of the file, not of its settings, where the settings of a worker are refused', () => {
    expect(read([FACTORY, file('workers/a/worker.md', '---\nworkerRole: foreman\nmodel: *usual\n---\nA prompt.\n')]).unread).toEqual([{ refused: 'yaml', file: 'workers/a/worker.md', why: { refused: 'form', form: 'alias', line: 3 } }])
    expect(read([FACTORY, file('scorers/s/scorer.md', '---\n- a list\n---\n')]).unread).toEqual([{ refused: 'noMapping', file: 'scorers/s/scorer.md', line: 2 }])
  })

  it('never reads the text of a prompt, a rubric or a skill as YAML: an anchor there refuses nothing', () => {
    const factory = read([FACTORY, file('workers/a/worker.md', '---\n---\nkey: &anchor [\n'), file('stages/p.md', 'a: &x 1\n'), file('skills/s/SKILL.md', '\t- *x\n')])
    expect(factory.workers[0].body).toBe('key: &anchor [\n')
  })
})
