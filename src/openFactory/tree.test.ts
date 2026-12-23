import { describe, expect, it } from 'vitest'
import { FACTORY_FOLDER_LIMITS, factoryHolds, factoryTree, isPlace, notWhole, withoutUnopened, withoutUnread } from './index'
import type { FactoryTree, FolderFile, FolderListing, TreeRefused } from './index'

const file = (path: string, bytes = 10): FolderFile => ({ path, bytes })
const listing = (files: FolderFile[], passed: FolderListing['passed'] = [], cut = false): FolderListing => ({ files, passed, cut })
const FACTORY = file('factory.yaml', 100)

/** The tree of a listing that is not refused. */
function tree(...asked: Parameters<typeof factoryTree>): FactoryTree {
  const made = factoryTree(...asked)
  if ('refused' in made) throw new Error(`refused: ${made.refused}`)
  return made
}

const refused = (...asked: Parameters<typeof factoryTree>): TreeRefused | null => {
  const made = factoryTree(...asked)
  return 'refused' in made ? made : null
}

const paths = (files: readonly FolderFile[]): string[] => files.map((one) => one.path)

describe('which files of a factory folder are read', () => {
  it('reads factory.yaml and the files that the spec names under its eight folders: factory.yaml first, then by path', () => {
    const named = [
      'workers/foreman/worker.md',
      'workers/foreman/skills/handoff/SKILL.md',
      'workers/foreman/skills/handoff/notes/form.txt',
      'stages/triage.md',
      'stages/review/prompt.md',
      'skills/deploy/SKILL.md',
      'skills/deploy/scripts/run',
      'automations/New ticket/automation.md',
      'runners/linux.yaml',
      'webhooks/helpdesk.yaml',
      'scorers/Reply quality/scorer.md',
      'benchmarks/replies/suite.yaml',
      'benchmarks/replies/tasks/refund.yaml',
    ]
    const made = tree(listing([...named.map((path) => file(path)), FACTORY]))
    expect(paths(made.files)).toEqual(['factory.yaml', ...[...named].sort()])
    expect(made.bytes).toBe(100 + 10 * named.length)
    expect(made.left).toEqual([])
  })

  it('leaves every other file as not part of the spec: one at the top, one beside worker.md, an automation or a skill that is one file, a runner with another ending', () => {
    const others = ['README.md', 'automations/nightly.md', 'benchmarks/replies/tasks/deep/x.yaml', 'runners/linux.yml', 'scorers/quality.md', 'skills/deploy.yaml', 'workers', 'workers/foreman/notes.txt', 'workers/foreman/skills/handoff']
    const made = tree(listing([FACTORY, ...others.map((path) => file(path))]))
    expect(paths(made.files)).toEqual(['factory.yaml'])
    expect(made.left).toEqual([{ why: 'notPartOfTheSpec', count: others.length, paths: others.slice(0, 5) }])
  })

  it('takes a path with an empty part for no file of the spec', () => {
    const made = tree(listing([FACTORY, file('workers//worker.md'), file('runners/.yaml'), file('skills//SKILL.md')]))
    expect(made.left).toEqual([{ why: 'notPartOfTheSpec', count: 3, paths: ['runners/.yaml', 'skills//SKILL.md', 'workers//worker.md'] }])
  })

  it('leaves a file that is named to be left out, and refuses a path at which no file is read', () => {
    const files = [FACTORY, file('workers/foreman/worker.md'), file('skills/deploy/scripts/run', 40), file('README.md')]
    const made = tree(listing(files), { leaveOut: ['skills/deploy/scripts/run'] })
    expect(paths(made.files)).toEqual(['factory.yaml', 'workers/foreman/worker.md'])
    expect(made.bytes).toBe(110)
    expect(made.left).toEqual([
      { why: 'notPartOfTheSpec', count: 1, paths: ['README.md'] },
      { why: 'leftOut', count: 1, paths: ['skills/deploy/scripts/run'] },
    ])
    expect(refused(listing(files), { leaveOut: ['skills/deploy/scripts/run', 'skills/deploy'] })).toEqual({ refused: 'nothingLeftOut', path: 'skills/deploy' })
    expect(refused(listing(files), { leaveOut: ['README.md'] })).toEqual({ refused: 'nothingLeftOut', path: 'README.md' })
  })

  it('refuses a folder with no factory.yaml, one whose factory.yaml is a link, and one whose factory.yaml is a byte past its bound', () => {
    expect(refused(listing([file('workers/foreman/worker.md')]))).toEqual({ refused: 'noFactoryFile' })
    expect(refused(listing([file('nested/factory.yaml')]))).toEqual({ refused: 'noFactoryFile' })
    expect(refused(listing([], [{ path: 'factory.yaml', why: 'link' }]))).toEqual({ refused: 'factoryFileIsALink' })
    expect(refused(listing([file('factory.yaml', FACTORY_FOLDER_LIMITS.fileBytes + 1)]))).toEqual({ refused: 'factoryFileTooLarge', bytes: FACTORY_FOLDER_LIMITS.fileBytes + 1 })
    expect(refused(listing([file('factory.yaml', FACTORY_FOLDER_LIMITS.fileBytes)]))).toBeNull()
  })

  it('refuses a folder whose factory.yaml is not a file or could not be looked at, each by its own reason', () => {
    const passedAs = (why: FolderListing['passed'][number]['why']): TreeRefused | null => refused(listing([file('workers/a/worker.md')], [{ path: 'factory.yaml', why }]))
    expect([passedAs('link'), passedAs('notAFile'), passedAs('notPartOfTheSpec'), passedAs('unseen')]).toEqual([{ refused: 'factoryFileIsALink' }, { refused: 'factoryFileIsNoFile' }, { refused: 'factoryFileIsNoFile' }, { refused: 'factoryFileUnseen' }])
  })

  it('does not say that there is no factory.yaml where the listing was cut: none was found', () => {
    expect(refused(listing([file('workers/a/worker.md')], [], true))).toEqual({ refused: 'factoryFileNotMet' })
    expect(refused(listing([file('workers/a/worker.md')]))).toEqual({ refused: 'noFactoryFile' })
  })

  it('names the folders that the spec may hold a file under, and no other', () => {
    const entered = ['stages', 'stages/a/b/c', 'workers', 'workers/w', 'workers/w/skills', 'workers/w/skills/s', 'workers/w/skills/s/scripts/more', 'skills', 'skills/s', 'skills/s/a/b', 'automations', 'automations/a', 'runners', 'webhooks', 'scorers', 'scorers/s', 'benchmarks', 'benchmarks/b', 'benchmarks/b/tasks']
    const passed = ['node_modules', 'factory.yaml', 'stages2', 'workers/w/notes', 'workers/w/notes/skills', 'automations/a/more', 'runners/more', 'webhooks/more', 'scorers/s/more', 'benchmarks/b/more', 'benchmarks/b/tasks/more']
    expect(entered.filter((folder) => !isPlace(folder))).toEqual([])
    expect(passed.filter(isPlace)).toEqual([])
  })

  it('reads 400 files and leaves the 401st', () => {
    const workers = Array.from({ length: FACTORY_FOLDER_LIMITS.files }, (_, at) => file(`workers/w${String(at).padStart(3, '0')}/worker.md`))
    const made = tree(listing([...workers, FACTORY]))
    expect(made.files).toHaveLength(400)
    expect(made.left).toEqual([{ why: 'tooMany', count: 1, paths: ['workers/w399/worker.md'] }])
  })

  it('leaves a file that is a byte past its bound, a file that would take the sum past its bound and a path that is a character too long, each by its reason', () => {
    const limits = { ...FACTORY_FOLDER_LIMITS, fileBytes: 50, bytes: 120, path: 30 }
    const long = `skills/${'s'.repeat(15)}/SKILL.md`
    expect(long).toHaveLength(31)
    const made = tree(listing([file('factory.yaml', 50), file('runners/a.yaml', 51), file('runners/b.yaml', 50), file('runners/c.yaml', 21), file('runners/d.yaml', 20), file(long, 1)]), { limits })
    expect(paths(made.files)).toEqual(['factory.yaml', 'runners/b.yaml', 'runners/d.yaml'])
    expect(made.bytes).toBe(120)
    expect(made.left).toEqual([
      { why: 'tooLarge', count: 1, paths: ['runners/a.yaml'] },
      { why: 'tooMuch', count: 1, paths: ['runners/c.yaml'] },
      { why: 'longPath', count: 1, paths: [long] },
    ])
  })

  it('keeps what was passed over while the folder was listed: a group for each reason, in one order, with its count and five paths at the most', () => {
    const links = Array.from({ length: 7 }, (_, at) => ({ path: `skills/link-${7 - at}`, why: 'link' as const }))
    const made = tree(
      listing(
        [FACTORY],
        [
          { path: 'workers/deep/skills/a/b/c/d/e/f', why: 'tooDeep' },
          { path: 'runners/pipe', why: 'notAFile' },
          { path: 'scorers/closed', why: 'unlisted' },
          { path: 'webhooks/gone.yaml', why: 'unseen' },
          ...links,
          { path: '.git', why: 'dot' },
          { path: 'agents', why: 'notPartOfTheSpec' },
        ],
        true,
      ),
    )
    expect(made.left).toEqual([
      { why: 'notPartOfTheSpec', count: 1, paths: ['agents'] },
      { why: 'link', count: 7, paths: ['skills/link-1', 'skills/link-2', 'skills/link-3', 'skills/link-4', 'skills/link-5'] },
      { why: 'dot', count: 1, paths: ['.git'] },
      { why: 'tooDeep', count: 1, paths: ['workers/deep/skills/a/b/c/d/e/f'] },
      { why: 'notAFile', count: 1, paths: ['runners/pipe'] },
      { why: 'unseen', count: 1, paths: ['webhooks/gone.yaml'] },
      { why: 'unlisted', count: 1, paths: ['scorers/closed'] },
      { why: 'notLookedAt', count: null, paths: [] },
    ])
  })
})

describe('what was passed over with no path', () => {
  it('counts what was left without a path and names no path for it', () => {
    const made = tree(listing([FACTORY], [{ why: 'unseen' }, { path: 'runners/gone.yaml', why: 'unseen' }, { why: 'unseen' }, { why: 'dot' }]))
    expect(made.left).toEqual([
      { why: 'dot', count: 1, paths: [] },
      { why: 'unseen', count: 3, paths: ['runners/gone.yaml'] },
    ])
  })
})

describe('what a door could not open', () => {
  it('is left, counted and said with the rest, in the one order; factory.yaml so refuses the folder', () => {
    const made = tree(listing([FACTORY, file('runners/a.yaml'), file('runners/b.yaml')], [{ path: 'x', why: 'link' }], true))
    expect(withoutUnopened(made, [])).toBe(made)
    expect(withoutUnopened(made, [{ path: 'runners/b.yaml', because: 'noPermission' }])).toEqual({
      files: [FACTORY, file('runners/a.yaml')],
      bytes: 110,
      left: [
        { why: 'link', count: 1, paths: ['x'] },
        { why: 'unopened', count: 1, paths: ['runners/b.yaml'] },
        { why: 'notLookedAt', count: null, paths: [] },
      ],
      missed: [{ path: 'runners/b.yaml', why: 'unopened', because: 'noPermission' }],
    })
    expect(withoutUnopened(made, [{ path: 'factory.yaml' }])).toEqual({ refused: 'factoryFileUnopened' })
    expect(withoutUnopened(made, [{ path: 'factory.yaml', because: 'noPermission' }])).toEqual({ refused: 'factoryFileUnopened', because: 'noPermission' })
  })

  it('leaves a file that has more than one name under a reason of its own; factory.yaml so refuses the folder', () => {
    const made = tree(listing([FACTORY, file('runners/a.yaml'), file('runners/b.yaml'), file('runners/c.yaml')]))
    expect(withoutUnopened(made, [{ path: 'runners/c.yaml', severalNames: true }, { path: 'runners/a.yaml' }])).toEqual({
      files: [FACTORY, file('runners/b.yaml')],
      bytes: 110,
      left: [
        { why: 'unopened', count: 1, paths: ['runners/a.yaml'] },
        { why: 'severalNames', count: 1, paths: ['runners/c.yaml'] },
      ],
      missed: [
        { path: 'runners/a.yaml', why: 'unopened' },
        { path: 'runners/c.yaml', why: 'severalNames' },
      ],
    })
    expect(withoutUnopened(made, [{ path: 'factory.yaml', severalNames: true, leftover: ['.0123456789ab.tmp'] }])).toEqual({ refused: 'factoryFileHasNames', leftover: ['.0123456789ab.tmp'] })
    expect(withoutUnopened(made, [{ path: 'runners/c.yaml', severalNames: true, leftover: ['.0123456789ab.tmp'] }])).toMatchObject({ missed: [{ path: 'runners/c.yaml', why: 'severalNames', leftover: ['.0123456789ab.tmp'] }] })
    expect(withoutUnopened(made, [{ path: 'factory.yaml', severalNames: true }])).toEqual({ refused: 'factoryFileHasNames' })
  })
})

describe('what could not be read', () => {
  it('is left and counted, with five paths at the most, after what a door could not open', () => {
    const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((name) => `runners/${name}.yaml`)
    const made = tree(listing([FACTORY, ...names.map((name) => file(name)), file('runners/z.yaml')]))
    expect(withoutUnread(made, [])).toBe(made)
    expect(withoutUnread(made, [...names].reverse())).toEqual({ files: [FACTORY, file('runners/z.yaml')], bytes: 110, left: [{ why: 'unread', count: 7, paths: names.slice(0, 5) }], missed: names.map((path) => ({ path, why: 'unread' })) })
  })
})

describe('what of the spec was not read though nobody left it out', () => {
  const made = tree(
    listing(
      [FACTORY, file('runners/big.yaml', FACTORY_FOLDER_LIMITS.fileBytes + 1), file('README.md'), file('runners/out.yaml')],
      [
        { path: 'automations/a/automation.md', why: 'link' },
        { path: 'stages/plan.md', why: 'unseen' },
        { path: 'workers', why: 'unlisted' },
        { path: 'workers/night/worker.md', why: 'notAFile' },
        { path: 'notes', why: 'link' },
        { path: 'runners/pipe', why: 'notAFile' },
        { path: '.env', why: 'dot' },
        { why: 'unseen' },
      ],
    ),
    { leaveOut: ['runners/out.yaml'] },
  )

  it("keeps each such file and folder with its reason: a worker's first, then what stands under stages, then by path", () => {
    expect(made.missed).toEqual([
      { path: 'workers', why: 'unlisted' },
      { path: 'workers/night/worker.md', why: 'notAFile' },
      { path: 'stages/plan.md', why: 'unseen' },
      { path: 'automations/a/automation.md', why: 'link' },
      { path: 'runners/big.yaml', why: 'tooLarge' },
    ])
  })

  it('keeps nothing that is never read: a file that the spec does not name, a link beside it, a name with a dot, a name with no path, a file that was left out', () => {
    const never = tree(listing([FACTORY, file('README.md'), file('runners/out.yaml')], [{ path: 'notes', why: 'link' }, { path: 'runners/pipe', why: 'notAFile' }, { path: '.env', why: 'dot' }, { why: 'unseen' }]), { leaveOut: ['runners/out.yaml'] })
    expect([never.missed, notWhole(never)]).toEqual([[], []])
  })

  it("names the lists that miss something, in their order: a worker's skill under skills, a file under stages under stageFiles", () => {
    expect(notWhole(made)).toEqual(['workers', 'automations', 'runners', 'stageFiles'])
    expect(notWhole(tree(listing([FACTORY], [{ path: 'workers/a/skills/s', why: 'link' }])))).toEqual(['skills'])
    expect(notWhole(tree(listing([FACTORY], [{ path: 'stages/a/skills', why: 'link' }])))).toEqual(['stageFiles'])
  })

  it('names all eight lists where names were not looked at', () => {
    expect(notWhole(tree(listing([FACTORY], [], true)))).toEqual(['workers', 'automations', 'runners', 'webhooks', 'skills', 'scorers', 'benchmarks', 'stageFiles'])
  })
})

describe('what a factory folder holds', () => {
  it('names a worker, an automation, a scorer and a benchmark by the folder of their one file, a runner and a webhook by their file, and a skill by its folder', () => {
    const made = tree(
      listing(
        [
          'factory.yaml',
          'workers/reviewer/worker.md',
          'workers/foreman/worker.md',
          'workers/foreman/skills/handoff/SKILL.md',
          'workers/foreman/skills/handoff/form.txt',
          'workers/orphan/skills/lost/SKILL.md',
          'skills/deploy/SKILL.md',
          'skills/deploy/scripts/run',
          'automations/New ticket/automation.md',
          'runners/linux.small.yaml',
          'webhooks/helpdesk.yaml',
          'scorers/Reply quality/scorer.md',
          'benchmarks/replies/suite.yaml',
          'benchmarks/replies/tasks/refund.yaml',
          'benchmarks/no-suite/tasks/one.yaml',
          'stages/triage.md',
          'stages/review/prompt.md',
        ].map((path) => file(path)),
      ),
    )
    expect(factoryHolds(made.files)).toEqual({
      workers: ['foreman', 'reviewer'],
      automations: ['New ticket'],
      runners: ['linux.small'],
      webhooks: ['helpdesk'],
      skills: ['skills/deploy', 'workers/foreman/skills/handoff', 'workers/orphan/skills/lost'],
      scorers: ['Reply quality'],
      benchmarks: ['replies'],
      stageFiles: 2,
    })
  })

  it('takes "__proto__", "constructor" and "toString" as names like any other', () => {
    const odd = ['__proto__', 'constructor', 'toString']
    const made = tree(listing([FACTORY, ...odd.map((name) => file(`workers/${name}/worker.md`)), ...odd.map((name) => file(`runners/${name}.yaml`)), ...odd.map((name) => file(name))]))
    expect(factoryHolds(made.files)).toMatchObject({ workers: odd, runners: odd })
    expect(made.left).toEqual([{ why: 'notPartOfTheSpec', count: 3, paths: odd }])
  })

  it('holds nothing but factory.yaml where the folder has no other file of the spec', () => {
    expect(factoryHolds(tree(listing([FACTORY])).files)).toEqual({ workers: [], automations: [], runners: [], webhooks: [], skills: [], scorers: [], benchmarks: [], stageFiles: 0 })
  })
})

describe('the names that a door passed over for their dot', () => {
  const SHEETS = Array.from({ length: 7 }, (_, nth) => `benchmarks/proofs/tasks/.sheet-${nth}.yaml`)
  const made = tree(listing([FACTORY, file('runners/press.yaml'), file('workers/binder/worker.md')], [{ why: 'dot' }, ...SHEETS.map((path) => ({ path, why: 'dot' as const })), { path: 'notes', why: 'link' }, { path: '.git', why: 'dot' }]))

  it('keeps the path of every one, in order, where the group of what was left keeps the first five: a name that is no text has no path', () => {
    expect(made.passedForADot).toEqual(['.git', ...SHEETS])
    expect(made.left.find((group) => group.why === 'dot')).toEqual({ why: 'dot', count: 9, paths: ['.git', ...SHEETS.slice(0, 4)] })
  })

  it('misses nothing of the spec for them, and no list is said to miss something', () => {
    expect([made.missed, notWhole(made)]).toEqual([[], []])
  })

  it('keeps them where a file could not be opened and where a file could not be read', () => {
    const unopened = withoutUnopened(made, [{ path: 'runners/press.yaml' }])
    if ('refused' in unopened) throw new Error(`refused: ${unopened.refused}`)
    const unread = withoutUnread(unopened, ['workers/binder/worker.md'])
    expect([unopened.passedForADot, unread.passedForADot, notWhole(unread)]).toEqual([['.git', ...SHEETS], ['.git', ...SHEETS], ['workers', 'runners']])
  })

  it('has no such list where no name with a path was passed over for a dot, also after a file could not be read', () => {
    const none = tree(listing([FACTORY, file('runners/press.yaml')], [{ why: 'dot' }, { path: 'notes', why: 'link' }]))
    expect(['passedForADot' in none, 'passedForADot' in withoutUnread(none, ['runners/press.yaml'])]).toEqual([false, false])
  })
})
