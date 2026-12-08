import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { sourcesOf } from '../../testing/imports'
import { layOutNames } from '../names/nameRules'
import type { NameAsk, NameStage } from '../names/nameRules'
import { ROOM_HEARS } from './room'

/**
 * WHAT REACTS TO THE ROOM IS NOT READ BY THE ROOM. The room's pass is told
 * from four books of the scene (`ROOM_HEARS`); a file that WRITES one of them and READS the room, the bars of
 * the stage or the bar over a selection closes a ring: the bar moves the name, the name the pin, the pin the
 * bar, each one drawing later, without end. The two lists below are what is known on the room's first day,
 * each row with why. They may only grow shorter: a new reader fails here, and so does a row that is cured and
 * still written.
 */

const onDisk = (path: string): URL => new URL(`../../../${path}`, import.meta.url)
const source = (path: string): string => readFileSync(onDisk(path), 'utf8')

/** A file reads the room or the bars: the room's own folders, the reading of the page's bars, a toolbar by its selector. */
const READS_THE_ROOM = [/stageRoom/, /stageBars\(/, /\[role="toolbar"\]/, /\.seltool/, /selection-toolbar/]

const reads = (text: string): boolean => READS_THE_ROOM.some((word) => word.test(text))

/** The scene's files that write a book the room hears AND read the room or the bars. */
const KNOWN_IN_THE_SCENE = [
  {
    file: 'src/scene/names/ShapeNames.tsx',
    writes: 'handAsDrawn',
    why: 'the OTHER names go on stepping aside for the bars of the stage, the bar over a selection among them (`stageBars`); the name of a selected shape is laid out without the bar over its own selection (`ownBar`: the cases at the foot of this file), so the name the room hears never answers the bar',
  },
] as const

/**
 * The page's files that both SAY a bar of the stage and READ the bars: each could answer another that answers
 * it. `namesTheBar`: it names the bar over a selection, to leave it out. ONE list for the tree and for main: a
 * row whose file a checkout does not have is passed over there (the card that steps work is not on main yet).
 */
const WRITTEN_FOR_THE_PAGE = [
  { file: 'src/ui/factory/Legend.tsx', namesTheBar: true, why: 'the legend keeps off the other cards and leaves the bar over a selection out (`SELECTION_BAR`)' },
  { file: 'src/ui/factory/Welcome.tsx', namesTheBar: true, why: 'the welcome card steps down under the other bars and leaves the bar over a selection out (`seltool`)' },
  { file: 'src/ui/runDebug/RunDebugCard.tsx', namesTheBar: false, why: 'the card that steps work reads every bar, the bar over a selection among them: for its seat, through the table of tries' },
  { file: 'src/ui/tutorials/cardPage.ts', namesTheBar: false, why: 'a tutorial’s card reads every bar, the bar over a selection among them: for its seat, through the table of tries' },
] as const
const KNOWN_ON_THE_PAGE = WRITTEN_FOR_THE_PAGE.filter((row) => existsSync(onDisk(row.file)))

describe('what reacts to the room is not read by the room', () => {
  const scene = sourcesOf('src/scene').filter((file) => !file.startsWith('src/scene/stageRoom/'))

  it('finds one writer for each book the pass is told from', () => {
    for (const book of ROOM_HEARS) {
      expect(
        scene.filter((file) => source(file).includes(`setTextBoxes('${book}'`)),
        `the writers of '${book}'`,
      ).toHaveLength(1)
    }
  })

  it('lets no file that writes such a book read the room or the bars, but for the written list', () => {
    const found = scene.flatMap((file) => {
      const text = source(file)
      const writes = ROOM_HEARS.filter((book) => text.includes(`setTextBoxes('${book}'`))
      return writes.length > 0 && reads(text) ? writes.map((book) => `${file} writes '${book}'`) : []
    })
    expect(found).toEqual(KNOWN_IN_THE_SCENE.map((row) => `${row.file} writes '${row.writes}'`))
  })

  it('gives the pin its place by its own shape alone: the neighbours are read for its picture, never for where it stands', () => {
    const marker = source('src/scene/hereMarker/HereMarker.tsx')
    // `neighbours.ts` reads the names and the lines of the OTHER shapes (the books 'hand', 'names', 'badges'): what the marker is seen through.
    const uses = marker.split('\n').filter((line) => line.includes('neighboursSeen('))
    expect(uses).toHaveLength(1)
    expect(uses[0].trim().startsWith('const through =')).toBe(true)
    const standing = marker.split('\n').filter((line) => line.includes('standingOf('))
    expect(standing).toHaveLength(1)
    expect(standing[0]).not.toMatch(/neighbours|through/)
    expect(reads(source('src/scene/hereMarker/neighbours.ts'))).toBe(false)
  })
})

describe('on the page: who both says a bar of the stage and reads the bars', () => {
  const says = (text: string): boolean => text.includes('data-stage-bar') && (/stageBars\(/.test(text) || /\[role="toolbar"\]/.test(text))

  it('is the written list and no file more', () => {
    expect(sourcesOf('src/ui').filter((file) => says(source(file)))).toEqual(KNOWN_ON_THE_PAGE.map((row) => row.file))
  })

  it('says of each whether it names the bar over a selection, to leave it out', () => {
    for (const row of KNOWN_ON_THE_PAGE) expect(/seltool|selection-toolbar/.test(source(row.file)), row.file).toBe(row.namesTheBar)
  })
})

describe('the ring is cut at the name: the name of a selected shape is laid out without the bar over its own selection', () => {
  const asked = (id: string, x: number, more: Partial<NameAsk> = {}): NameAsk => ({ id, width: 48, height: 19, lies: 'under', shape: { x, y: 100, width: 24, height: 24 }, ...more })
  const a = asked('a', 100)
  const b = asked('b', 300, { hand: true })
  /** The bar over a selection as the reading of a quarter second ago has it: under both shapes, where their names stand. */
  const read = { x: 60, y: 124, width: 320, height: 30 }
  const stageWith = (ownBar: NameStage['ownBar']): NameStage => ({ frame: { width: 932, height: 614 }, before: [read], signs: [], tabs: [], lines: [], shapes: [a, b].map((entry) => ({ id: entry.id, box: entry.shape })), ownBar })
  const placesOn = (stage: NameStage): Record<string, string | undefined> => {
    const layout = layOutNames([b, a], stage)
    return Object.fromEntries([a, b].map((entry) => [entry.id, layout.names.get(entry.id)?.place]))
  }

  it('with a reading a quarter second old and a bar that has just moved, the layout of the name in hand holds no box of the bar', () => {
    // `b` is selected. Wherever the bar stands on the page by now, the layout is told the box of the reading itself: the name of `b` stands
    // where it stands with no bar at all, and the name of `a`, which is not selected, steps aside as ever.
    expect(placesOn(stageWith({ box: read, over: new Set(['b']) }))).toEqual({ b: 'under', a: 'over' })
  })

  it('a name in hand goes on stepping aside for a bar that is not its own selection’s', () => {
    expect(placesOn(stageWith(null)).b).not.toBe('under')
    expect(placesOn(stageWith({ box: read, over: new Set(['a']) })).b).not.toBe('under')
  })

  it('the room hears the name in hand where the SECOND layout drew it: a line as drawn takes it from the place the first layout said', () => {
    // `b` alone, in hand: the first layout stands its name under its shape, and says so in the book 'hand'.
    const bare: NameStage = { ...stageWith(null), before: [] }
    const first = layOutNames([b], bare, { phase: 'first' })
    const said = first.names.get('b')!
    expect(said.place).toBe('under')
    // The line of another shape is drawn on that place: the second layout of the same drawing moves the name, and the plate stands THERE.
    const second = layOutNames([b], { ...bare, lines: [{ id: 'a', box: said.box }] }, { phase: 'second', from: first })
    const drawn = second.names.get('b')!
    expect(drawn.place).not.toBe('under')
    expect(Math.abs(drawn.box.y - said.box.y)).toBeGreaterThan(2)
    // So the names say a book of their own after the second layout, from what each plate shows, and the room hears that one.
    const names = source('src/scene/names/ShapeNames.tsx')
    expect(names).toMatch(/if \(next\.put\.hand\) inHand\.push\(next\.put\.box\)/)
    expect(names.match(/setTextBoxes\('handAsDrawn', inHand\)/g)).toHaveLength(1)
    expect(names.indexOf("setTextBoxes('handAsDrawn', inHand)")).toBeGreaterThan(names.indexOf('const layOutSecond ='))
    expect([...ROOM_HEARS]).toContain('handAsDrawn')
  })

  it('the drawing tells the layout the box of the same reading as the other bars, never the bar’s box on the page', () => {
    const names = source('src/scene/names/ShapeNames.tsx')
    expect(names).toMatch(/const bar = selectionBarRead\(\)\n\s+const stage: NameStage = \{[^\n]*ownBar: bar && \{ box: bar, over: new Set\(ui\.selection\.nodeIds\) \}/)
    expect(names).not.toMatch(/SELECTION_BAR|seltool|selection-toolbar/)
  })
})

describe("a link's plate is said to the room by one declaration and drawn where the room answers", () => {
  it('names two words of the room and no other: `declareOnDrawing` and `placedOnDrawing`', () => {
    const rim = source('src/scene/inside/RimArrows.tsx')
    const fromTheRoom = rim.split('\n').filter((line) => /from '.*stageRoom/.test(line))
    expect(fromTheRoom).toEqual(["import { declareOnDrawing, placedOnDrawing } from '../stageRoom/room'"])
    expect(rim).toContain("declareOnDrawing('rim-plate', ")
    expect(rim).toContain("placedOnDrawing('rim-plate', ")
  })

  /**
   * Who reads where the drawing's words and plates were DRAWN (`textBoxes`, which holds the book 'doors', and the
   * page's reader, which reads each book of a row). A plate is drawn off what it gives way to; a thing a plate
   * gives way to that stood by where the plates were drawn would close a ring. None of these is such a thing's:
   * the cards at a pointer and the offers are ranked after a plate, the others are the drawing's own words.
   */
  const READ_WHERE_PLATES_ARE_DRAWN = [
    'src/scene/factory/ConnectorTags.tsx',
    'src/scene/factory/StationBadges.tsx',
    'src/scene/inside/EndMarks.tsx',
    'src/scene/names/ShapeNames.tsx',
    'src/scene/nodes/onShape.ts',
    'src/scene/stageRoom/fixedOnPage.ts',
    'src/ui/runWatch/WatchHover.tsx',
    'src/ui/suggest/seen.ts',
    'src/ui/whatIs/WhatIsCard.tsx',
  ]

  it('is read where it is drawn by the written list of files and no file more', () => {
    const readers = sourcesOf('src').filter((file) => {
      if (file === 'src/scene/factory/stageText.ts') return false
      const text = source(file)
      return text.includes('textBoxes(') || text.includes("textBoxesOf('doors')") || text.includes('textBoxesOf(row.read.book)')
    })
    expect(readers.sort()).toEqual(READ_WHERE_PLATES_ARE_DRAWN)
  })
})
