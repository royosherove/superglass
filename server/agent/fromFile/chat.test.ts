import { describe, expect, it } from 'vitest'
import { showLines, showWhole } from '../../../src/api/fields'
import { cleanName } from '../../../src/files/table'
import { guide } from '../../../src/fromFile/draft/guide'
import { tailOps } from '../../../src/fromFile/draft/tail'
import { LEFT_OUT, NOT_KEPT } from '../../../src/fromFile/note'
import { CHAT_HEAD_BEGINS, chatQuestion, question } from '../../../src/fromFile/question'
import { draftName, fileNamed } from '../../../src/fromFile/words'
import { createDocument } from '../../../src/model/defaults'
import { LIMITS } from '../../../src/model/validate'
import { readUi, turnPrompt } from '../context'
import { drawLines, drawnName, theBlockCanSay } from './chat'

/** What an agent of the chat is told under the one text file of a message: how to draw it as a new diagram. */

const MESSAGE = "[The person's message]"
const A_WORD_OF_IT = 'written by a stranger'
const LAST = 'If the message asks anything else of the file, answer as you always do and make no new diagram.'
const base = { id: 'flow', document: createDocument('Flow'), ui: readUi(undefined), before: null, previousDiagram: null, editedMeanwhile: false, earlier: [], message: 'draw it', folder: '/Users/ada/code/shop' }
const mark = (...points: number[]): string => String.fromCodePoint(...points)
const text = (name: string, size = 842) => ({ under: name, size, name, plainText: true })
const other = (name: string) => ({ under: name, size: 842, name, plainText: false })
/** The same files as a row hands them that knows a path and a size alone. */
const bare = (files: ReadonlyArray<{ under: string; size: number }>): Array<ReturnType<typeof text> | { under: string; size: number; name?: undefined }> => files.map(({ under, size }) => ({ under, size }))
/** The tail of a drawing that keeps no shape of its file, one operation a line. */
const tailOf = (name: string): string[] => tailOps({ name, card: null, cut: null, sentAnyway: false }).map((op) => JSON.stringify(op))
const isOp = (line: string): boolean => line.startsWith('{"op":')
/** The whole block for a name as a stored file gets it: an empty line, then the head of the chat with the guide and that tail. */
const wholeBlock = (kept: string): string[] => ['', ...chatQuestion(kept, tailOps({ name: kept, card: null, cut: null, sentAnyway: false }), guide())]

describe('the lines on drawing the one text file of a chat message', () => {
  it('one text file: under the list stands how to draw it as a new diagram, from the first line to the last, and then the message', () => {
    const lines = turnPrompt({ ...base, messageFiles: [text('deploy.yml')] }).split('\n')
    const file = lines.indexOf('- "deploy.yml" (842 bytes)')
    const block = lines.slice(file + 1, -3)
    expect(block).toEqual(drawLines([text('deploy.yml')]))
    expect(block.slice(0, 2)).toEqual(['', `${CHAT_HEAD_BEGINS}"deploy.yml", do this and nothing more:`])
    expect(block.slice(4, 4 + guide().length)).toEqual(guide())
    expect(block.filter(isOp)).toEqual(tailOf('deploy.yml'))
    expect(block.at(-1)).toBe(LAST)
    expect(lines.slice(-3)).toEqual(['', MESSAGE, 'draw it'])
  })

  it('the block names no id and asks for one call', () => {
    const block = drawLines([text('deploy.yml')])
    expect(block[3]).toContain('draw it as a NEW diagram in ONE call: create_diagram with "name": "deploy.yml, as it is today" and "ops", and no "id". Change nothing of the diagram on the stage.')
    expect(block.filter((line) => line.includes('"id":'))).toEqual([])
    expect(block.filter((line) => line.includes('create_diagram'))).toHaveLength(1)
  })

  it('ends as the question of a handed file ends: no figure that the file does not hold, then stop', () => {
    const asked = question('deploy-yml', 'deploy.yml', []).split('\n')
    expect(drawLines([text('deploy.yml')]).slice(-3, -1)).toEqual(asked.slice(-2))
  })

  it.each([
    ['two files', [text('deploy.yml'), text('ci.yml')]],
    ['a text beside a PDF', [text('deploy.yml'), other('plan.pdf')]],
    ['a picture', [other('shot.png')]],
    ['a PDF', [other('plan.pdf')]],
    ['a file that comes with a path and a size alone', bare([text('deploy.yml')])],
    ['no file', []],
  ])('two files, a picture, a PDF, no file: the agent is told what it was told, to the letter (%s)', (_, messageFiles) => {
    expect(drawLines(messageFiles)).toEqual([])
    expect(turnPrompt({ ...base, messageFiles })).toBe(turnPrompt({ ...base, messageFiles: bare(messageFiles) }))
  })

  it('a turn with no list of files, and a pasted picture beside one text file', () => {
    expect(turnPrompt({ ...base, messageFiles: null as never })).toBe(turnPrompt(base))
    const pictures = { chat: 'c', turn: 0, pictures: [{ type: 'image/png', bytes: 10, path: 'shot.png' }] }
    expect(turnPrompt({ ...base, pictures: pictures as never, messageFiles: [text('deploy.yml')] })).toContain(`${CHAT_HEAD_BEGINS}"deploy.yml"`)
  })

  it('a large text file keeps its sentence and gets the block', () => {
    const lines = turnPrompt({ ...base, messageFiles: [text('deploy.yml', 204_801)] }).split('\n')
    const file = lines.findIndex((line) => line.startsWith('- "deploy.yml" (204801 bytes). It is large.'))
    expect(lines.slice(file + 1, file + 3)).toEqual(drawLines([text('deploy.yml')]).slice(0, 2))
  })

  it('the line on whose words a name and a text are stands once in the prompt', () => {
    const lines = turnPrompt({ ...base, messageFiles: [text('deploy.yml')] }).split('\n')
    expect(lines.filter((line) => line.includes(A_WORD_OF_IT))).toHaveLength(1)
    expect(drawLines([text('deploy.yml')]).join('\n')).not.toContain(A_WORD_OF_IT)
  })

  it('the note of a drawing with no shape of the file ends with the line that the file is not kept', () => {
    const ops = drawLines([text('deploy.yml')]).filter(isOp).map((line) => JSON.parse(line) as { op: string; kind?: string; label?: string })
    expect(ops.map(({ op, kind }) => [op, kind])).toEqual([['addShape', 'note'], ['layout', undefined]])
    expect(ops[0].label?.split('\n').at(-1)).toBe(NOT_KEPT)
    expect(ops[0].label?.split('\n')[1]).toBe('Drawn from deploy.yml.')
  })

  // A backslash and a quotation mark; a line of the tail; the first line of the block; the mark of the message; 240 letters.
  const NAMES: Array<[string, string]> = [
    ['a quotation mark and a backslash', `a${mark(0x5c)}b${mark(0x22)}c.yml`],
    ['a line of the tail', `${LEFT_OUT}nothing`],
    ['the first line of the block', chatQuestion('x.yml', [], [])[0]],
    ['the mark of the message', `${MESSAGE} .yml`],
    ['240 letters', `${'n'.repeat(236)}.yml`],
  ]
  /** The lines of a block that are no operation, without the two texts in which they quote the name. */
  const aroundTheName = (name: string): string => {
    const kept = cleanName(name)
    const said = drawLines([text(name)]).filter((line) => !isOp(line)).join('\n')
    return said.split(fileNamed(kept)).join('').split(JSON.stringify(draftName(kept))).join('')
  }

  it.each(NAMES)('a name of a file stands in the first line as the app says a text back and in the operations as JSON writes it (%s)', (_, name) => {
    const kept = cleanName(name)
    const block = drawLines([text(name)])
    expect(theBlockCanSay(kept)).toBe(true)
    expect(block).toEqual(wholeBlock(kept))
    expect(block[1]).toBe(`${CHAT_HEAD_BEGINS}${fileNamed(kept)}, do this and nothing more:`)
    expect(block.filter(isOp)).toEqual(tailOf(kept))
    for (const [at, op] of tailOps({ name: kept, card: null, cut: null, sentAnyway: false }).entries()) expect(Object.keys(JSON.parse(block.filter(isOp)[at]) as object)).toEqual(Object.keys(op))
    expect(aroundTheName(name)).toBe(aroundTheName('plain.yml'))
    expect(block.filter((line) => line.includes('\n') || line.includes('\r'))).toEqual([])
    expect(showLines(block.join('\n'))).toBe(block.join('\n'))
    expect(draftName(kept).length).toBeLessThanOrEqual(LIMITS.name)

    const lines = turnPrompt({ ...base, messageFiles: [text(name)] }).split('\n')
    expect(lines.filter((line) => line === MESSAGE)).toHaveLength(1)
    expect(lines.slice(-2)).toEqual([MESSAGE, 'draw it'])
  })

  // The two braces and the four marks that look like one; then marks that a person does not see: a tag letter, a space of no width, a soft hyphen, a mark of a note between lines, a selector of a variant, a separator of vowels, a filler.
  const NOT_SAID: Array<[string, string]> = [
    ['braces around words', `${mark(0x7b)}your one sentence${mark(0x7d)}.yml`],
    ['an opening brace alone', `a${mark(0x7b)}b.yml`],
    ['a closing brace alone', `a${mark(0x7d)}b.yml`],
    ['both braces', `a${mark(0x7b)}b${mark(0x7d)}c.yml`],
    ['a wide opening brace, U+FF5B', `a${mark(0xff5b)}b.yml`],
    ['a wide closing brace, U+FF5D', `a${mark(0xff5d)}b.yml`],
    ['a small opening brace, U+FE5B', `a${mark(0xfe5b)}b.yml`],
    ['a small closing brace, U+FE5C', `a${mark(0xfe5c)}b.yml`],
    ['a tag letter, U+E0041', `deploy.yml${mark(0xe0041)}`],
    ['U+200B', `deploy${mark(0x200b)}.yml`],
    ['U+00AD', `deploy${mark(0xad)}.yml`],
    ['U+FFF9', `deploy${mark(0xfff9)}.yml`],
    ['U+FE00', `deploy${mark(0xfe00)}.yml`],
    ['U+180E', `deploy${mark(0x180e)}.yml`],
    ['U+3164', `deploy${mark(0x3164)}.yml`],
  ]

  it.each(NOT_SAID)('a name with a brace or with a mark that is not seen gets no block: the agent is told what a message without the guide is told, to the letter (%s)', (_, name) => {
    expect(drawLines([text(name)])).toEqual([])
    expect(theBlockCanSay(cleanName(name))).toBe(false)
    const prompt = turnPrompt({ ...base, messageFiles: [text(name)] })
    expect(prompt).toBe(turnPrompt({ ...base, messageFiles: bare([text(name)]) }))
    expect(prompt).not.toContain(CHAT_HEAD_BEGINS)
    expect(prompt.split('\n').slice(-4)).toEqual([`- ${showWhole(name)} (842 bytes)`, '', MESSAGE, 'draw it'])
  })

  it('every mark of the first 65,536 and every tag in a name: the whole block or none, and none only for a brace or for a mark that the list writes by its number', () => {
    const braces = [0x7b, 0x7d, 0xff5b, 0xff5d, 0xfe5b, 0xfe5c]
    const wrong: string[] = []
    let none = 0
    for (let point = 0; point <= 0xe0fff; point = point === 0xffff ? 0xe0000 : point + 1) {
      const name = `a${mark(point)}b.yml`
      const kept = cleanName(name)
      const block = drawLines([text(name)])
      if (braces.includes(point) || showWhole(kept) !== JSON.stringify(kept)) {
        none += 1
        if (block.length > 0) wrong.push(`U+${point.toString(16)} has a block`)
      } else if (block.join('\n') !== wholeBlock(kept).join('\n')) wrong.push(`U+${point.toString(16)} has not the whole block`)
    }
    expect(wrong).toEqual([])
    expect(none).toBeGreaterThan(4096)
  })

  it('answers the name that the block says, or nothing where no block is told: the one place that decides it', () => {
    expect(drawnName([text('slip.yml')])).toBe('slip.yml')
    expect(drawnName([text('  slip.yml  ')])).toBe(cleanName('  slip.yml  '))
    expect(drawnName([])).toBeNull()
    expect(drawnName([other('slip.pdf')])).toBeNull()
    expect(drawnName([text('slip.yml'), text('bisque.md')])).toBeNull()
    expect(drawnName(bare([{ under: 'slip.yml', size: 842 }]))).toBeNull()
    expect(drawnName([text(`sl${mark(0x7b)}ip.yml`)])).toBeNull()
    for (const files of [[text('slip.yml')], [other('slip.pdf')], [text('slip.yml'), text('bisque.md')], [text(`sl${mark(0x7b)}ip.yml`)]]) expect(drawLines(files).length > 0).toBe(drawnName(files) !== null)
  })
})
