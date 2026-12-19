import { describe, expect, it } from 'vitest'
import { sankeysOf } from '../model/sankey'
import { arrow, box, drawn, holdsOfEveryFixture, opened } from './testing/file'

/*
 * A page of thick lines with no heads is a Sankey only where what flows into a shape flows out of it again, at
 * every shape that something flows through, and where its bands close no ring. Every drawing here is made up.
 */

/** A thick line with no head. */
const thick = (width: number): string => `strokeWidth=${width};endArrow=none`

/** Shapes in a row, by their names, and lines between them, each as "from to width". */
function page(names: readonly string[], lines: readonly string[]): string {
  const shapes = names.map((name, at) => box(name, name, 160 * (at % 6), 120 * Math.floor(at / 6)))
  const joins = lines.map((one, at) => {
    const [from, to, width] = one.split(' ')
    return arrow(`e${at}`, from, to, thick(Number(width)))
  })
  return drawn(...shapes, ...joins)
}

/** What a page opened as: whether it is a Sankey, and how many shapes and connectors it holds. */
async function openedAs(fixture: string) {
  const { sankey, doc, counts } = await opened(fixture)
  return { sankey: sankey !== undefined, sankeys: sankeysOf(doc).length, shapes: counts.shapes, connectors: counts.connectors }
}

const asShapes = (shapes: number, connectors: number) => ({ sankey: false, sankeys: 0, shapes, connectors })

describe('a draw.io page of thick lines where some shape takes in another amount than it gives out opens as shapes and connectors', () => {
  it('a network map: a trunk of routers of one width with a switch hung on a router in its middle', async () => {
    const map = page(['Edge', 'Core', 'Hall', 'Annex', 'Switch'], ['Edge Core 8', 'Core Hall 8', 'Hall Annex 8', 'Core Switch 5'])
    expect(await openedAs(map)).toEqual(asShapes(5, 4))
  })

  it('an organisation chart: two leads under a head, one with two people and one with one', async () => {
    const chart = page(['Head', 'Sales', 'Works', 'Ann', 'Bo', 'Cy'], ['Head Sales 10', 'Head Works 10', 'Sales Ann 5', 'Sales Bo 5', 'Works Cy 5'])
    expect(await openedAs(chart)).toEqual(asShapes(6, 5))
  })

  it('a flowchart whose arrows were taken off: a line of steps with a way out at a decision', async () => {
    const chart = page(['Start', 'Check', 'Build', 'Test', 'Ship', 'Reject'], ['Start Check 6', 'Check Build 6', 'Build Test 6', 'Test Ship 6', 'Check Reject 5'])
    expect(await openedAs(chart)).toEqual(asShapes(6, 5))
  })

  it('a mind map: two branches of a thought, one with two leaves of half its width and one with one', async () => {
    const map = page(['Trip', 'Food', 'Route', 'Bread', 'Tea', 'Ferry'], ['Trip Food 12', 'Trip Route 12', 'Food Bread 6', 'Food Tea 6', 'Route Ferry 6'])
    expect(await openedAs(map)).toEqual(asShapes(6, 5))
  })

  it('a timeline: five years on one line with a note hung on two of them', async () => {
    const years = page(['2019', '2020', '2021', '2022', '2023', 'Moved', 'Grew'], ['2019 2020 8', '2020 2021 8', '2021 2022 8', '2022 2023 8', '2020 Moved 5', '2021 Grew 5'])
    expect(await openedAs(years)).toEqual(asShapes(7, 6))
  })
})

describe('a draw.io page whose thick lines close a ring opens as shapes and connectors', () => {
  it('a ring of three, each shape taking in as much as it gives out', async () => {
    expect(await openedAs(page(['Sow', 'Reap', 'Store'], ['Sow Reap 10', 'Reap Store 10', 'Store Sow 9']))).toEqual(asShapes(3, 3))
  })

  it('two shapes joined there and back, with a line on to a third', async () => {
    expect(await openedAs(page(['Ask', 'Answer', 'Archive'], ['Ask Answer 10', 'Answer Ask 9', 'Ask Archive 9']))).toEqual(asShapes(3, 3))
  })

  it('a ring of a thousand shapes, walked once', async () => {
    const names = Array.from({ length: 1000 }, (_, at) => `s${at}`)
    const ring = page(names, names.map((name, at) => `${name} ${names[(at + 1) % names.length]} ${at % 2 === 0 ? 10 : 9}`))
    expect(await openedAs(ring)).toEqual(asShapes(1000, 1000))
  })
})

describe('a draw.io page of thick lines where every shape gives out what it takes in opens as a Sankey', () => {
  it('a mill that takes 50 and gives 30 and 20', async () => {
    const works = page(['Quarry', 'Mill', 'Yard', 'Tip'], ['Quarry Mill 50', 'Mill Yard 30', 'Mill Tip 20'])
    expect(await openedAs(works)).toEqual({ sankey: true, sankeys: 1, shapes: 4, connectors: 3 })
  })

  it('a chain that widens by less than a hand draws amiss, with a branch into its last shape', async () => {
    const chain = page(['Well', 'Pump', 'Tank', 'Rain'], ['Well Pump 7', 'Pump Tank 8', 'Rain Tank 5'])
    expect(await openedAs(chain)).toEqual({ sankey: true, sankeys: 1, shapes: 4, connectors: 3 })
  })
})

holdsOfEveryFixture(2)
