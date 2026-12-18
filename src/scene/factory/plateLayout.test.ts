import { describe, expect, it } from 'vitest'
import { CALLOUT_APART, CALLOUT_INSIDE, CALLOUT_TAIL, clearCorner, cornerBox, cornersToTry, placeCallouts, PLATES_ALWAYS, PLATES_MOST, platesInOrder, seenInFrame, wrapText } from './plateLayout'
import type { Box, CalloutAsk } from './plateLayout'

/** Every character is 6 wide. */
const measure = (text: string): number => text.length * 6

describe('wrapText', () => {
  it('keeps a short text on one line', () => {
    expect(wrapText('The reviewer is busy', 200, measure)).toEqual(['The reviewer is busy'])
  })

  it('breaks between words, and never wider than the line', () => {
    const lines = wrapText('Three pull requests wait for one reviewer until Monday', 120, measure)
    expect(lines.length).toBeGreaterThan(1)
    for (const line of lines) expect(measure(line)).toBeLessThanOrEqual(120)
    expect(lines.join(' ')).toBe('Three pull requests wait for one reviewer until Monday')
  })

  it('ends what does not fit in an ellipsis', () => {
    const lines = wrapText('Three pull requests wait for one reviewer until Monday morning comes round', 120, measure, 2)
    expect(lines).toHaveLength(2)
    expect(lines[1].endsWith('…')).toBe(true)
    expect(measure(lines[1])).toBeLessThanOrEqual(120)
  })

  it('cuts a word that is wider than a line', () => {
    const lines = wrapText('a-very-long-identifier-with-no-spaces-at-all', 60, measure)
    expect(lines.length).toBeGreaterThan(1)
    for (const line of lines) expect(measure(line)).toBeLessThanOrEqual(60)
    expect(lines.join('')).toBe('a-very-long-identifier-with-no-spaces-at-all')
  })

  it('folds white space and gives nothing for nothing', () => {
    expect(wrapText('  two \t  words  ', 200, measure)).toEqual(['two words'])
    expect(wrapText('   ', 200, measure)).toEqual([])
    expect(wrapText(' \n \n ', 200, measure)).toEqual([])
    expect(wrapText('words', 0, measure)).toEqual([])
  })

  it('starts a new line at a line break, and wraps each paragraph by itself', () => {
    expect(wrapText('9 min, failed\nThe work ended here', 200, measure)).toEqual(['9 min, failed', 'The work ended here'])
    expect(wrapText('one\r\n\n  two  ', 200, measure)).toEqual(['one', 'two'])
    // 20 characters to a line: the first paragraph takes two lines, the second starts a third.
    expect(wrapText('Three pull requests wait here\nUntil Monday', 120, measure)).toEqual(['Three pull requests', 'wait here', 'Until Monday'])
  })

  it('counts the lines of every paragraph against the limit', () => {
    const lines = wrapText('one\ntwo\nthree', 200, measure, 2)
    expect(lines).toEqual(['one', 'two…'])
    expect(wrapText('one\ntwo', 200, measure, 2)).toEqual(['one', 'two'])
    expect(wrapText('Three pull requests wait here\nUntil Monday', 120, measure, 2)).toEqual(['Three pull requests', 'wait here…'])
  })
})

function overlap(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
}

const ask = (x: number, y: number, more: Partial<CalloutAsk> = {}): CalloutAsk => ({ avoid: { x, y, width: 100, height: 50 }, width: 120, height: 40, ...more })

describe('placeCallouts', () => {
  it('puts a callout above what it is pinned to, its tail pointing down at it', () => {
    const [place] = placeCallouts([ask(200, 300)])
    expect(place).toEqual({ x: 250 - 60, y: 300 - CALLOUT_TAIL - 40, tail: 'down', tailAt: 0.5 })
  })

  it('moves the second of two that would overlap to the side, and leaves the first where it was', () => {
    const asks = [ask(200, 300), ask(260, 300)]
    const [first, second] = placeCallouts(asks)
    expect(first).toEqual(placeCallouts([asks[0]])[0])
    expect(second.tail).not.toBe('down')
    const a = { x: first.x, y: first.y, width: 120, height: 40 }
    const b = { x: second.x, y: second.y, width: 120, height: 40 }
    expect(overlap(a, b)).toBe(false)
  })

  it('keeps every plate clear of the others and of what they are pinned to, however many crowd one place', () => {
    const asks = Array.from({ length: 6 }, (_, i) => ask(200 + i * 30, 300 + (i % 2) * 20))
    const places = placeCallouts(asks)
    const boxes = places.map((place, i) => ({ x: place.x, y: place.y, width: asks[i].width, height: asks[i].height }))
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i], boxes[j])).toBe(false)
      // Never on its own pin.
      expect(overlap(boxes[i], asks[i].avoid)).toBe(false)
    }
  })

  it('keeps plates apart by the gap asked for', () => {
    const [first, second] = placeCallouts([ask(200, 300), ask(200, 300 - 40 - CALLOUT_TAIL - 50 - 2)])
    // The second would stand right under the first with 2 between them: too close, so it goes to the side.
    const gap = Math.max(first.y - (second.y + 40), second.y - (first.y + 40), first.x - (second.x + 120), second.x - (first.x + 120))
    expect(gap).toBeGreaterThanOrEqual(CALLOUT_APART)
  })
})

describe('placeCallouts under a pin that has something above it', () => {
  it('puts the plate under its pin first, its tail pointing up, and above it last', () => {
    const [place] = placeCallouts([ask(200, 300, { under: true })])
    expect(place).toEqual({ x: 250 - 60, y: 300 + 50 + CALLOUT_TAIL, tail: 'up', tailAt: 0.5 })
    // With the places under it and beside it taken by other pins, above is still better than far away.
    const blocked = placeCallouts([
      { avoid: { x: 100, y: 360, width: 300, height: 40 }, width: 10, height: 10 },
      { avoid: { x: 310, y: 290, width: 60, height: 70 }, width: 10, height: 10 },
      { avoid: { x: 130, y: 290, width: 60, height: 70 }, width: 10, height: 10 },
      ask(200, 300, { under: true }),
    ])[3]
    expect(blocked.tail).toBe('down')
    expect(blocked.leader).toBeUndefined()
  })
})

describe('placeCallouts beside a crowded pin', () => {
  it('moves a plate along the side of its pin to get past what is in the way, its tail still on the pin', () => {
    // A small plate stands over the middle of the place above the pin, and other pins are to its left, to its right and under it.
    const pin: CalloutAsk = { avoid: { x: 400, y: 300, width: 40, height: 40 }, width: 200, height: 50 }
    const left: CalloutAsk = { avoid: { x: 300, y: 320, width: 40, height: 40 }, width: 200, height: 50 }
    const right: CalloutAsk = { avoid: { x: 460, y: 300, width: 40, height: 40 }, width: 40, height: 20 }
    const under: CalloutAsk = { avoid: { x: 400, y: 360, width: 40, height: 40 }, width: 40, height: 20 }
    const asks = [left, right, under, pin]
    const places = placeCallouts(asks)
    const place = places[3]
    // Still right above its pin, not sent up past the others.
    expect(place.tail).toBe('down')
    expect(place.y).toBe(300 - CALLOUT_TAIL - 50)
    // Moved along, with the tail's tip still over the middle of the pin.
    expect(place.tailAt).not.toBe(0.5)
    expect(place.x + place.tailAt * 200).toBeCloseTo(420, 5)
    expect(place.tailAt * 200).toBeGreaterThanOrEqual(14)
    expect(place.tailAt * 200).toBeLessThanOrEqual(200 - 14)
    const boxes = places.map((at, i) => ({ x: at.x, y: at.y, width: asks[i].width, height: asks[i].height }))
    for (let i = 0; i < 3; i++) {
      expect(overlap(boxes[3], boxes[i])).toBe(false)
      expect(overlap(boxes[3], asks[i].avoid)).toBe(false)
    }
  })
})

describe('placeCallouts with no room beside a pin', () => {
  it('sends the plate on from one of its sides past what is in the way, the nearest way, and says how long its line is', () => {
    // Other pins on all four sides of this one, wide enough that no place beside it is free, however it is moved along.
    const pin: CalloutAsk = { avoid: { x: 400, y: 300, width: 40, height: 40 }, width: 100, height: 40 }
    const small = (x: number, y: number, width: number, height: number): CalloutAsk => ({ avoid: { x, y, width, height }, width: 10, height: 10 })
    const asks = [small(330, 255, 180, 35), small(330, 350, 180, 35), small(450, 290, 60, 60), small(290, 290, 100, 60), pin]
    const places = placeCallouts(asks)
    const place = places[4]
    expect(place.leader).toBeGreaterThan(0)
    const boxes = places.map((at, i) => ({ x: at.x, y: at.y, width: asks[i].width, height: asks[i].height }))
    for (let i = 0; i < 4; i++) {
      expect(overlap(boxes[4], boxes[i])).toBe(false)
      expect(overlap(boxes[4], asks[i].avoid)).toBe(false)
    }
    // Straight out from one side of its pin, the tip of its tail as far from the pin as the line is long.
    const gaps = { down: 300 - CALLOUT_TAIL - (place.y + 40), up: place.y - CALLOUT_TAIL - 340, left: place.x - CALLOUT_TAIL - 440, right: 400 - CALLOUT_TAIL - (place.x + 100) }
    expect(place.leader).toBeCloseTo(gaps[place.tail], 5)
    if (place.tail === 'down' || place.tail === 'up') expect(place.x + place.tailAt * 100).toBeCloseTo(420, 5)
    else expect(place.y + place.tailAt * 40).toBeCloseTo(320, 5)
    // The nearest way out: under the pin here, where only one thing is in the way (above it there are two).
    expect(place.tail).toBe('up')
    expect(place.leader).toBe(350 + 35 + CALLOUT_APART - CALLOUT_TAIL - 340)
    // A plate that stands beside its pin has no line.
    expect(placeCallouts([pin])[0].leader).toBeUndefined()
  })

  it('goes sideways when that is the short way out', () => {
    // A piece of work on a connector, right over the middle of it: two pins almost in one place.
    const first: CalloutAsk = { avoid: { x: 395, y: 295, width: 10, height: 10 }, width: 120, height: 46 }
    const second: CalloutAsk = { avoid: { x: 388, y: 262, width: 24, height: 24 }, width: 120, height: 46 }
    const [a, b] = placeCallouts([first, second])
    const boxA = { x: a.x, y: a.y, width: 120, height: 46 }
    const boxB = { x: b.x, y: b.y, width: 120, height: 46 }
    expect(overlap(boxA, boxB)).toBe(false)
    // Neither plate covers the other's pin, and neither is sent further than a plate's length away.
    expect(overlap(boxA, second.avoid)).toBe(false)
    expect(overlap(boxB, first.avoid)).toBe(false)
    expect(a.leader ?? 0).toBeLessThan(120)
    expect(b.leader ?? 0).toBeLessThan(120)
  })
})

describe('placeCallouts in a frame', () => {
  const frame = { width: 1000, height: 700 }
  const inside = (place: { x: number; y: number }, width: number, height: number): boolean =>
    place.x >= CALLOUT_INSIDE && place.y >= CALLOUT_INSIDE && place.x + width <= frame.width - CALLOUT_INSIDE && place.y + height <= frame.height - CALLOUT_INSIDE

  it('leaves a callout that fits above its pin where it would be without a frame', () => {
    expect(placeCallouts([ask(200, 300)], CALLOUT_APART, frame)).toEqual(placeCallouts([ask(200, 300)]))
  })

  it('goes to the other side of a pin at the edge rather than be cut by it', () => {
    // A pin close to the right edge with another pin right above it: without a frame the plate goes to its right, out of the stage.
    const asks = [ask(880, 230), ask(880, 300)]
    const unframed = placeCallouts(asks)[1]
    expect(unframed.tail).toBe('left')
    expect(unframed.x + 120).toBeGreaterThan(frame.width)
    const [, second] = placeCallouts(asks, CALLOUT_APART, frame)
    expect(second.tail).toBe('right')
    expect(inside(second, 120, 40)).toBe(true)
  })

  it('moves a plate along its side into the frame, and its tail back onto the pin', () => {
    // A pin in the top left corner: no room above it or to its left, and a plate beside it or under it would start outside.
    const corner: CalloutAsk = { avoid: { x: 5, y: 10, width: 60, height: 40 }, width: 200, height: 60 }
    expect(placeCallouts([corner])[0]).toMatchObject({ x: -65, y: -57 })
    const [place] = placeCallouts([corner], CALLOUT_APART, frame)
    expect(inside(place, 200, 60)).toBe(true)
    expect(place.tail).toBe('left')
    expect(place.y).toBe(CALLOUT_INSIDE)
    // The tail points at the middle of the pin (y 30), which is 26 down the plate's side of 60.
    expect(place.tailAt).toBeCloseTo(26 / 60, 5)
  })

  it('keeps the tail off the rounded corners of the plate', () => {
    // Under a pin at the left edge, moved right by more than half its width: the tail stops short of the corner.
    const low: CalloutAsk = { avoid: { x: 0, y: 0, width: 10, height: 10 }, width: 200, height: 60 }
    const [place] = placeCallouts([low], CALLOUT_APART, frame)
    expect(inside(place, 200, 60)).toBe(true)
    expect(place.tailAt * (place.tail === 'up' || place.tail === 'down' ? 200 : 60)).toBeGreaterThanOrEqual(14)
  })

  it('keeps every plate inside the frame and off the others, however many crowd a corner', () => {
    const asks = Array.from({ length: 5 }, (_, i) => ask(860 + i * 20, 20 + i * 30))
    const places = placeCallouts(asks, CALLOUT_APART, frame)
    const boxes = places.map((place, i) => ({ x: place.x, y: place.y, width: asks[i].width, height: asks[i].height }))
    for (let i = 0; i < boxes.length; i++) {
      expect(inside(boxes[i], boxes[i].width, boxes[i].height)).toBe(true)
      expect(places[i].tailAt).toBeGreaterThan(0)
      expect(places[i].tailAt).toBeLessThan(1)
    }
  })
})

describe('platesInOrder', () => {
  const plate = (id: string, at: { node: string } | { edge: string } | { item: number }, owner?: string) => (owner === undefined ? { id, at } : { id, at, owner })
  const ids = (list: Array<{ id: string }>): string[] => list.map((one) => one.id)

  it('puts the first plate on a piece of work first, then the open view’s as it gave them, then the others', () => {
    const callouts = [
      plate('build:finding', { node: 'a' }, 'build'),
      plate('observe:picked', { node: 'b' }, 'observe'),
      plate('observe:more', { edge: 'e' }, 'observe'),
      plate('story:outcome', { node: 'c' }, 'story'),
      plate('story:tag', { item: 7 }, 'story'),
      plate('simulate:note', { node: 'd' }, 'simulate'),
    ]
    expect(ids(platesInOrder(callouts, 'observe'))).toEqual(['story:tag', 'observe:picked', 'observe:more', 'build:finding', 'story:outcome', 'simulate:note'])
    expect(ids(platesInOrder(callouts, 'story'))).toEqual(['story:tag', 'story:outcome', 'build:finding', 'observe:picked', 'observe:more', 'simulate:note'])
    expect(ids(platesInOrder(callouts, 'build'))).toEqual(['story:tag', 'build:finding', 'observe:picked', 'observe:more', 'story:outcome', 'simulate:note'])
  })

  it('counts a plate of no owner as the open view’s, and only the first on a piece of work goes to the head', () => {
    const callouts = [plate('other', { node: 'a' }, 'simulate'), plate('nobody', { node: 'b' }), plate('tag', { item: 1 }), plate('second tag', { item: 2 }, 'simulate')]
    expect(ids(platesInOrder(callouts, 'story'))).toEqual(['tag', 'nobody', 'other', 'second tag'])
    expect(platesInOrder([], 'build')).toEqual([])
  })

  it('leaves seven as seven in their order: who draws them takes the first five that are on the stage', () => {
    const callouts = Array.from({ length: 7 }, (_, i) => plate(`p${i}`, i === 4 ? { item: 3 } : { node: `n${i}` }, 'observe'))
    const ordered = platesInOrder(callouts, 'observe')
    expect(ids(ordered)).toEqual(['p4', 'p0', 'p1', 'p2', 'p3', 'p5', 'p6'])
    expect(PLATES_MOST).toBe(5)
    // The pin of p1 is not on the stage: the five are the next ones.
    expect(ids(ordered.filter((one) => one.id !== 'p1').slice(0, PLATES_MOST))).toEqual(['p4', 'p0', 'p2', 'p3', 'p5'])
  })
})

describe('placeCallouts beside what never gives way', () => {
  const frame = { width: 1000, height: 700 }
  const boxOf = (place: { x: number; y: number }, of: CalloutAsk): Box => ({ x: place.x, y: place.y, width: of.width, height: of.height })

  it('keeps a plate off the caption: one that would hang under its pin onto it goes somewhere else', () => {
    // A selected shape low on the stage: its plate goes under it, where the caption stands.
    const low = ask(450, 520, { under: true })
    const caption: Box = { x: 250, y: 560, width: 500, height: 100 }
    const free = placeCallouts([low], CALLOUT_APART, frame)[0]
    expect(overlap(boxOf(free, low), caption)).toBe(true)
    const [place] = placeCallouts([low], CALLOUT_APART, frame, [caption])
    expect(place.out).toBeUndefined()
    expect(overlap(boxOf(place, low), caption)).toBe(false)
    expect(overlap(boxOf(place, low), low.avoid)).toBe(false)
  })

  it('keeps a plate off the legend plate too, and the gap between them', () => {
    const pin: CalloutAsk = { avoid: { x: 60, y: 600, width: 40, height: 40 }, width: 160, height: 46 }
    const legend: Box = { x: 16, y: 520, width: 240, height: 164 }
    const [place] = placeCallouts([pin], CALLOUT_APART, frame, [legend])
    expect(place.out).toBeUndefined()
    const box = boxOf(place, pin)
    const gap = Math.max(legend.x - (box.x + box.width), box.x - (legend.x + legend.width), legend.y - (box.y + box.height), box.y - (legend.y + legend.height))
    expect(gap).toBeGreaterThanOrEqual(CALLOUT_APART)
    // Sent away from its pin, with the line that leads back to it.
    expect(place.leader).toBeGreaterThan(0)
  })

  it('leaves out a plate that has no free place in the frame, but never one of the first two', () => {
    // A frame with room for two plates and no more, and what never gives way all over the rest of it.
    const small = { width: 300, height: 120 }
    const taken: Box[] = [{ x: 0, y: 60, width: 300, height: 60 }]
    const asks: CalloutAsk[] = [60, 220, 130, 100].map((x) => ({ avoid: { x, y: 70, width: 20, height: 20 }, width: 130, height: 40 }))
    const places = placeCallouts(asks, CALLOUT_APART, small, taken)
    expect(PLATES_ALWAYS).toBe(2)
    expect(places).toHaveLength(4)
    expect(places[0].out).toBeUndefined()
    expect(places[1].out).toBeUndefined()
    expect(places[2].out).toBe(true)
    expect(places[3].out).toBe(true)
    // The two that stay are on neither each other nor what was taken, and in the frame.
    const first = boxOf(places[0], asks[0])
    const second = boxOf(places[1], asks[1])
    expect(overlap(first, second)).toBe(false)
    for (const box of [first, second]) {
      expect(overlap(box, taken[0])).toBe(false)
      expect(box.x).toBeGreaterThanOrEqual(CALLOUT_INSIDE)
      expect(box.x + box.width).toBeLessThanOrEqual(small.width - CALLOUT_INSIDE)
    }
  })

  it('draws the first two even where nothing is free, in the frame as far as it goes', () => {
    const tiny = { width: 200, height: 100 }
    const everywhere: Box[] = [{ x: 0, y: 0, width: 200, height: 100 }]
    const asks: CalloutAsk[] = [0, 1, 2].map((i) => ({ avoid: { x: 40 + i * 40, y: 40, width: 20, height: 20 }, width: 120, height: 40 }))
    const places = placeCallouts(asks, CALLOUT_APART, tiny, everywhere)
    expect(places.map((place) => place.out === true)).toEqual([false, false, true])
    for (const place of places.slice(0, 2)) {
      expect(place.x).toBeGreaterThanOrEqual(CALLOUT_INSIDE)
      expect(place.y).toBeGreaterThanOrEqual(CALLOUT_INSIDE)
      expect(place.x + 120).toBeLessThanOrEqual(tiny.width - CALLOUT_INSIDE)
      expect(place.y + 40).toBeLessThanOrEqual(tiny.height - CALLOUT_INSIDE)
    }
  })

  it('places five crowded plates off each other and off the caption, and says nothing is left out while there is room', () => {
    const caption: Box = { x: 200, y: 560, width: 600, height: 100 }
    const asks = Array.from({ length: 5 }, (_, i) => ask(380 + i * 35, 470 + (i % 2) * 25))
    const places = placeCallouts(asks, CALLOUT_APART, frame, [caption])
    const boxes = places.map((place, i) => boxOf(place, asks[i]))
    for (let i = 0; i < boxes.length; i++) {
      expect(places[i].out).toBeUndefined()
      expect(overlap(boxes[i], caption)).toBe(false)
      for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i], boxes[j])).toBe(false)
    }
  })

  it('places as before where nothing is taken', () => {
    const asks = [ask(200, 300), ask(260, 300), ask(880, 230)]
    expect(placeCallouts(asks, CALLOUT_APART, frame, [])).toEqual(placeCallouts(asks, CALLOUT_APART, frame))
  })
})

describe('placeCallouts with a pin at the edge of the frame, or beyond it', () => {
  // The stage of a 1280 x 720 window in the 3D view, in Story, and what stands on it (measured in the app).
  const frame = { width: 932, height: 614 }
  const caption: Box = { x: 267, y: 414.54, width: 398, height: 93.46 }
  const bars: Box[] = [
    { x: 662, y: 520, width: 258, height: 38 }, // the camera's bar
    { x: 662, y: 564, width: 258, height: 38 }, // zoom and grid
    { x: 12, y: 564, width: 642, height: 38 }, // the playback bar
    { x: 12, y: 12, width: 320, height: 95 }, // the open view's card
    { x: 12, y: 444, width: 240, height: 112 }, // the legend card
  ]
  const taken = [caption, ...bars]
  const pins: Array<[string, Box]> = [
    ['under the frame, right', { x: 895, y: 700, width: 40, height: 40 }],
    ['under the frame, middle', { x: 450, y: 700, width: 40, height: 40 }],
    ['under the frame, left', { x: 100, y: 700, width: 40, height: 40 }],
    ['far under the frame', { x: 600, y: 1500, width: 40, height: 40 }],
    ['right of the frame, low', { x: 1000, y: 570, width: 40, height: 40 }],
    ['right of the frame, middle', { x: 1000, y: 300, width: 40, height: 40 }],
    ['left of the frame, top', { x: -200, y: 40, width: 40, height: 40 }],
    ['left of the frame, low', { x: -200, y: 480, width: 40, height: 40 }],
    ['above the frame, left', { x: 150, y: -200, width: 40, height: 40 }],
    ['cut by the lower edge, right', { x: 880, y: 590, width: 40, height: 40 }],
    ['cut by the lower edge, behind the playback bar', { x: 300, y: 580, width: 60, height: 60 }],
  ]

  it('gives the first plate a place off the bars, the cards and the caption wherever its pin is, while there is one', () => {
    for (const [where, avoid] of pins) {
      const [place] = placeCallouts([{ avoid, width: 130, height: 45 }], CALLOUT_APART, frame, taken)
      const box: Box = { x: place.x, y: place.y, width: 130, height: 45 }
      expect(place.out, where).toBeUndefined()
      expect(taken.filter((other) => overlap(box, other)), where).toEqual([])
      expect(box.x, where).toBeGreaterThanOrEqual(CALLOUT_INSIDE)
      expect(box.y, where).toBeGreaterThanOrEqual(CALLOUT_INSIDE)
      expect(box.x + box.width, where).toBeLessThanOrEqual(frame.width - CALLOUT_INSIDE)
      expect(box.y + box.height, where).toBeLessThanOrEqual(frame.height - CALLOUT_INSIDE)
    }
  })

  it('gives a later plate such a place too, rather than leave it out', () => {
    const asks: CalloutAsk[] = [
      { avoid: { x: 500, y: 250, width: 60, height: 40 }, width: 130, height: 45 },
      { avoid: { x: 300, y: 200, width: 60, height: 40 }, width: 130, height: 45 },
      { avoid: { x: 450, y: 700, width: 40, height: 40 }, width: 130, height: 45 },
    ]
    const places = placeCallouts(asks, CALLOUT_APART, frame, taken)
    expect(places[2].out).toBeUndefined()
    const box: Box = { x: places[2].x, y: places[2].y, width: 130, height: 45 }
    expect(taken.some((other) => overlap(box, other))).toBe(false)
    // Its pin is not beside it: a line leads there.
    expect(places[2].leader).toBeGreaterThan(0)
  })

  it('keeps plates whose pins are beyond one corner or one edge off each other', () => {
    const cases: Box[][] = [
      [
        { x: -196, y: -79, width: 40, height: 40 },
        { x: -398, y: -520, width: 80, height: 70 },
      ],
      [
        { x: 300, y: 700, width: 40, height: 40 },
        { x: 360, y: 760, width: 40, height: 40 },
      ],
      [
        { x: 1100, y: -300, width: 40, height: 40 },
        { x: 1200, y: -100, width: 40, height: 40 },
      ],
      [
        { x: -300, y: 300, width: 40, height: 40 },
        { x: -400, y: 310, width: 40, height: 40 },
        { x: -500, y: 320, width: 40, height: 40 },
      ],
    ]
    for (const avoids of cases) {
      const asks = avoids.map((avoid, i) => ({ avoid, width: i === 0 ? 111 : 226, height: i === 0 ? 45 : 60 }))
      const boxes = placeCallouts(asks, CALLOUT_APART, frame, []).map((place, i) => ({ x: place.x, y: place.y, width: asks[i].width, height: asks[i].height }))
      for (let i = 0; i < boxes.length; i++) {
        expect(boxes[i].x).toBeGreaterThanOrEqual(CALLOUT_INSIDE)
        expect(boxes[i].y).toBeGreaterThanOrEqual(CALLOUT_INSIDE)
        for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i], boxes[j])).toBe(false)
      }
    }
  })
})

describe('seenInFrame', () => {
  const frame = { width: 932, height: 614 }

  it('is true for a pin of which some is inside the frame, and false for one that is wholly outside it', () => {
    expect(seenInFrame({ x: 400, y: 300, width: 60, height: 40 }, frame)).toBe(true)
    // Cut by an edge: some of it is seen.
    expect(seenInFrame({ x: -30, y: 300, width: 60, height: 40 }, frame)).toBe(true)
    expect(seenInFrame({ x: 880, y: 590, width: 80, height: 60 }, frame)).toBe(true)
    // Beyond each edge.
    expect(seenInFrame({ x: -358, y: 197, width: 60, height: 40 }, frame)).toBe(false)
    expect(seenInFrame({ x: 1099, y: 425, width: 60, height: 40 }, frame)).toBe(false)
    expect(seenInFrame({ x: 400, y: -486, width: 60, height: 40 }, frame)).toBe(false)
    expect(seenInFrame({ x: 400, y: 652, width: 60, height: 40 }, frame)).toBe(false)
    // Touching an edge from outside is not in the frame.
    expect(seenInFrame({ x: -60, y: 300, width: 60, height: 40 }, frame)).toBe(false)
    expect(seenInFrame({ x: 400, y: 614, width: 60, height: 40 }, frame)).toBe(false)
  })

  it('takes the five from those that are seen: a pin outside the frame takes no place', () => {
    // Eight asked, in their order: the name tag's work and four more are outside the frame.
    const pins: Box[] = [
      { x: -196, y: -79, width: 40, height: 40 },
      { x: -398, y: -520, width: 80, height: 70 },
      { x: 100, y: 100, width: 80, height: 70 },
      { x: -398, y: 197, width: 80, height: 70 },
      { x: 300, y: 300, width: 80, height: 70 },
      { x: 1099, y: 425, width: 80, height: 70 },
      { x: 500, y: 200, width: 80, height: 70 },
      { x: 700, y: 400, width: 80, height: 70 },
    ]
    const drawn = pins.map((pin, index) => ({ pin, index })).filter(({ pin }) => seenInFrame(pin, frame)).slice(0, PLATES_MOST)
    expect(drawn.map(({ index }) => index)).toEqual([2, 4, 6, 7])
  })
})

describe('the corner of a picture\'s plate', () => {
  const frame = { width: 800, height: 600 }
  const size = { width: 200, height: 100 }
  /** A shape that lies under a plate of that size in the corner at the bottom left, and one under it at the bottom right. */
  const atLeft: Box = { x: 100, y: 500, width: 60, height: 40 }
  const atRight: Box = { x: 700, y: 520, width: 60, height: 40 }

  it('stands 16 pixels inside the two edges of its corner', () => {
    expect(cornerBox('bottomLeft', size, frame, 16)).toEqual({ x: 16, y: 484, width: 200, height: 100 })
    expect(cornerBox('bottomRight', size, frame, 16)).toEqual({ x: 584, y: 484, width: 200, height: 100 })
    expect(cornerBox('topLeft', size, frame, 16)).toEqual({ x: 16, y: 16, width: 200, height: 100 })
    expect(cornerBox('topRight', size, frame, 16)).toEqual({ x: 584, y: 16, width: 200, height: 100 })
  })

  it('is the corner the plate is told while no shape lies under it there', () => {
    expect(clearCorner(cornersToTry('bottomLeft'), size, frame, 16, [])).toBe('bottomLeft')
    expect(clearCorner(cornersToTry('bottomLeft'), size, frame, 16, [atRight])).toBe('bottomLeft')
    expect(clearCorner(cornersToTry('topRight'), size, frame, 16, [atLeft, atRight])).toBe('topRight')
  })

  it('is the next corner that is clear where a shape lies under the plate: along the bottom first, then at the top', () => {
    expect(clearCorner(cornersToTry('bottomLeft'), size, frame, 16, [atLeft])).toBe('bottomRight')
    expect(clearCorner(cornersToTry('bottomLeft'), size, frame, 16, [atLeft, atRight])).toBe('topLeft')
  })

  it('stays at the top in a slide of a story, and is the corner it is told where every corner has a shape under it', () => {
    const atTopRight: Box = { x: 600, y: 20, width: 60, height: 40 }
    const atTopLeft: Box = { x: 20, y: 20, width: 60, height: 40 }
    expect(clearCorner(cornersToTry('topRight'), size, frame, 16, [atTopRight])).toBe('topLeft')
    expect(clearCorner(cornersToTry('topRight'), size, frame, 16, [atTopRight, atTopLeft])).toBe('topRight')
    expect(clearCorner(cornersToTry('bottomLeft'), size, frame, 16, [atLeft, atRight, atTopRight, atTopLeft])).toBe('bottomLeft')
  })

  it('lets a shape touch the edge of the plate', () => {
    expect(clearCorner(cornersToTry('bottomLeft'), size, frame, 16, [{ x: 216, y: 500, width: 60, height: 40 }])).toBe('bottomLeft')
  })
})
