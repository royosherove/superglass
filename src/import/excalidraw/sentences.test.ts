import { describe, expect, it } from 'vitest'
import { NAME } from '../../name.mjs'
import { IMPORT_LIMITS } from '../limits'
import { keptSays, openedSays, refusedSays } from '../words'
import { excalidraw } from './format'
import { importer } from './index'
import { arrow, box, bytesOf, frame, scene, shape, text } from './testing/file'
import { sample } from './testing/sample'

/** What a person reads of an Excalidraw file: the sentences of every import, made from the row of the format and from what its reader answers. */

interface Told {
  /** By File, Open diagram: of a file that opened, or of one that did not. */
  opened: string
  /** By the command and by an agent's tool, of a file that did not open. */
  made?: string
  /** After the sentence of the file shape, of a file that a drop keeps. */
  kept?: string
}

async function told(written: string, name: string): Promise<Told> {
  const bytes = bytesOf(written)
  const answer = await importer.read(bytes, name)
  if (!('refused' in answer)) return { opened: openedSays(excalidraw, name, answer, importer) }
  const file = { name, bytes: bytes.length }
  return {
    opened: refusedSays(excalidraw, file, answer.refused, 'opened', importer),
    made: refusedSays(excalidraw, file, answer.refused, 'made', importer),
    kept: keptSays(excalidraw, bytes.length, answer.refused, importer),
  }
}

const boxes = (count: number, more = {}): unknown[] => Array.from({ length: count }, (_, at) => box(`b${at}`, at * 200, 0, more))
const half = (written: string): string => written.slice(0, written.length / 2)

/** A word that every text of a file below is made of: no sentence may hold it. */
const WORD = 'Zebra'
/** A drawing that says the word wherever a file holds words, with something of every kind that is left out. */
const WORDY = scene(
  [
    box(`${WORD}-a`, 0, 0, { link: `https://${WORD}.example`, groupIds: [`${WORD}-inner`, `${WORD}-outer`], customData: { note: WORD } }),
    text(`${WORD}-t`, WORD, { containerId: `${WORD}-a` }),
    box(`${WORD}-b`, 400, 0),
    frame(`${WORD}-f`, WORD, 800, 0, 300, 300),
    text(`${WORD}-loose`, `${WORD} ${WORD}`, { x: 0, y: 400 }),
    arrow(`${WORD}-ab`, `${WORD}-a`, `${WORD}-b`, { startArrowhead: WORD }),
    arrow(`${WORD}-nowhere`, null, null, { x: 5000, y: 5000, points: [[0, 0], [10, 0]] }),
    shape('line', `${WORD}-line`, 0, 600),
    shape('embeddable', `${WORD}-web`, 400, 600, { link: `https://${WORD}.example/embed` }),
    shape('image', `${WORD}-picture`, 800, 600, { fileId: WORD }),
    shape(WORD, `${WORD}-other`, 0, 900),
  ],
  { source: `https://${WORD}.example`, appState: { name: WORD }, files: { [WORD]: { dataURL: WORD } } },
)

describe('what a person is told of an Excalidraw file', () => {
  it('says of the sample that it was opened in the colours of the app, and names nothing that was left out', async () => {
    expect(await told(new TextDecoder().decode(sample.bytes), sample.name)).toEqual({ opened: `Opened “plan.excalidraw” as a new diagram, in ${NAME.display}'s own colours. The Excalidraw file stays as it is.` })
  })

  it('says how many shapes a file of 1,001 boxes holds, and how many are the most', async () => {
    expect(await told(scene(boxes(IMPORT_LIMITS.ofEach + 1)), 'wall.excalidraw')).toEqual({
      opened: '“wall.excalidraw” holds 1,001 shapes and zones together, and 1,000 is the most that is opened, so nothing was opened.',
      made: '“wall.excalidraw” holds 1,001 shapes and zones together, and 1,000 is the most that is opened, so nothing was made.',
      kept: 'It holds 1,001 shapes and zones together, and 1,000 is the most that is opened, so it was kept as a file.',
    })
  })

  it.each([
    ['its type', scene([], { type: 'excalidrawlib', libraryItems: [] }), 'kit.json'],
    ['the ending of its name', JSON.stringify({ version: 1, library: [[box('a', 0, 0)]] }), 'Kit.ExcalidrawLib'],
  ])('says of a library that is known by %s that it is one, in the words of each door', async (_by, written, name) => {
    expect(await told(written, name)).toEqual({
      opened: `“${name}” is a library of Excalidraw shapes, not a drawing, so nothing was opened.`,
      made: `“${name}” is a library of Excalidraw shapes, not a drawing, so nothing was made.`,
      kept: 'It is a library of Excalidraw shapes, not a drawing, so it was kept as a file.',
    })
  })

  it('opens a drawing whose name ends as a library ends: the type says what the file is', async () => {
    expect((await told(scene([box('a', 0, 0)]), 'kit.excalidrawlib')).opened).toMatch(/^Opened “kit\.excalidrawlib” as a new diagram/)
  })

  it('says of a JSON of another kind that it is no Excalidraw drawing, and of half a file that the file is damaged', async () => {
    const whole = scene(boxes(3))
    expect([await told(scene(boxes(3), { type: 'other' }), 'other.excalidraw'), await told(half(whole), 'half.excalidraw')]).toEqual([
      {
        opened: '“other.excalidraw” is not an Excalidraw drawing, so nothing was opened.',
        made: '“other.excalidraw” is not an Excalidraw drawing, so nothing was made.',
        kept: 'It is not an Excalidraw drawing, so it was kept as a file.',
      },
      {
        opened: '“half.excalidraw” is an Excalidraw drawing, but the file is damaged or incomplete, so nothing was opened.',
        made: '“half.excalidraw” is an Excalidraw drawing, but the file is damaged or incomplete, so nothing was made.',
        kept: 'It is an Excalidraw drawing, but the file is damaged or incomplete, so it was kept as a file.',
      },
    ])
  })

  it('says what was left out of a drawing by its counts alone', async () => {
    expect((await told(WORDY, 'plan.excalidraw')).opened).toBe(
      `Opened “plan.excalidraw” as a new diagram, in ${NAME.display}'s own colours. Left out: links and details of 2 shapes; 1 picture, now a plain box; 1 web embed, now a plain box; 1 arrowhead of another kind, now a plain arrow; 1 arrow that ends on no shape; 1 group inside a group, merged into it; 1 other thing that was not read; 1 line or drawing by hand. The Excalidraw file stays as it is.`,
    )
  })

  it.each([
    ['is opened', WORDY],
    ['holds more shapes than are opened', scene(boxes(IMPORT_LIMITS.ofEach + 1, { link: WORD }), { source: WORD })],
    ['is a library', scene([], { type: `excalidraw/${WORD}`, libraryItems: [WORD] })],
    ['is a JSON of another kind', JSON.stringify({ type: WORD, elements: [text('t', WORD)] })],
    ['is cut in half', half(WORDY)],
    ['has nothing drawn on it', scene([text('t', '   ', { link: WORD })], { source: WORD })],
  ])('holds no word from inside a file that %s in any sentence', async (_what, written) => {
    const said = Object.values(await told(written, 'plan.excalidraw')).join(' ')
    expect(said.toLowerCase()).not.toContain(WORD.toLowerCase())
  })
})
