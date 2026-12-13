import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'

/**
 * What leaves a marked shape keeps one colour all the way: the dots of work changed their colour as they
 * passed through other shapes, so a person chooses the colour of what comes out of a shape, and it stays that
 * colour, which makes it easy to follow. By real keys on "Review becomes the bottleneck", where a task becomes a
 * pull request at the second shape and so changed its colour: the source gets a colour from the list of
 * commands, the run is played, and the tile that has become a pull request still has the source's colour.
 */

const EXAMPLE = 'sample=review-bottleneck&mode=2d'
const SOURCE = 'New ticket'
/** The colour the first mark of a drawing gets: the first of the list (src/workMark/colours.ts). */
const FIRST_COLOUR = '#cc79a7'
/** The colours that starting shapes give their data by themselves on a dark canvas, in the order they are handed out (`AUTO_ON_DARK`, src/workMark/auto.ts). */
const DARK_LIST = ['#9178ff', '#ff4b00', '#00e1a5', '#c3739b', '#56b4e9', '#f0e442']
/** The same on a light canvas: the six colours of a mark in the order of `AUTO_ON_LIGHT` (src/workMark/auto.ts). */
const LIGHT_LIST = ['#d55e00', '#009e73', '#56b4e9', '#e69f00', '#cc79a7', '#0072b2']
/** What the dot of the row is called for a person who cannot see it, where it has the first colour of each list (`autoColourNamed`, src/workMark/words.ts). */
const FIRST_NAMED = { dark: 'Auto colour: Violet', light: 'Auto colour: Brick red' }
/**
 * The colour that "Rounded box" gives its data by itself in the drawing of every shape, a dark canvas where data
 * starts at three shapes and "Rounded box" is the first of them: "One colour all the way" keeps it.
 */
const ROUNDED_BOX_COLOUR = DARK_LIST[0]
/** The colour of a pull request, which the work would have after the second shape with no mark. */
const PULL_REQUEST = '#2fc55e'

/** The colours of the marks of the drawing, by the name of the shape that has each. */
const marks = (page: Page) =>
  page.evaluate(() => {
    const nodes = Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ label: string; mark?: { color: string } }>
    return Object.fromEntries(nodes.flatMap((node) => (node.mark ? [[node.label, node.mark.color]] : [])))
  })

/** The kinds of the work on the stage at this moment. */
const kindsOnStage = (page: Page) =>
  page.evaluate(() => {
    const frame = window.__app.factory.stage.stagePicture()
    return frame ? [...new Set([...frame.moving, ...frame.resting].map((item: { kind: string }) => item.kind))] : []
  })

/** The colours of the tiles the stage draws at this moment, as hex: the tiles alone, not the chips on their corners. */
const tileColours = (page: Page) =>
  page.evaluate(() => {
    const hex = (linear: number): string => {
      const srgb = linear <= 0.0031308 ? linear * 12.92 : 1.055 * linear ** (1 / 2.4) - 0.055
      return Math.round(srgb * 255)
        .toString(16)
        .padStart(2, '0')
    }
    const found = new Set<string>()
    // oxlint-disable-next-line typescript/no-explicit-any
    window.__app.bridge.root.scene.traverse((o: any) => {
      const tint = o.geometry?.attributes?.tint
      if (!tint || !o.geometry.attributes.place) return
      const data: Float32Array = tint.data.array
      const each: number = tint.data.stride
      for (let i = 0; i < o.geometry.instanceCount; i++) {
        // A chip says the half-size of the tile it belongs to; a tile says 0.
        if (data[i * each + 7] !== 0) continue
        found.add(`#${hex(data[i * each + 8])}${hex(data[i * each + 9])}${hex(data[i * each + 10])}`)
      }
    })
    return [...found]
  })

/** Opens the list of commands by its key and types into it once it has the keyboard; says the row it would run. */
async function askFor(page: Page, words: string) {
  await page.keyboard.press('/')
  await expect(page.locator('[role="dialog"] input')).toBeFocused()
  await page.keyboard.type(words)
  return page.locator('[role="dialog"] [role="option"][aria-selected="true"]')
}

/** Tab walks the shapes until the one of this name is in hand. */
async function tabTo(page: Page, name: string) {
  const selected = () =>
    page.evaluate(() => {
      const { useDoc, useUI } = window.__app
      return useUI.getState().selection.nodeIds.map((id: string) => useDoc.getState().doc.nodes[id].label)
    })
  for (let presses = 0; presses < 40 && (await selected())[0] !== name; presses++) await page.keyboard.press('Tab')
  expect(await selected()).toEqual([name])
}

/**
 * Marks the shape in hand by keys alone: these words in the list of commands find "Mark what leaves this
 * shape…" as the row Enter runs, the keyboard is then on the row of the properties, and the arrow keys choose
 * "One colour all the way". Esc gives the keyboard back to the stage.
 */
async function markByKeys(page: Page, words: string) {
  await expect(await askFor(page, words)).toContainText('Mark what leaves this shape…')
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest('.work-mark-row') !== null)).toBe(true)
  await expect(page.locator('.work-mark-row')).toContainText('What leaves here looks like')
  await expect(page.locator('.work-mark-row')).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
}

/** Where the stage's picture has each piece of work at this moment: on a connector or at a shape. */
const piecesNow = (page: Page) =>
  page.evaluate(() => {
    const frame = window.__app.factory.stage.stagePicture()
    if (!frame) return []
    return [...frame.moving.map((piece: { edgeId: string }) => `on ${piece.edgeId}`), ...frame.resting.map((piece: { nodeId: string }) => `at ${piece.nodeId}`)]
  })

test.describe('a mark for what leaves a shape', () => {
  test('a source marked from the list of commands gives its work one colour all the way, and the legend says where it is from', async ({ page }) => {
    const errors = await openApp(page, EXAMPLE)
    expect(await marks(page)).toEqual({})

    // Found by what a person would type, and run by Enter.
    await expect(await askFor(page, 'give every source')).toContainText('Give every source its own colour')
    await page.keyboard.press('Enter')
    await expect.poll(async () => Object.keys(await marks(page))).toContain(SOURCE)
    const marked = await marks(page)

    // Played until the work that left the source has become a pull request, past the second shape.
    await page.keyboard.press(PLAY_KEY)
    await expect.poll(() => kindsOnStage(page), { timeout: 60_000 }).toContain('pull-request')
    await page.keyboard.press(PLAY_KEY)
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    expect(await kindsOnStage(page)).toContain('pull-request')

    const colours = await tileColours(page)
    expect(colours.length).toBeGreaterThan(0)
    expect(colours).not.toContain(PULL_REQUEST)
    for (const colour of colours) expect(Object.values(marked)).toContain(colour)
    expect(colours).toContain(marked[SOURCE])

    await expect(page.getByTestId('legend-marks')).toContainText(`from ${SOURCE}`)

    // One undo step takes the marks away again, and the tiles have the colours of what they are.
    await page.keyboard.press('ControlOrMeta+z')
    expect(await marks(page)).toEqual({})
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    expect(await tileColours(page)).toContain(PULL_REQUEST)
    await expect(page.getByTestId('legend-marks')).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test('a stepped story shows a piece in the mark’s colour once it has left the marked shape, and not on its way into it', async ({ page }) => {
    const errors = await openApp(page, EXAMPLE)
    // "Pull request" alone is marked: a task becomes a pull request there, and its visit takes no time, so the
    // hop into it and the hop out of it are made in one instant of the run's clock.
    await tabTo(page, 'Pull request')
    await markByKeys(page, 'where it came from')
    await expect.poll(() => marks(page)).toEqual({ 'Pull request': FIRST_COLOUR })
    await page.keyboard.press('Escape')

    // Each press of the step key tells one hop; a step is over when the piece rests where the hop led.
    const step = async (key: string, rests: string) => {
      await page.keyboard.press(key)
      await expect.poll(() => piecesNow(page), { timeout: 30_000 }).toEqual([rests])
    }
    await step("'", 'at n_agents')
    await step("'", 'at n_pull_request')
    // It stands at the marked shape and has not left it: a pull request in a pull request's colour.
    await expect.poll(() => tileColours(page)).toEqual([PULL_REQUEST])
    await step("'", 'at n_ci')
    await expect.poll(() => tileColours(page)).toEqual([FIRST_COLOUR])
    // A step back: at the marked shape again, as it was before it left.
    await step(';', 'at n_pull_request')
    await expect.poll(() => tileColours(page)).toEqual([PULL_REQUEST])
    expect(errors).toEqual([])
  })

  test('in Basic the mark is set by keys in the shape’s properties, and its dots keep the colour on a connector of another colour', async ({ page }) => {
    const errors = await openApp(page, 'app=basic&sample=kitchen&mode=2d')
    // The shape where the data starts.
    await tabTo(page, 'Rounded box')

    // By the words “dot colour” the list of commands leads to the row, with the keyboard on it; the arrow keys choose.
    await markByKeys(page, 'dot colour')
    await expect.poll(() => marks(page)).toEqual({ 'Rounded box': ROUNDED_BOX_COLOUR })

    // Played: on the blue connector two shapes on, the dots that left the marked shape are still its colour.
    await page.keyboard.press('Escape')
    await page.keyboard.press(PLAY_KEY)
    // A dot is on that short connector for a third of a second, and comes two or three times a minute: so the page
    // itself looks, in every frame it draws (`waitForFunction` asks in each animation frame), and answers with the
    // colours of the first dots it finds there. A poll from here looks once a second and misses them more often
    // than not. A wait for a state, not a bound of time: the first dot is there after about twelve seconds.
    const firstOnTheBlueConnector = await page.waitForFunction(
      () => {
        const { useDoc, sim } = window.__app
        const blue = (Object.values(useDoc.getState().doc.edges) as Array<{ id: string; style: { color: string } }>).find((edge) => edge.style.color === '#2f5fd0')
        const colours = [...new Set((sim.flowEngine.packets as Array<{ edgeId: string; color: string }>).filter((packet) => packet.edgeId === blue?.id).map((packet) => packet.color))]
        return colours.length > 0 ? colours : null
      },
      null,
      { timeout: 60_000 },
    )
    expect(await firstOnTheBlueConnector.jsonValue()).toEqual([ROUNDED_BOX_COLOUR])
    expect(errors).toEqual([])
  })

  test('the icon and the form of a mark are chosen by keys under its colour, and the tiles that left the shape wear them', async ({ page }) => {
    const errors = await openApp(page, EXAMPLE)
    await tabTo(page, SOURCE)
    await markByKeys(page, 'mark')
    // Tab: the colour. Tab: the icon, whose list takes a name typed into it. Tab: the form, the same way.
    await page.keyboard.press('Tab')
    for (const [list, entry] of [
      ['Icon of what leaves here', 'Rocket'],
      ['Form of what leaves here', 'Diamond'],
    ]) {
      await page.keyboard.press('Tab')
      await expect(page.locator(':focus')).toHaveAttribute('aria-label', list)
      await page.keyboard.press('Enter')
      await page.keyboard.type(entry)
      await page.keyboard.press('Enter')
      await expect(page.locator(`.work-mark-row [aria-label="${list}"]`)).toContainText(entry)
    }
    const whole = () =>
      page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ mark?: object }>).flatMap((node) => node.mark ?? []))
    expect(await whole()).toEqual([{ color: FIRST_COLOUR, glyph: 'rocket', form: 'diamond' }])
    await page.keyboard.press('Escape')

    // Played: every tile on the stage left the source, and is a diamond (the form's number rides with the ring's).
    await page.keyboard.press(PLAY_KEY)
    const forms = () =>
      page.evaluate(() => {
        const found = new Set<number>()
        // oxlint-disable-next-line typescript/no-explicit-any
        window.__app.bridge.root.scene.traverse((o: any) => {
          const tint = o.geometry?.attributes?.tint
          if (!tint || !o.geometry.attributes.place) return
          const data: Float32Array = tint.data.array
          const each: number = tint.data.stride
          for (let i = 0; i < o.geometry.instanceCount; i++) if (data[i * each + 7] === 0) found.add(Math.floor(data[i * each + 15] / 2))
        })
        return [...found]
      })
    await expect.poll(forms, { timeout: 60_000 }).toEqual([3])
    expect(await tileColours(page)).toEqual([FIRST_COLOUR])
    await expect(page.getByTestId('legend-marks').locator('polygon')).toHaveCount(1)
    expect(errors).toEqual([])
  })

  test('in a window of 1280 by 720 the legend of Simulate shows every mark whole while the run plays: no line is cut by the card', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    const errors = await openApp(page, `${EXAMPLE}&view=simulate`)
    // Three marked shapes and a scenario that starts work at each: a piece wears the mark of the FIRST marked
    // shape it leaves, so the legend lists a mark only where work started at its shape or reached it with none.
    const MARKED = [SOURCE, 'Coding agents', 'Pull request']
    await page.evaluate((names) => {
      const { useDoc, useUI } = window.__app
      const starts: Array<{ at: { node: string }; when: number; count: number }> = []
      useDoc.getState().apply((draft: { nodes: Record<string, { id: string; label: string; mark?: { color: string } }> }) => {
        for (const node of Object.values(draft.nodes)) {
          if (!names.includes(node.label)) continue
          node.mark = { color: '#cc79a7' }
          starts.push({ at: { node: node.id }, when: 0, count: 4 })
        }
      })
      useUI.getState().setScenario(useDoc.getState().addScenario({ name: 'Work from three shapes', starts }))
    }, MARKED)
    await page.keyboard.press(PLAY_KEY)

    /**
     * Each mark of the legend by its shape's name, and whether its line is whole: drawn, and cut by nothing
     * between it and the card that scrolls or hides what it holds (the lens's list once did).
     */
    const lines = () =>
      page.evaluate(() => {
        const card = document.querySelector('[data-testid="legend"]')
        const list = card?.querySelector('[data-testid="legend-marks"]')
        if (!card || !list) return []
        const cutBy = (line: Element): boolean => {
          const box = line.getBoundingClientRect()
          for (let outer = line.parentElement; outer; outer = outer === card ? null : outer.parentElement) {
            if (!/(auto|scroll|hidden)/.test(getComputedStyle(outer).overflowY)) continue
            const within = outer.getBoundingClientRect()
            if (box.top < within.top - 0.5 || box.bottom > within.bottom + 0.5) return true
          }
          return box.height === 0
        }
        return [...list.querySelectorAll('[data-mark]')].map((line) => `${line.getAttribute('aria-label') ?? line.textContent}: ${line.hasAttribute('data-unseen') || cutBy(line) ? 'cut' : 'whole'}`)
      })
    // In the order work first took them, which is the run's: held as a set.
    await expect.poll(async () => (await lines()).sort(), { timeout: 60_000 }).toEqual(MARKED.map((name) => `from ${name}: whole`).sort())
    // The card holds all of it in the room the stage leaves it, and still says what work waits for.
    expect(await page.evaluate(() => {
      const card = document.querySelector('[data-testid="legend"]')!
      return card.scrollHeight - card.clientHeight
    })).toBe(0)
    await expect(page.getByTestId('legend-waits')).toBeVisible()
    expect(errors).toEqual([])
  })

  test('in Basic a drawing with three starting points colours the dots of each by itself: each keeps its colour to the end, the block says which colour is from which shape while data flows, the row reads Auto with that colour, and the drawing gets no word of it', async ({ page }) => {
    const QUERY = 'app=basic&sample=c4-deployment&mode=2d'
    const errors = await openApp(page, QUERY)
    /** The starting points of the drawing by their names, each with the colour that the flow gives what leaves it. */
    const colourOfStarts = async (): Promise<Record<string, string>> => {
      const read = await page.waitForFunction(() => {
        const { useDoc, sim } = window.__app
        const topology = sim.flowEngine.topology
        const { nodes } = useDoc.getState().doc
        return topology.sources.length === 0 ? null : Object.fromEntries(topology.sources.map((id: string) => [nodes[id].label, topology.nodes.get(id).auto]))
      })
      return (await read.jsonValue()) as Record<string, string>
    }
    const undoSteps = () => page.evaluate(() => window.__app.useDoc.getState().past.length)

    // At rest: no block on the stage, and the row of a starting point reads "Auto" with the colour its data gets.
    const colours = await colourOfStarts()
    const names = Object.keys(colours)
    expect(names).toHaveLength(3)
    expect(Object.values(colours)).toEqual(DARK_LIST.slice(0, 3))
    await expect(page.getByTestId('flow-marks')).toHaveCount(0)
    const steps = await undoSteps()
    await tabTo(page, names[0])
    await expect(page.locator('.work-mark-row .k-select')).toContainText('Auto')
    await expect(page.locator('.work-mark-row__auto')).toHaveAttribute('aria-label', /^Auto colour: /)
    expect(await page.locator('.work-mark-row__auto svg > g').first().getAttribute('fill')).toBe(colours[names[0]])
    await page.keyboard.press('Escape')

    // Played: the page itself looks in every frame it draws and keeps the colours of the dots it finds, on the
    // connectors that leave each starting point and on the later ones. A wait for a state, not for a time.
    await page.keyboard.press(PLAY_KEY)
    const seen = await page.waitForFunction(
      () => {
        const { useDoc, sim } = window.__app
        const { doc } = useDoc.getState()
        const topology = sim.flowEngine.topology
        const kept = ((window as unknown as { dotsSeen?: Record<string, string[]> }).dotsSeen ??= {})
        for (const packet of sim.flowEngine.packets as Array<{ edgeId: string; color: string }>) {
          const from = doc.edges[packet.edgeId].source.nodeId
          const where = topology.sources.includes(from) ? doc.nodes[from].label : 'later'
          if (!(kept[where] ??= []).includes(packet.color)) kept[where].push(packet.color)
        }
        return Object.keys(kept).length === topology.sources.length + 1 && kept.later.length >= 2 ? kept : null
      },
      null,
      { timeout: 60_000 },
    )
    const dots = (await seen.jsonValue()) as Record<string, string[]>
    for (const name of names) expect(dots[name], name).toEqual([colours[name]])
    for (const colour of dots.later) expect(Object.values(colours)).toContain(colour)

    // While data flows the block says which colour is from which shape.
    const block = page.getByTestId('flow-marks')
    await expect(block.getByRole('listitem')).toHaveText(names.map((name) => `from ${name.replace(/\s+/g, ' ')}`))
    expect(await block.locator('svg > g:first-child').evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute('fill')))).toEqual(names.map((name) => colours[name]))

    // Nobody set anything: no shape holds a mark and Undo has no step more. Opened again, the same shapes have the same colours.
    expect(await marks(page)).toEqual({})
    expect(await undoSteps()).toBe(steps)
    await openApp(page, QUERY)
    expect(await colourOfStarts()).toEqual(colours)
    expect(errors).toEqual([])
  })

  test('in Basic the colours that starting shapes give their dots follow the canvas: on the dark canvas they are the first of the dark list, on Paper the first of the light list, the row and the block show the same, and no shape gets a mark', async ({ page }) => {
    const errors = await openApp(page, 'app=basic&sample=c4-deployment&mode=2d')
    /** The starting shapes in the order of the document, as the graph of the flow says them: the name of each and the colour it gives its dots. */
    const starts = (): Promise<Array<{ name: string; colour: string }>> =>
      page.evaluate(() => {
        const { useDoc, sim } = window.__app
        const topology = sim.flowEngine.topology
        const { nodes } = useDoc.getState().doc
        return topology.sources.map((id: string) => ({ name: nodes[id].label, colour: topology.nodes.get(id).auto }))
      })
    const coloursOfStarts = async () => (await starts()).map(({ colour }) => colour)
    const undoSteps = () => page.evaluate(() => window.__app.useDoc.getState().past.length)
    const rowDot = page.locator('.work-mark-row__auto')

    // As the example opens, on its dark canvas: the first colours of the dark list, in the order of the document.
    await expect.poll(async () => (await starts()).length).toBeGreaterThanOrEqual(2)
    const shapes = await starts()
    expect(shapes.map(({ colour }) => colour)).toEqual(DARK_LIST.slice(0, shapes.length))
    const steps = await undoSteps()
    await tabTo(page, shapes[0].name)
    await expect(rowDot.locator('svg > g').first()).toHaveAttribute('fill', DARK_LIST[0])
    await expect(rowDot).toHaveAttribute('aria-label', FIRST_NAMED.dark)

    // The canvas turns to Paper from the list of commands: the same shapes wear the first colours of the light list at once.
    const paper = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find(({ id }) => id === 'view.background.paper')!.title)
    await expect(await askFor(page, paper)).toContainText(paper)
    await page.keyboard.press('Enter')
    const light = LIGHT_LIST.slice(0, shapes.length)
    await expect.poll(coloursOfStarts).toEqual(light)
    await expect(rowDot.locator('svg > g').first()).toHaveAttribute('fill', LIGHT_LIST[0])
    await expect(rowDot).toHaveAttribute('aria-label', FIRST_NAMED.light)

    // Played: the block above the bar shows the colours of the light list in that order. It stands from Play on.
    await page.keyboard.press('Escape')
    await page.keyboard.press(PLAY_KEY)
    const dotsOfTheBlock = () => page.getByTestId('flow-marks').locator('svg > g:first-child').evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute('fill')))
    await expect.poll(dotsOfTheBlock).toEqual(light)

    // Nobody marked anything: no shape holds a mark, and Undo has one step more, the canvas colour.
    expect(await marks(page)).toEqual({})
    expect(await undoSteps()).toBe(steps + 1)
    expect(errors).toEqual([])
  })
})
