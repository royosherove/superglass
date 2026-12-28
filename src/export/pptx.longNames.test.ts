import { isMainThread } from 'node:worker_threads'
import JSZip from 'jszip'
import { describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { LIMITS } from '../model/validate'
import { itByTheClock, processorMs } from '../testing/time'
import { buildPptx } from './pptx'

/** How often the table of the label font is asked for the width of a character. */
const table = vi.hoisted(() => ({ asked: 0 }))
vi.mock('../scene/nodes/fontMetrics', async (original) => {
  const real = await original<typeof import('../scene/nodes/fontMetrics')>()
  return { ...real, bundledAdvance: (...args: Parameters<typeof real.bundledAdvance>) => (table.asked++, real.bundledAdvance(...args)) }
})

/** A mark that joins the letter before it and has no width of its own. */
const MARK = String.fromCodePoint(0x301)
const WORDS = ['order', 'payment', 'warehouse', 'a', 'ledger-entry', 'of', 'customers', 'queue']

/** A name of that many letters in everyday words; `first` says with which word it begins. */
function inWords(letters: number, first = 0): string {
  let name = WORDS[first % WORDS.length]
  for (let at = first + 1; name.length < letters; at++) name += ` ${WORDS[at % WORDS.length]}`
  return name.slice(0, letters).trimEnd()
}

/** A drawing of that many boxes of the usual size, each with its name. */
function boxes(count: number, name: (at: number) => string): ArchDocument {
  const doc = createDocument('Long names')
  for (let at = 0; at < count; at++) doc.nodes[`s${at}`] = createNode({ id: `s${at}`, layerId: doc.layers[0].id, label: name(at), x: (at % 50) * 200, z: Math.floor(at / 50) * 200 })
  return doc
}

/** How often the table is asked while the deck of a drawing is made. */
async function askedFor(doc: ArchDocument): Promise<number> {
  table.asked = 0
  await buildPptx(doc)
  return table.asked
}

/** The words of every slide of a deck, run by run. */
async function runsOf(doc: ArchDocument): Promise<string[]> {
  const zip = await JSZip.loadAsync(await (await buildPptx(doc)).arrayBuffer())
  const slides = Object.keys(zip.files).filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
  const xml = await Promise.all(slides.map((name) => zip.files[name].async('string')))
  return xml.flatMap((slide) => [...slide.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((run) => run[1]))
}

/** The most that the table is asked for one letter of a long name: about three times is what a deck takes. */
const ASKED_A_LETTER = 10

describe('a deck of a drawing with long names', () => {
  // Held as counts, so no clock is read: how often the table of the font is asked for a width.
  it('500 boxes named with 2,000 letters ask the table a few times for each letter, and under 12 times as often as with 200 letters', async () => {
    const [ofLong, ofShort] = [await askedFor(boxes(500, (at) => inWords(2_000, at))), await askedFor(boxes(500, (at) => inWords(200, at)))]
    expect(ofLong / (500 * 2_000), `${ofLong} times for 500 names of 2,000 letters`).toBeLessThan(ASKED_A_LETTER)
    expect(ofLong / ofShort, `${ofLong} times against ${ofShort}`).toBeLessThan(12)
  })

  const names: [string, string, string][] = [
    ['the longest name that a file may give, in words', inWords(LIMITS.label), ' '],
    ['a name of one long word', 'a'.repeat(2_000), ''],
    ['a name of letters that each carry a mark', `e${MARK}`.repeat(1_000), ''],
  ]
  it.each(names)('%s stands whole on its slide, and the table is asked a few times for each letter', async (_, name, between) => {
    const doc = boxes(1, () => name)
    expect((await runsOf(doc)).join(between)).toContain(name)
    const asked = await askedFor(doc)
    expect(asked / name.length, `${asked} times for ${name.length} letters`).toBeLessThan(ASKED_A_LETTER)
  })

  // 2,500 boxes of 2,000 letters: 2.7 s of the processor alone, and 2.6 s beside nine busy programs on the same four
  // processors, where 5.5 s pass on the wall (28 December 2026). The processor's clock counts the whole process, so the
  // bound is of the deck alone only while each test file runs in a process of its own: in a pool of threads the row's
  // first line is red.
  itByTheClock('2,500 boxes named with 2,000 letters become a deck in under five seconds', async () => {
    expect(isMainThread, 'this file runs in a process of its own').toBe(true)
    const doc = boxes(2_500, (at) => inWords(2_000, at))
    let quickest = Infinity
    for (let run = 0; run < 2 && quickest >= 5_000; run++) {
      const began = processorMs()
      await buildPptx(doc)
      quickest = Math.min(quickest, processorMs() - began)
    }
    expect(quickest).toBeLessThan(5_000)
  })
})
