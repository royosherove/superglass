import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { applyOps } from '../../api/ops'
import { HALOS_MOST } from '../../look/glow'
import { createDocument } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { haloWearersOf } from './wearers'

/**
 * The recipe of the pages for a line that glows on a dark canvas, read out of each page and applied to a
 * drawing: its connectors then wear a halo on the stage. And what the pages say of the halos that are drawn,
 * held against the bound of the stage.
 */

const PAGES = ['docs/api.md', 'skills/superglass/connector-operations.md']

const read = (file: string): string => readFileSync(fileURLToPath(new URL(`../../../${file}`, import.meta.url)), 'utf8')

/** The part of a page from the heading of the recipe to the next empty line after its last sentence. */
function recipePart(file: string): string {
  const page = read(file)
  const from = page.indexOf('**A line that glows on a dark canvas.**')
  return from < 0 ? '' : page.slice(from, page.indexOf('\n\n', page.indexOf('```\n', page.indexOf('```json', from)) + 5))
}

/** The operations of the recipe: one a line of its block. */
function recipeOps(file: string): Array<Record<string, unknown>> {
  const block = recipePart(file).split('```json\n')[1]?.split('\n```')[0] ?? ''
  return block.split('\n').filter((line) => line.trim() !== '').map((line) => JSON.parse(line))
}

/** A pier of four huts on a white canvas, with a plank from each to the next. */
function pier(): ArchDocument {
  const huts = ['bait', 'nets', 'ropes', 'tar']
  return applyOps(createDocument('Pier'), [
    { op: 'setSettings', background: '#ffffff' },
    ...huts.map((id) => ({ op: 'addShape', id, label: id })),
    ...huts.slice(1).map((id, at) => ({ op: 'connect', id: `plank${at}`, from: huts[at], to: id })),
  ]).doc
}

const NOTHING_IN_HAND = { nodeIds: [], edgeIds: [] }
const connectorsLit = (doc: ArchDocument): number => haloWearersOf(doc, NOTHING_IN_HAND).connectors.size

describe('the recipe of the pages for a line that glows on a dark canvas', () => {
  it('is the same in both pages', () => {
    const [first, second] = PAGES.map(recipePart)
    expect(first).not.toBe('')
    expect(second).toBe(first)
  })

  it.each(PAGES)('%s: its operations give every connector of a drawing a halo on the stage', (file) => {
    const ops = recipeOps(file)
    expect(ops.map((op) => op.op)).toEqual(['setSettings', 'updateWhere'])
    const plain = pier()
    expect(connectorsLit(plain)).toBe(0)
    expect(connectorsLit(applyOps(plain, ops).doc)).toBe(Object.keys(plain.edges).length)
  })

  it('the same glow on connectors in the usual ink on a light canvas gives no halo', () => {
    const [, lit] = recipeOps(PAGES[0])
    const glow = ((lit.set as { style: { glow: number } }).style.glow)
    const { doc } = applyOps(pier(), [{ op: 'updateWhere', connectors: {}, set: { style: { glow } } }])
    expect(Object.values(doc.edges).map((edge) => edge.style.glow)).toEqual([glow, glow, glow])
    expect(connectorsLit(doc)).toBe(0)
  })

  it.each(PAGES)('%s says the most halos that the stage draws at a time', (file) => {
    expect(recipePart(file)).toContain(`${HALOS_MOST} halos at the most are drawn at a time.`)
  })
})
