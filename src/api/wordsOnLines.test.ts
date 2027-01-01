import { describe, expect, it } from 'vitest'
import { exactRoutes } from '../geometry/routing'
import { visibleEdges } from '../model/layers'
import type { ArchDocument } from '../model/types'
import { checkReport } from './check'
import type { CheckNote } from './check'
import { roomOnLine } from './labelRoom'
import { applyOps, createFromOps } from './ops'
import { burdenOf, drawnLines, linesUnder } from './wordsOnLines'

/** What the words of a connector lie on in the flat view beside shapes and other words, and the note of it. */

type Raw = Record<string, unknown>

const box = (id: string, x: number, z: number, more: Raw = {}): Raw => ({ op: 'addShape', id, kind: 'roundedBox', label: id, position: { x, z }, size: { width: 80, depth: 40 }, ...more })
const join = (id: string, from: string, to: string, label = ''): Raw => ({ op: 'connect', id, from, to, routing: 'straight', ...(label && { label }) })
const made = (...ops: Raw[]): ArchDocument => createFromOps('Bicycle shop', ops).doc
const onLine = (doc: ArchDocument): CheckNote[] => (checkReport(doc).notes ?? []).filter(({ kind }) => kind === 'words-on-line')

/** A line from the till to the office with its words in the middle, and so many lines that cross it there. */
const crossed = (by = 1, length = 800): ArchDocument =>
  made(
    box('till', 0, 0), box('office', length, 0), join('bill', 'till', 'office', 'bill for the brakes'),
    ...Array.from({ length: by }, (_, i) => i * 20).flatMap((at, i) => [box(`stand${i}`, length / 2 + at * 5, -300), box(`shed${i}`, length / 2 - at * 5, 300), join(`wheel${i}`, `stand${i}`, `shed${i}`)]),
  )

describe('what words lie on', () => {
  it('is the line of another connector and each arrowhead, and a head counts for more', () => {
    const doc = crossed()
    const drawn = drawnLines(visibleEdges(doc), exactRoutes(doc))
    const at = (x: number, z: number) => ({ minX: x - 30, maxX: x + 30, minZ: z - 8, maxZ: z + 8 })
    expect(linesUnder(at(400, 0), 'bill', drawn)).toEqual(['wheel0'])
    expect(linesUnder(at(200, 0), 'bill', drawn)).toEqual([])
    const [nothing, line, head] = [at(200, 0), at(400, 0), at(740, 0)].map((words) => burdenOf(words, 'bill', drawn))
    expect(nothing).toBe(0)
    expect(line).toBeGreaterThan(nothing)
    expect(head).toBeGreaterThan(line)
  })

  it('puts the places off the line of another before those on it, and keeps all of them', () => {
    const places = roomOnLine(crossed(), 'bill')
    expect(places[0]).not.toBe(0.5)
    expect(places).toContain(0.5)
    expect(places.indexOf(0.5)).toBeGreaterThan(places.indexOf(0.3))
  })
})

describe('words on the line of another connector', () => {
  it('are a note with the two connectors, and its operation takes them off', () => {
    const doc = crossed()
    expect(checkReport(doc).findings).toEqual([])
    const [note, ...more] = onLine(doc)
    expect(more).toEqual([])
    expect(note).toMatchObject({ shapes: [], connectors: ['bill', 'wheel0'] })
    expect(note.message).toMatch(/^The words of bill "bill for the brakes" .* lie on the line of wheel0 .*\. Send \{.*\}: it then lies on no other line\.$/)
    expect(onLine(applyOps(doc, [JSON.parse(/\{.*\}/.exec(note.message)![0])]).doc)).toEqual([])
  })

  it('are not named where the other line runs along their own', () => {
    expect(onLine(made(box('till', 0, 0), box('office', 800, 0), box('shed', 1200, 0), join('bill', 'till', 'office', 'paid'), { ...join('wheel', 'till', 'shed'), waypoints: [{ x: 700, z: 0 }, { x: 750, z: 100 }] }))).toEqual([])
  })

  it('say that no place is free where that is so', () => {
    const [note] = onLine(crossed(1, 260))
    expect(note.message).toMatch(/ No place along its own line is free: make room, or use fewer words\.$/)
  })

  it('are one note where they are more than five', () => {
    const rows = Array.from({ length: 6 }, (_, i) => i).flatMap((i) => [box(`till${i}`, 0, i * 80), box(`office${i}`, 800, i * 80), join(`bill${i}`, `till${i}`, `office${i}`, 'paid in coins')])
    const notes = onLine(made(...rows, box('stand', 400, -200), box('shed', 400, 700), join('wheel', 'stand', 'shed')))
    expect(notes).toHaveLength(1)
    expect(notes[0].connectors).toEqual([0, 1, 2, 3, 4, 5].map((i) => `bill${i}`))
    expect(notes[0].message).toMatch(/^The words of 6 connectors lie on the line of another: bill0 on wheel, .* and 3 more\. /)
  })
})
