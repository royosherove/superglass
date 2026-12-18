import { describe, expect, it, vi } from 'vitest'
import type { Lists, Told } from '../../drop/tell'
import { FILE_LIMITS } from '../../files/limits'
import type { ImportFormat } from '../../import/format'
import { IMPORT_LIMITS } from '../../import/limits'
import { formatRow } from '../../import/testing/rows'
import { neverReadKept, PAST_THE_READ } from '../../import/words'
import type { ImportEnded } from '../../persistence/files'
import { planDrop, withFileShapes } from './dropFiles'
import type { FileLike } from './dropFiles'
import { takeImports } from './dropImports'

/** Formats of the test's own: plain text; a packed one; one that opens only alone and is kept with no word. Their readers are never loaded here. */
const load: ImportFormat['load'] = () => Promise.reject(new Error('no reader is loaded by the rule of a drop'))
const chart = formatRow('chart', { load })
const pack = formatRow('pack', { load, plainText: false, nameTells: false })
const page = formatRow('page', { load, aloneInADrop: true, quietWhenKept: true })
const old = { word: 'old', endings: ['.old'], why: 'is an old file that is not read', advice: 'save it anew' }
const LISTS: Lists = { formats: [chart, pack, page], neverRead: [old] }
const WORDS: Record<string, string> = { chart: 'chart', pack: 'pack', page: 'page', old: 'old', png: 'picture' }

const file = (name: string, size = 10): FileLike => ({ name, type: '', size })
const KEPT = 'It is not a Chart diagram, so it was kept as a file.'

/** Takes a drop whose files were told by the ending of their names; `read` answers for the reader of each import. */
async function taken(files: FileLike[], read: (file: FileLike) => ImportEnded = () => ({ kept: KEPT }), flat = false) {
  const told = new Map(files.flatMap((one) => (WORDS[one.name.split('.').pop() ?? ''] ? [[one, WORDS[one.name.split('.').pop() ?? ''] as Told] as const] : [])))
  const options = { flat, told, lists: LISTS, beside: files }
  const reader = vi.fn(async (one: FileLike, _format: ImportFormat, _keeps: boolean) => read(one))
  const { plan, ended, said, unkept, never } = await takeImports(files, options, async (planned) => planDrop(planned, options), reader)
  const shapes = plan === 'done' ? [] : withFileShapes(plan, files).pictures.map(({ file: one, as }) => `${one.name} as ${as}`)
  return { plan, ended, said, unkept, never, told, shapes, asked: reader.mock.calls.map(([one, format, keeps]) => `${one.name} by ${format.word}${keeps ? ', kept where it is not opened' : ''}`) }
}

describe('the files of other diagram tools in one drop', () => {
  it('ends with the diagram of the first that its reader opens, which wins the drop as a diagram does', async () => {
    const seq = file('seq.chart')
    const { plan, ended, asked } = await taken([file('photo.png'), seq], () => 'opened')
    expect([ended, plan !== 'done' && plan.document]).toEqual(['opened', seq])
    expect(asked).toEqual(['seq.chart by chart, kept where it is not opened'])
  })

  it('keeps a plain-text file that its reader does not open as a file, with its sentence, and adds the picture that came with it', async () => {
    const seq = file('seq.chart')
    const { ended, said, told, shapes } = await taken([seq, file('photo.png')])
    expect([ended, told.get(seq), said.get(seq)]).toEqual(['planned', 'import-kept', KEPT])
    expect(shapes).toEqual(['seq.chart as file', 'photo.png as image'])
  })

  it('keeps nothing and adds nothing where the reader of a file that is no plain text does not open it', async () => {
    const { ended, asked, said } = await taken([file('plan.pack'), file('photo.png')], () => 'refused')
    expect([ended, asked, said.size]).toEqual(['refused', ['plan.pack by pack'], 0])
  })

  it.each([0, FILE_LIMITS.file + 1])('asks the reader of a plain-text file of %s bytes, which the drop cannot keep, to say its refusal: the file is not said to be kept, and what came with it is added', async (size) => {
    const big = file('big.chart', size)
    const { ended, asked, said, told, shapes } = await taken([big, file('photo.png')], () => 'refused')
    expect([ended, asked, said.size, told.get(big)]).toEqual(['planned', ['big.chart by chart'], 0, 'chart'])
    expect(shapes).toEqual(['photo.png as image'])
  })

  it('keeps a file unread where Alt is held, as the file it is', async () => {
    const { ended, asked, shapes, said } = await taken([file('seq.chart'), file('plan.pack')], undefined, true)
    expect([ended, asked, said.size]).toEqual(['planned', [], 0])
    expect(shapes).toEqual(['seq.chart as file', 'plan.pack as file'])
  })

  it('opens a file of a format that opens only alone where it came alone, and keeps it unread as the file it is among other files', async () => {
    expect((await taken([file('notes.page')], () => 'opened')).asked).toEqual(['notes.page by page, kept where it is not opened'])
    const among = await taken([file('notes.page'), file('photo.png')])
    expect([among.asked, among.shapes, among.said.size]).toEqual([[], ['notes.page as file', 'photo.png as image'], 0])
  })

  it('says nothing of a kept file where its reader hands no sentence', async () => {
    const notes = file('notes.page')
    const { said, told, shapes } = await taken([notes], () => ({ kept: undefined }))
    expect([said.size, told.get(notes), shapes]).toEqual([0, 'import-kept', ['notes.page as file']])
  })

  it('keeps a file that is told and never read as a file, unread, with its sentence and its row', async () => {
    const legacy = file('plan.old')
    const { asked, said, never, shapes } = await taken([legacy, file('photo.png')])
    expect([asked, said.get(legacy), [...never], shapes]).toEqual([[], neverReadKept(old), [[legacy, old]], ['plan.old as file', 'photo.png as image']])
    expect(neverReadKept(old)).toBe('It is an old file that is not read, so it was kept as a file: save it anew.')
  })

  it.each([9, 200])('reads eight of %s files, one after another, and keeps every one past them unread with one sentence', async (count) => {
    const files = Array.from({ length: count }, (_, at) => file(`plan${at}.chart`))
    const { ended, asked, said, shapes } = await taken(files)
    expect(IMPORT_LIMITS.readOfADrop).toBe(8)
    expect([ended, asked.length, shapes.length]).toEqual(['planned', 8, count])
    expect(files.map((one) => said.get(one))).toEqual([...new Array(8).fill(KEPT), ...new Array(count - 8).fill(PAST_THE_READ)])
    expect(PAST_THE_READ).toBe('It was not read: Superglass reads 8 files of one drop as diagrams. Drop it alone.')
  })

  it('leaves a diagram of the app, and a file that the list reads by its own road, to the door that opens them', async () => {
    const own = formatRow('own', { nameTells: false })
    const plan = file('plan.own')
    const told = new Map<FileLike, Told>([[plan, 'own' as Told]])
    const options = { told, lists: { formats: [own], neverRead: [] }, beside: [plan] }
    const reader = vi.fn(async (): Promise<ImportEnded> => 'opened')
    const answer = await takeImports([plan], options, async (planned) => planDrop(planned, options), reader)
    expect([answer.ended, answer.plan !== 'done' && answer.plan.document, reader.mock.calls.length]).toEqual(['planned', plan, 0])
  })
})

describe('a drop whose import took too long to read', () => {
  it('ends there, plain text or not: nothing of the drop is kept or added, and no other file of it is read', async () => {
    const { ended, said, asked, told } = await taken([file('seq.chart'), file('next.chart'), file('photo.png')], () => 'tooLong')
    expect([ended, said.size, asked]).toEqual(['refused', 0, ['seq.chart by chart, kept where it is not opened']])
    expect([...told.values()]).not.toContain('import-kept')
  })
})

describe('a drop whose import met a file that was being converted', () => {
  it('ends there: nothing of the drop is kept or added, and no other file of it is read', async () => {
    const { ended, said, asked, told } = await taken([file('seq.chart'), file('next.chart'), file('photo.png')], () => 'busy')
    expect([ended, said.size, asked]).toEqual(['refused', 0, ['seq.chart by chart, kept where it is not opened']])
    expect([...told.values()]).not.toContain('import-kept')
  })
})

describe('a kept import that the store may not take', () => {
  it('brings the sentence of its refusal beside the sentence of the kept file, and a file that was not read brings none', async () => {
    const seq = file('seq.chart')
    const files = [seq, ...Array.from({ length: IMPORT_LIMITS.readOfADrop }, (_, at) => file(`more${at}.chart`))]
    const { said, unkept } = await taken(files, () => ({ kept: KEPT, unkept: 'It is not a Chart diagram, so nothing was opened.' }))
    expect([said.get(seq), unkept.get(seq)]).toEqual([KEPT, 'It is not a Chart diagram, so nothing was opened.'])
    expect([said.get(files[files.length - 1]), unkept.has(files[files.length - 1]), unkept.size]).toEqual([PAST_THE_READ, false, IMPORT_LIMITS.readOfADrop])
  })
})
