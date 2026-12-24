import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { zoneOfNode } from '../model/factory'
import type { ArchDocument, DiagramContent, NodeItem } from '../model/types'
import { loadSample, SAMPLES } from './index'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))

/** A drawing and every diagram inside it. */
const contentsOf = (doc: ArchDocument): DiagramContent[] => [doc, ...Object.values(doc.diagrams ?? {})]

/** Every example of the app, opened. */
function examples(): ArchDocument[] {
  return SAMPLES.map(({ id }) => {
    const doc = loadSample(id)
    if (!doc) throw new Error(`no example ${id}`)
    return doc
  })
}

/** Every file of this ending under a folder of the repository. */
function filesUnder(folder: string, ending: string): string[] {
  return readdirSync(join(ROOT, folder), { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith(ending)).map((name) => join(ROOT, folder, name))
}

/** How many styles in what a file holds say a radius, at any depth. */
function stylesThatSayRadius(held: unknown): number {
  if (held === null || typeof held !== 'object') return 0
  const own = 'style' in held && held.style !== null && typeof held.style === 'object' && 'radius' in held.style ? 1 : 0
  return own + Object.values(held).reduce<number>((sum, inner) => sum + stylesThatSayRadius(inner), 0)
}

/** The zone that each shape of a drawing stands in, by the id of the shape. */
function membership(doc: ArchDocument): Record<string, string | null> {
  const stands: Record<string, string | null> = {}
  contentsOf(doc).forEach((content, at) => {
    for (const node of Object.values(content.nodes)) stands[`${at} ${node.id}`] = zoneOfNode(content, node)?.id ?? null
  })
  return stands
}

describe('the corner radius of a zone, over the examples', () => {
  it('no zone of an example says a radius: every example draws as it drew', () => {
    const zones = examples().flatMap((doc) => contentsOf(doc).flatMap((content) => Object.values(content.nodes).filter((node) => node.kind === 'zone')))
    expect(zones.length).toBe(119)
    expect(zones.filter((zone: NodeItem) => 'radius' in zone.style)).toHaveLength(0)
  })

  it('no style of a drawing under examples and of a shape file under builtin says a radius', () => {
    const files = [...filesUnder('examples', '.json'), ...filesUnder('builtin', '.json')]
    expect(files.length).toBeGreaterThan(400)
    expect(files.reduce((sum, file) => sum + stylesThatSayRadius(JSON.parse(readFileSync(file, 'utf8'))), 0)).toBe(0)
  })

  it('a zone with the roundest corner holds the shapes that it held: membership is asked of the box of a zone', () => {
    let standing = 0
    for (const doc of examples()) {
      const before = membership(doc)
      const round = structuredClone(doc)
      for (const content of contentsOf(round)) {
        for (const node of Object.values(content.nodes)) if (node.kind === 'zone') node.style.radius = Math.min(node.size.width, node.size.depth) / 2
      }
      expect(membership(round)).toEqual(before)
      standing += Object.values(before).filter((zone) => zone !== null).length
    }
    expect(standing).toBe(312)
  })
})
