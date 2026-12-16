import { describe, expect, it } from 'vitest'
import type { OpenedFile } from './model'
import { filesForADisk, leftOutByReason } from './write'

/**
 * Which files of a factory folder may be written to a disk: every path is asked once more, and a name that not
 * every disk can hold stops all of them. A mark that a person does not type is made from its number.
 */

const sign = (...codes: number[]): string => String.fromCodePoint(...codes)
const file = (path: string, program?: true): OpenedFile => ({ path, bytes: new Uint8Array([1]), ...(program === true ? { program } : {}) })

/** Why each of these paths is not written; nothing where all of them are. */
function unwritable(...paths: string[]): Array<{ path: string; why: string; at?: string; with?: string }> {
  const answer = filesForADisk(paths.map((path) => file(path)))
  return 'unwritable' in answer ? answer.unwritable : []
}

describe('the files of a factory folder that may stand on a disk', () => {
  it('hands on every kept file in its order, with the mark of a program on a file of a skill alone', () => {
    const files = [file('factory.yaml', true), file('skills/reply/scripts/draft', true), file('workers/checker/worker.md'), file('runners/small.yaml')]
    expect(filesForADisk(files)).toEqual({ files: [file('factory.yaml'), file('skills/reply/scripts/draft', true), file('workers/checker/worker.md'), file('runners/small.yaml')] })
  })

  it('refuses a name that Windows keeps for a device, in any capitals and before a dot', () => {
    expect(unwritable('runners/nul.yaml', 'workers/CON/worker.md', 'skills/reply/Com1.txt', 'skills/aux/SKILL.md', 'skills/reply/prn', 'runners/lpt1.yaml')).toEqual([
      { path: 'runners/nul.yaml', why: 'device' },
      { path: 'workers/CON/worker.md', why: 'device' },
      { path: 'skills/reply/Com1.txt', why: 'device' },
      { path: 'skills/aux/SKILL.md', why: 'device' },
      { path: 'skills/reply/prn', why: 'device' },
      { path: 'runners/lpt1.yaml', why: 'device' },
    ])
  })

  it('refuses a part that ends with a dot or a blank, one with a sign that Windows refuses and one that is too long', () => {
    const long = `skills/reply/${'x'.repeat(100)}`
    expect(unwritable('skills/reply/notes.', 'workers/checker /worker.md', 'skills/reply/what?.md', `skills/reply/a${sign(42)}b`, long)).toEqual([
      { path: 'skills/reply/notes.', why: 'ending' },
      { path: 'workers/checker /worker.md', why: 'ending' },
      { path: 'skills/reply/what?.md', why: 'signs' },
      { path: `skills/reply/a${sign(42)}b`, why: 'signs' },
      { path: long, why: 'long' },
    ])
  })

  it('refuses two paths that one disk holds as one: by capitals, by a letter with its marks written two ways, and by a folder', () => {
    expect(unwritable('workers/Checker/worker.md', 'workers/checker/worker.md')).toEqual([{ path: 'workers/checker/worker.md', why: 'oneOnADisk', at: 'workers/checker', with: 'workers/Checker' }])
    const oneSign = `runners/caf${sign(0xe9)}.yaml`
    const twoSigns = `runners/cafe${sign(0x301)}.yaml`
    expect(unwritable(oneSign, twoSigns)).toEqual([{ path: twoSigns, why: 'oneOnADisk', at: twoSigns, with: oneSign }])
    expect(unwritable('workers/Checker/worker.md', 'workers/checker/skills/reply/SKILL.md')).toEqual([{ path: 'workers/checker/skills/reply/SKILL.md', why: 'oneOnADisk', at: 'workers/checker', with: 'workers/Checker' }])
  })

  it('refuses the same path twice, and a file where another path has a folder', () => {
    expect(unwritable('factory.yaml', 'runners/small.yaml', 'runners/small.yaml')).toEqual([{ path: 'runners/small.yaml', why: 'twice' }])
    expect(unwritable('skills/reply/notes/a.md', 'skills/reply/notes')).toEqual([{ path: 'skills/reply/notes', why: 'twice' }])
    expect(unwritable('skills/reply/notes', 'skills/reply/notes/a.md')).toEqual([{ path: 'skills/reply/notes/a.md', why: 'twice' }])
  })

  it('refuses every path that is not a kept path, whoever hands it', () => {
    const slash = sign(47)
    const paths = [
      sign(46, 46),
      `workers${slash}${sign(46, 46)}${slash}worker.md`,
      `${slash}factory.yaml`,
      `skills${slash}reply${sign(92)}a.md`,
      `skills${slash}reply${slash}a${sign(58)}b`,
      `C${sign(58)}${slash}factory.yaml`,
      `skills${slash}reply${slash}${sign(46)}env`,
      `skills${slash}reply${slash}a${sign(10)}b`,
      `skills${slash}reply${slash}a${sign(27)}[2J`,
      'README.md',
      `skills/reply/${'x'.repeat(300)}`,
      '',
    ]
    expect(unwritable(...paths)).toEqual(paths.map((path) => ({ path, why: 'notKept' })))
  })

  it('hands on no file where one cannot be written, and names each that cannot', () => {
    expect(filesForADisk([file('factory.yaml'), file('runners/nul.yaml'), file('runners/small.yaml'), file('skills/reply/notes.')])).toEqual({
      unwritable: [
        { path: 'runners/nul.yaml', why: 'device' },
        { path: 'skills/reply/notes.', why: 'ending' },
      ],
    })
  })
})

describe('a file that stands deeper than a look enters', () => {
  /** A path of a skill with this many folders above its file. */
  const deep = (folders: number): string => `skills/x/${'d/'.repeat(folders - 2)}a.md`

  it('is written eight folders down and refused nine folders down', () => {
    expect(unwritable(deep(8))).toEqual([])
    expect(unwritable(deep(9), 'factory.yaml')).toEqual([{ path: deep(9), why: 'deep' }])
  })
})

describe('the files that a drawing leaves out, reason by reason', () => {
  it('counts each reason in one fixed order and hands the first three paths of it, each no longer than a kept path', () => {
    const long = 'x'.repeat(300)
    const left = [{ why: 'program' as const, path: 'factory.yaml' }, { why: 'notKept' as const }, ...['a', long, 'c', 'd'].map((path) => ({ why: 'notKept' as const, path }))]
    expect(leftOutByReason(left)).toEqual([
      { why: 'notKept', files: 5, first: ['a', 'x'.repeat(200), 'c'] },
      { why: 'program', files: 1, first: ['factory.yaml'] },
    ])
    expect(leftOutByReason([{ why: 'notKept' }])).toEqual([{ why: 'notKept', files: 1, first: [] }])
    expect(leftOutByReason([])).toEqual([])
  })
})
