import { describe, expect, it } from 'vitest'
import { factoryOf, fixtureFiles } from '../../testing/factoryFolders'
import { loadedWith } from '../../testing/imports'
import type { OpenedFile } from '../model'
import { specChecked } from './files'
import type { SpecChecked } from './files'
import { SCHEMA_FILES, SPEC } from './schemas'

const checked = (folder: string): SpecChecked => specChecked(factoryOf(fixtureFiles(folder)))

/** A made-up folder of the row itself: each file by its path with its text. */
const folderOf = (files: Record<string, string>): OpenedFile[] => Object.entries(files).map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) }))

/** Each thing that was found as "file:line kind keys". */
const found = ({ kept }: SpecChecked): string[] => kept.map(({ file, line, kind, keys }) => `${file}:${line ?? '-'} ${kind} ${keys.join('.')}`)

describe('what version 0.1 of the Open Factory Spec refuses in the made-up folders', () => {
  it.each([
    ['tiny', 2],
    ['ticket-line', 9],
    ['page-line', 14],
  ])('nothing in the keys of "%s": its %i files were judged', (folder, files) => {
    expect(checked(folder)).toEqual({ files, found: 0, kept: [] })
  })

  it('in "as-the-examples": the version, four keys that it does not know, a role in capitals, a stage with no worker and a scorer with no name', () => {
    expect(found(checked('as-the-examples'))).toEqual([
      'factory.yaml:2 otherValue schemaVersion',
      'factory.yaml:4 unknownKey alias',
      'factory.yaml:5 unknownKey credentialStrategy',
      'factory.yaml:11 unknownKey workerDefaults.workerHost',
      'factory.yaml:18 missingKey blueprint.stages.sort.worker',
      'workers/foreman/worker.md:2 otherValue workerRole',
      'workers/foreman/worker.md:3 unknownKey auth',
      'scorers/sorted-right/scorer.md:3 unknownKey selfImprovement',
      'scorers/sorted-right/scorer.md:- missingKey name',
    ])
  })

  it('in "odd": five stages with no worker, a gate with no outputs, a role with a capital and an automation with no triggers', () => {
    expect(found(checked('odd'))).toEqual([
      'factory.yaml:22 missingKey blueprint.stages.plan.worker',
      'factory.yaml:32 missingKey blueprint.stages.make.stages.pulp.worker',
      'factory.yaml:38 missingKey blueprint.stages.make.stages.press.gates.dry-enough.outputs',
      'factory.yaml:35 missingKey blueprint.stages.make.stages.press.worker',
      'factory.yaml:27 missingKey blueprint.stages.make.worker',
      'workers/Head Miller/worker.md:2 otherValue workerRole',
      'automations/weekly/automation.md:- missingKey triggers',
    ])
  })

  it('in "busy": two stages with no worker, no repositories, a key of a trigger, the processor of a runner and a task with no successCriteria', () => {
    expect(found(checked('busy'))).toEqual([
      'factory.yaml:19 missingKey blueprint.stages.intake.worker',
      'factory.yaml:30 missingKey blueprint.stages.quote.worker',
      'factory.yaml:- missingKey repositories',
      'automations/morning-queue/automation.md:8 unknownKey triggers.1.cron',
      'runners/shop-mac.yaml:7 otherValue platform.arch',
      'benchmarks/rush-jobs/tasks/flyers.yaml:- missingKey successCriteria',
    ])
  })
})

describe('which file is judged', () => {
  const FACTORY = 'schemaVersion: 0.1\nname: mill\nrepositories: []\nworkerDefaults:\n  model: auto\n'

  it('a worker whose workerRole stands empty is not refused: a plain text that may be nothing waits for the kinds of value', () => {
    expect(specChecked(factoryOf(folderOf({ 'factory.yaml': FACTORY, 'workers/cook/worker.md': '---\nworkerRole:\n---\nCook.' })))).toEqual({ files: 2, found: 0, kept: [] })
  })

  it('a file with no settings is judged as keys of which there are none: the keys that are asked for are missing', () => {
    const files = folderOf({ 'factory.yaml': FACTORY, 'workers/cook/worker.md': 'Cook.', 'scorers/taste/scorer.md': 'Taste it.', 'webhooks/door.yaml': '# nothing yet\n' })
    expect(found(specChecked(factoryOf(files)))).toEqual(['webhooks/door.yaml:- missingKey secretName', 'scorers/taste/scorer.md:- missingKey name', 'scorers/taste/scorer.md:- missingKey labels', 'scorers/taste/scorer.md:- missingKey passingScore'])
  })

  it('a file under stages, a file of a skill and a file that could not be read are not judged and add no line', () => {
    const files = folderOf({ 'factory.yaml': FACTORY, 'stages/plan.md': '---\nalias: a\n---\n', 'skills/knead/SKILL.md': '---\nalias: a\n---\n', 'runners/box.yaml': 'alias: [a' })
    expect(specChecked(factoryOf(files))).toEqual({ files: 1, found: 0, kept: [] })
  })

  it('a key $schema, $ref or $id of a file is a key like any other: no schema is read from a folder', () => {
    const files = folderOf({ 'factory.yaml': `${FACTORY}$schema: ./mine.json\n$ref: '#/$defs/blueprint'\n$id: mine\n` })
    expect(found(specChecked(factoryOf(files)))).toEqual(['factory.yaml:6 unknownKey $schema', 'factory.yaml:7 unknownKey $ref', 'factory.yaml:8 unknownKey $id'])
  })

  it('counts every thing and keeps no more than its bound, whatever a file holds', () => {
    const files = folderOf({ 'factory.yaml': `${FACTORY}${Array.from({ length: 5_000 }, (_, at) => `k${at}: 1\n`).join('')}` })
    const { found: all, kept } = specChecked(factoryOf(files), { printed: 2, kept: 7 })
    expect([all, kept.length, kept[6].keys]).toEqual([5_000, 7, ['k6']])
  })
})

describe('the copied schemas', () => {
  it('are of the version that the sentences name: the one that factory.yaml must say', () => {
    expect(SCHEMA_FILES['factory.schema.json'].properties.schemaVersion.const).toBe(SPEC.version)
  })

  it('are loaded by the command alone: not with the page, not with what draws a folder and not with the door of the folder', () => {
    for (const entry of ['src/main.tsx', 'src/api/openFactory.ts', 'src/openFactory/index.ts']) {
      const { files, others } = loadedWith(entry)
      expect([...files, ...others.keys()].filter((file) => file.includes('openFactory/schema')), entry).toEqual([])
    }
  })
})
