import { describe, expect, it } from 'vitest'
import { placeWelcome, WELCOME_GAP, WELCOME_KEY, WELCOME_LEAST, WELCOME_NARROWEST, WELCOME_SIDE, WELCOME_WIDTH, welcomeFor } from './welcomeOnce'
import type { Box } from './welcomeOnce'

/*
 * The pure half of the welcome card (docs/design/ai-factory-spec.md, 2.11 and 2.9): when it is shown and
 * remembered, and where it stands. What the card does on the page is Welcome.test.tsx's.
 */

describe('welcomeFor: when the card is shown, and when the browser is to remember it', () => {
  it('shows it over a diagram this browser brought back, when it was not seen before, to be remembered as it appears', () => {
    expect(welcomeFor(false, 'restored')).toEqual({ show: true, remember: true })
  })

  it('shows nothing over a restored diagram once it was seen: a reload does not bring it back', () => {
    expect(welcomeFor(true, 'restored')).toEqual({ show: false, remember: false })
  })

  it('shows nothing where the app starts on the first-run sample, and counts that as shown', () => {
    expect(welcomeFor(false, 'firstRun')).toEqual({ show: false, remember: true })
  })

  it('shows nothing at a first run in a browser that remembers already, and has nothing more to remember', () => {
    expect(welcomeFor(true, 'firstRun')).toEqual({ show: false, remember: false })
  })

  it('shows nothing over an example from a link and remembers nothing: the person\'s own diagram is still to come', () => {
    expect(welcomeFor(false, 'example')).toEqual({ show: false, remember: false })
  })

  it('shows nothing over an example from a link in a browser that has seen the card', () => {
    expect(welcomeFor(true, 'example')).toEqual({ show: false, remember: false })
  })

  it('keeps what it remembers under the key the specification names', () => {
    expect(WELCOME_KEY).toBe('superglass.factoryWelcome')
  })
})

/** Whether two boxes share any pixel. */
function overlap(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
}

/** The card as a box, as tall as it gets at its narrowest. */
function cardBox(place: { left: number; top: number; width: number }, height = 190): Box {
  return { left: place.left, top: place.top, right: place.left + place.width, bottom: place.top + height }
}

describe('placeWelcome: the top centre of the stage, on nothing else', () => {
  it('stands at the top centre of a bare stage, as wide as it gets', () => {
    expect(placeWelcome({ width: 1200 }, [])).toEqual({ left: 340, top: WELCOME_GAP, width: WELCOME_WIDTH })
  })

  it('is as wide as a narrow stage lets it be', () => {
    expect(placeWelcome({ width: 400 }, [])).toEqual({ left: 12, top: 12, width: 376 })
  })

  it('keeps its centre beside a view\'s card that leaves it room', () => {
    // A card of 240 px at the top left of a stage of 1200: the centred card begins at 340, clear of it.
    const card: Box = { left: 12, top: 12, right: 252, bottom: 200 }
    const place = placeWelcome({ width: 1200 }, [card])
    expect(place).toEqual({ left: 340, top: 12, width: 520 })
    expect(overlap(cardBox(place), card)).toBe(false)
  })

  it('moves over, beside a view\'s card of 360 px, where the centre is taken', () => {
    const card: Box = { left: 12, top: 12, right: 372, bottom: 300 }
    const place = placeWelcome({ width: 1000 }, [card])
    expect(place).toEqual({ left: 384, top: 12, width: 520 })
    expect(overlap(cardBox(place), card)).toBe(false)
  })

  it('stands between a view\'s card and the view cube, narrower, where the two leave less than its width', () => {
    // 1280 x 720 with the side panel open: a stage of some 900 px, a card of 360 px, and the cube's corner in 3D.
    const card: Box = { left: 12, top: 12, right: 372, bottom: 300 }
    const cube: Box = { left: 780, top: 0, right: 900, bottom: 120 }
    const place = placeWelcome({ width: 900 }, [card, cube])
    expect(place).toEqual({ left: 384, top: 12, width: 384 })
    expect(place.width).toBeGreaterThanOrEqual(WELCOME_LEAST)
    expect(overlap(cardBox(place), card)).toBe(false)
    expect(overlap(cardBox(place), cube)).toBe(false)
  })

  it('goes under a view\'s card where there is no room beside it', () => {
    const card: Box = { left: 12, top: 12, right: 372, bottom: 212 }
    const cube: Box = { left: 580, top: 0, right: 700, bottom: 120 }
    const place = placeWelcome({ width: 700 }, [card, cube])
    // Its own width and its centre, under the taller of the two that are in its way.
    expect(place).toEqual({ left: 90, top: 224, width: 520 })
    expect(overlap(cardBox(place), card)).toBe(false)
    expect(overlap(cardBox(place), cube)).toBe(false)
  })

  it('goes under the breadcrumb and the card under it, when a diagram inside a shape is open', () => {
    const crumbs: Box = { left: 12, top: 12, right: 300, bottom: 50 }
    const card: Box = { left: 12, top: 58, right: 372, bottom: 240 }
    const place = placeWelcome({ width: 640 }, [crumbs, card])
    expect(place.top).toBe(252)
    expect(overlap(cardBox(place), card)).toBe(false)
    expect(overlap(cardBox(place), crumbs)).toBe(false)
  })

  it('keeps clear of the view cube alone, in 3D with no card on the stage', () => {
    const cube: Box = { left: 480, top: 0, right: 600, bottom: 120 }
    const place = placeWelcome({ width: 600 }, [cube])
    // Pushed over by the cube, it keeps 20 px from the stage's left side: it is no column along that side.
    expect(place).toEqual({ left: 20, top: 12, width: 448 })
    expect(overlap(cardBox(place), cube)).toBe(false)
  })

  it('is no column along a side of the stage: pushed over by a view\'s card, it keeps further from the other side than such a card does', () => {
    // The stage's fit reads a card within 16 px of one side as a column and frames the diagram beside it
    // (src/scene/stage/freePart.ts): with the view's card along the left that would leave a sliver between two.
    const EDGE_REACH = 16
    for (const width of [704, 752, 800, 860, 900, 932]) {
      const card: Box = { left: 12, top: 12, right: 352, bottom: 397 }
      const place = placeWelcome({ width }, [card])
      expect(place.top, `${width}`).toBe(12)
      expect(place.left, `${width}`).toBe(364)
      expect(width - (place.left + place.width), `${width}`).toBeGreaterThan(EDGE_REACH)
      expect(width - (place.left + place.width), `${width}`).toBeGreaterThanOrEqual(WELCOME_SIDE)
    }
    // With nothing beside it, it is centred, or as wide as a narrow stage: along both sides or neither.
    for (const width of [400, 548, 560, 900]) {
      const place = placeWelcome({ width }, [])
      expect(place.left, `${width}`).toBe(width - (place.left + place.width))
    }
  })

  it('leaves alone what floats lower on the stage: the legend, the playback bar, the view bar', () => {
    const legend: Box = { left: 12, top: 400, right: 252, bottom: 560 }
    const bar: Box = { left: 300, top: 600, right: 900, bottom: 640 }
    expect(placeWelcome({ width: 1200 }, [legend, bar])).toEqual({ left: 340, top: 12, width: 520 })
  })

  it('takes no notice of a card that draws nothing', () => {
    const empty: Box = { left: 12, top: 12, right: 12, bottom: 12 }
    expect(placeWelcome({ width: 800 }, [empty])).toEqual({ left: 140, top: 12, width: 520 })
  })

  it('stands on nothing at the two sizes it is looked at, with a card of any width up to 360 px, in 2D and in 3D', () => {
    // The stage at 1280 x 720 and at 1600 x 1000 with the side panel open, and with it closed.
    for (const width of [900, 916, 1220, 1236, 1540]) {
      for (const cardWidth of [0, 180, 260, 340, 360]) {
        for (const spatial of [false, true]) {
          const others: Box[] = []
          if (cardWidth > 0) others.push({ left: 12, top: 12, right: 12 + cardWidth, bottom: 330 })
          if (spatial) others.push({ left: width - 120, top: 0, right: width, bottom: 120 })
          const place = placeWelcome({ width }, others)
          const box = cardBox(place)
          for (const other of others) expect(overlap(box, other), `${width} ${cardWidth} ${spatial}`).toBe(false)
          expect(place.left).toBeGreaterThanOrEqual(12)
          expect(place.left + place.width).toBeLessThanOrEqual(width - 12)
          expect(place.top, `${width} ${cardWidth} ${spatial}`).toBe(12)
        }
      }
    }
  })
})

/** How tall the card is at a width: 146 px at its widest; narrower, its words take more lines and its buttons two rows. */
const tall = (width: number) => (width >= 500 ? 146 : width >= 400 ? 166 : width >= 334 ? 186 : width >= 270 ? 220 : 262)

/** The card where it was placed, as tall as it is at that width. */
const placed = (place: { left: number; top: number; width: number }) => cardBox(place, tall(place.width))

describe('placeWelcome, told how tall the stage and the card are: off what stands lower too', () => {
  // A window of 1000 x 720 in Simulate: a stage of 652 x 614, the scorecard at the top left (340 x 385), the
  // legend's title line at the bottom left, the playback bar at the bottom centre.
  const stage = { width: 652, height: 614 }
  const scorecard: Box = { left: 12, top: 12, right: 352, bottom: 397 }
  const legend: Box = { left: 12, top: 522, right: 252, bottom: 556 }
  const bar: Box = { left: 196, top: 566, right: 456, bottom: 602 }
  const cube: Box = { left: 532, top: 0, right: 652, bottom: 120 }

  it('was on the legend there: the place under the scorecard, which is where it stands when it is not told', () => {
    const place = placeWelcome({ width: 652 }, [scorecard, legend, bar])
    expect(place).toEqual({ left: 66, top: 409, width: 520 })
    expect(overlap(placed(place), legend)).toBe(true)
  })

  it('stands beside the view\'s card, as narrow as the room is, where the place under it is the legend\'s', () => {
    const others = [scorecard, legend, bar]
    const place = placeWelcome(stage, others, tall)
    expect(place).toEqual({ left: 364, top: 12, width: 268 })
    expect(place.width).toBeGreaterThanOrEqual(WELCOME_NARROWEST)
    for (const other of others) expect(overlap(placed(place), other)).toBe(false)
  })

  it('still goes under the view\'s card where that place is free: the same stage, taller', () => {
    const lower: Box = { left: 12, top: 802, right: 252, bottom: 836 }
    const place = placeWelcome({ width: 652, height: 894 }, [scorecard, lower], tall)
    expect(place).toEqual({ left: 66, top: 409, width: 520 })
    expect(overlap(placed(place), lower)).toBe(false)
  })

  it('stands beside where the place under would run off the stage', () => {
    expect(placeWelcome({ width: 652, height: 540 }, [scorecard], tall)).toEqual({ left: 364, top: 12, width: 268 })
  })

  it('in 3D stands under the view cube, beside the view\'s card, where the top and the place under are both taken', () => {
    const others = [scorecard, legend, bar, cube]
    const place = placeWelcome(stage, others, tall)
    expect(place).toEqual({ left: 364, top: 132, width: 268 })
    for (const other of others) expect(overlap(placed(place), other)).toBe(false)
    expect(placed(place).bottom).toBeLessThanOrEqual(stage.height - WELCOME_GAP)
  })

  it('keeps off what begins lower than the top but within its reach', () => {
    // Something that begins 120 px down: a card of 146 px at the top reaches it.
    const low: Box = { left: 12, top: 120, right: 252, bottom: 300 }
    const place = placeWelcome({ width: 932, height: 614 }, [low], tall)
    expect(place).toEqual({ left: 264, top: 12, width: 520 })
    expect(overlap(placed(place), low)).toBe(false)
  })

  it('grows taller as it narrows, and keeps off what it then reaches', () => {
    // 384 px between a card and the cube: at that width it is 186 px tall and reaches something that begins at 190.
    const card: Box = { left: 12, top: 12, right: 372, bottom: 150 }
    const lower: Box = { left: 12, top: 190, right: 452, bottom: 300 }
    const right: Box = { left: 780, top: 0, right: 900, bottom: 120 }
    const place = placeWelcome({ width: 900, height: 614 }, [card, lower, right], tall)
    expect(place).toEqual({ left: 464, top: 12, width: 304 })
    for (const other of [card, lower, right]) expect(overlap(placed(place), other)).toBe(false)
  })

  it('stays whole on a stage with no free place: under, as far down as the stage lets it', () => {
    const wide: Box = { left: 12, top: 12, right: 500, bottom: 397 }
    const place = placeWelcome({ width: 652, height: 500 }, [wide], tall)
    expect(place).toEqual({ left: 66, top: 342, width: 520 })
    expect(placed(place).bottom).toBe(500 - WELCOME_GAP)
  })

  it('stands as it did where there is room at the top: told or not, the same place', () => {
    for (const width of [900, 916, 1220, 1236, 1540]) {
      for (const cardWidth of [0, 180, 260, 340, 360]) {
        for (const spatial of [false, true]) {
          const others: Box[] = [{ left: 12, top: 522, right: 252, bottom: 556 }]
          if (cardWidth > 0) others.push({ left: 12, top: 12, right: 12 + cardWidth, bottom: 397 })
          if (spatial) others.push({ left: width - 120, top: 0, right: width, bottom: 120 })
          expect(placeWelcome({ width, height: 614 }, others, tall), `${width} ${cardWidth} ${spatial}`).toEqual(placeWelcome({ width }, others))
        }
      }
    }
  })

  it('stands on nothing and inside the stage in every window from 1000 to 1700 px wide and 720 to 1000 px high, flat and in 3D', () => {
    const bad: string[] = []
    // The stage is the window less the rail, the side panel and the bars round it: 348 px and 106 px at the least.
    for (let width = 652; width <= 1352; width += 14) {
      for (const height of [614, 700, 894]) {
        for (const [cardWidth, cardHeight] of [[0, 0], [240, 120], [320, 210], [340, 385], [360, 300]]) {
          for (const spatial of [false, true]) {
            for (const legendHeight of [34, 86, 180]) {
              const others: Box[] = [
                { left: 12, top: height - 58 - legendHeight, right: 252, bottom: height - 58 },
                { left: width / 2 - 130, top: height - 48, right: width / 2 + 130, bottom: height - 12 },
              ]
              if (cardWidth > 0) others.push({ left: 12, top: 12, right: 12 + cardWidth, bottom: 12 + cardHeight })
              if (spatial) others.push({ left: width - 120, top: 0, right: width, bottom: 120 })
              const place = placeWelcome({ width, height }, others, tall)
              const mine = placed(place)
              const what = `${width} x ${height}, a card of ${cardWidth} x ${cardHeight}, ${spatial ? '3D' : 'flat'}, a legend of ${legendHeight}: ${JSON.stringify(place)}`
              if (others.some((other) => overlap(mine, other))) bad.push(`on something: ${what}`)
              if (mine.left < WELCOME_GAP || mine.right > width - WELCOME_GAP || mine.top < WELCOME_GAP || mine.bottom > height - WELCOME_GAP) bad.push(`outside: ${what}`)
              if (place.width < WELCOME_NARROWEST || place.width > WELCOME_WIDTH) bad.push(`its width: ${what}`)
            }
          }
        }
      }
    }
    expect(bad.slice(0, 8)).toEqual([])
  })
})

/* A practice session (a tutorial's, src/persistence/practice.ts): the card takes it for an example. */
describe('welcomeDue in a practice session: not shown, and not remembered as shown', () => {
  it('remembers a first run at once, and nothing at all where persistence says the diagram is a practice drawing', async () => {
    const { vi } = await import('vitest')
    const { useKeeping } = await import('../../persistence/status')
    const { forgetWelcomeDecision, welcomeDue } = await import('./welcomeOnce')
    const kept = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    })
    const was = useKeeping.getState()
    try {
      // A first run on a blank diagram, for contrast: not shown, and that counts as shown.
      useKeeping.setState({ restored: false, firstRunSample: null, nothingToBringBack: true, browserCopy: 'kept' })
      forgetWelcomeDecision()
      expect(welcomeDue()).toBe(false)
      expect(kept.get(WELCOME_KEY)).toBe('shown')

      // Asked for the first time once another diagram took the stage: the same.
      kept.clear()
      useKeeping.setState({ restored: false, firstRunSample: null, nothingToBringBack: false, browserCopy: 'kept' })
      forgetWelcomeDecision()
      expect(welcomeDue()).toBe(false)
      expect(kept.get(WELCOME_KEY)).toBe('shown')

      kept.clear()
      useKeeping.setState({ restored: false, firstRunSample: null, nothingToBringBack: false, browserCopy: 'practice' })
      forgetWelcomeDecision()
      expect(welcomeDue()).toBe(false)
      expect(kept.has(WELCOME_KEY)).toBe(false)
    } finally {
      useKeeping.setState(was, true)
      forgetWelcomeDecision()
      vi.unstubAllGlobals()
    }
  })
})
