import { describe, expect, it } from 'vitest'
import { barPasses, givesWayOnDrawing, MESSAGES_NEVER_UNDER, NOT_OF_THE_ROOM, RANKS, READ_AS_FIXED, rankOf } from './ranks'
import { BAR_PASSES_OVER } from './testkit'

/** The table of ranks, rank by rank: what the room does with each thing. */
const TABLE: ReadonlyArray<{ rank: number; how: string; ids: readonly string[] }> = [
  { rank: 1, how: 'read', ids: ['view-bar', 'breadcrumb', 'visited-arrows', 'playback-bar', 'side-door', 'flow-bar', 'flow-marks', 'phases-bar', 'phases-window-moved', 'phases-chip', 'phase-plate', 'showing-count', 'presenting-bar', 'mode-note'] },
  { rank: 2, how: 'read', ids: ['open-card', 'tutorial-card', 'run-debug-card', 'watch-window', 'view-card', 'legend', 'welcome', 'picture-viewer', 'layers-hidden'] },
  { rank: 3, how: 'input', ids: ['selection-shape', 'name-in-hand', 'here-marker', 'break-marks', 'start-end-flags', 'handles'] },
  { rank: 4, how: 'read', ids: ['rim-plate', 'layer-eyes'] },
  { rank: 5, how: 'placed', ids: ['selection-bar'] },
  { rank: 6, how: 'placed', ids: ['voice-sign'] },
  { rank: 6, how: 'read', ids: ['voice-sign-room', 'layer-sign', 'flag-count', 'offers', 'from-file-plate', 'agent-sign'] },
  { rank: 7, how: 'notPlaced', ids: ['shape-names', 'shape-lines', 'run-plates', 'caption', 'carry-words', 'drop-into-plate', 'lane-names', 'aws-sign', 'decision-marks', 'change-flags'] },
  { rank: 7, how: 'read', ids: ['line-sign'] },
  { rank: 8, how: 'read', ids: ['hover-card', 'hover-card-held', 'watch-hover'] },
  { rank: 9, how: 'ownRule', ids: ['messages'] },
]

const ranked = [...RANKS.map((row) => ({ ...row, how: row.as as string })), ...READ_AS_FIXED.map((row) => ({ ...row, how: 'read' }))]

describe('the list of who gives way', () => {
  it('names every thing in exactly one of its three lists', () => {
    const ids = [...RANKS, ...READ_AS_FIXED, ...NOT_OF_THE_ROOM].map((row) => row.id)
    expect(ids.filter((id, at) => ids.indexOf(id) !== at)).toEqual([])
  })

  it('says the same as the table of the brief, rank by rank', () => {
    const said = TABLE.map(({ rank, how }) => ({ rank, how, ids: ranked.filter((row) => row.rank === rank && row.how === how).map((row) => row.id) }))
    expect(said).toEqual(TABLE.map((row) => ({ ...row, ids: expect.arrayContaining([...row.ids]) })))
    expect(ranked).toHaveLength(TABLE.flatMap((row) => row.ids).length)
  })

  it('gives every ranked thing a plain name, how it moves and what brings it up', () => {
    const bare = ranked.filter((row) => !row.name || !row.moves || !row.shownBy?.axis || !row.shownBy?.value)
    expect(bare.map((row) => row.id)).toEqual([])
  })

  it('says of every thing outside the room why it is outside', () => {
    expect(NOT_OF_THE_ROOM.filter((row) => !row.name || !row.why).map((row) => row.id)).toEqual([])
  })

  it('reads every fixed thing by a selector of the page, by a book of the scene or by how the scene names it', () => {
    const unread = READ_AS_FIXED.filter((row) => !('selector' in row.read ? row.read.selector : 'book' in row.read ? row.read.book : row.read.scene))
    expect(unread.map((row) => row.id)).toEqual([])
  })

  it('keeps a message off ranked things alone, each named once', () => {
    const known = new Set(ranked.map((row) => row.id))
    expect(MESSAGES_NEVER_UNDER.filter((id) => !known.has(id))).toEqual([])
    expect(new Set(MESSAGES_NEVER_UNDER).size).toBe(MESSAGES_NEVER_UNDER.length)
  })

  it("reads Basic's flow bar by its toolbar, which stands at all times, and by its readout, there while a flow plays", () => {
    const row = READ_AS_FIXED.find((one) => one.id === 'flow-bar')
    expect(row && 'selector' in row.read ? row.read.selector.split(', ') : []).toEqual(['.flowbar__bar', '.flowbar__readout'])
  })

  // Which words the messages' list has is held against the page's own line by tries/messagesKeepOff.test.ts, on whatever base this folder is laid: here only what holds on every base.
  it('keeps a message off the plate of a phase and the sign before a room, and off the card at a pointer only once it takes presses', () => {
    expect(MESSAGES_NEVER_UNDER).toEqual(expect.arrayContaining(['phase-plate', 'voice-sign-room', 'hover-card-held']))
    expect(MESSAGES_NEVER_UNDER).not.toContain('hover-card')
  })

  it('reads the icons on a line where the scene names them, as words of the drawing: rank 7, no press, under no selector of the page', () => {
    expect(READ_AS_FIXED.find((row) => row.id === 'line-sign')).toMatchObject({ rank: 7, pressable: false, fit: 'over', read: { scene: 'line-sign:' } })
  })

  it('reads the list of layers hidden here where its sheet puts it: rank 2, pressed, a fit frames the drawing as if it were not there, names and the bar over a selection keep off it, and a message may lie on it', () => {
    const row = READ_AS_FIXED.find((one) => one.id === 'layers-hidden')
    expect(row).toEqual({ id: 'layers-hidden', rank: 2, name: 'the list of layers hidden here', read: { selector: '.layers-hidden' }, pressable: true, fit: 'over', names: 'keepOff', moves: 'never', shownBy: { axis: 'what is brought up', value: 'a layer hidden here' } })
    expect([READ_AS_FIXED.findIndex((one) => one.id === 'layers-hidden') - READ_AS_FIXED.findIndex((one) => one.id === 'picture-viewer'), barPasses('layers-hidden'), MESSAGES_NEVER_UNDER.includes('layers-hidden')]).toEqual([1, false, false])
  })

  it('places the bar over a selection after what it gives way to and before what gives way to it', () => {
    expect(rankOf('selection-bar')).toBe(5)
    expect(rankOf('rim-plate')).toBeLessThan(rankOf('selection-bar'))
    expect(rankOf('voice-sign')).toBeGreaterThan(rankOf('selection-bar'))
    expect(rankOf('messages')).toBe(Math.max(...ranked.map((row) => row.rank)))
  })
})

describe("what the bar over a selection passes over", () => {
  it("is every read thing of main that main's bar never kept off and no look saw a fault of, and no other: not the two such things of the tree alone, the card that steps work and the plate \"from a file\"; and the watch window of a paused run, which nothing steps for", () => {
    expect(READ_AS_FIXED.map((row) => row.id).filter(barPasses)).toEqual(BAR_PASSES_OVER)
  })
})

describe("what a link's plate gives way to (rule 3)", () => {
  const givesWayTo = READ_AS_FIXED.filter((row) => givesWayOnDrawing('rim-plate', row.id)).map((row) => row.id)

  it("is every read thing before it that the drawing's words keep off, and the layer's eye of its own rank, each by name", () => {
    expect(givesWayTo).toEqual(['view-bar', 'breadcrumb', 'visited-arrows', 'playback-bar', 'side-door', 'flow-bar', 'flow-marks', 'phases-bar', 'phases-window-moved', 'phases-chip', 'showing-count', 'open-card', 'tutorial-card', 'run-debug-card', 'view-card', 'legend', 'welcome', 'layers-hidden', 'layer-eyes'])
  })

  it('is never itself, nor a thing before it that the drawing passes under: the plate that names a phase, the presenting bar, the note of a mode, the picture viewer', () => {
    for (const id of ['rim-plate', 'phase-plate', 'presenting-bar', 'mode-note', 'picture-viewer'] as const) expect(givesWayOnDrawing('rim-plate', id), id).toBe(false)
  })

  it('is no thing ranked after it, each by name', () => {
    const after = READ_AS_FIXED.filter((row) => row.rank > rankOf('rim-plate')).map((row) => row.id)
    expect(after).toEqual(['voice-sign-room', 'layer-sign', 'flag-count', 'offers', 'from-file-plate', 'agent-sign', 'line-sign', 'hover-card', 'hover-card-held', 'watch-hover'])
    for (const id of after) expect(givesWayOnDrawing('rim-plate', id), id).toBe(false)
  })
})
