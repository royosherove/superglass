import { afterAll, describe, expect, it } from 'vitest'
import { parseArtwork } from '../src/art/parse'
import { closeThreeDoors, DIAGRAM, threeDoors } from './threeDoors'

/** A picture whose groups say its colours and its places, sent over HTTP, by the command line and by the MCP server's tool: one picture in the drawing. */

const LOAF =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 80"><g fill="#c98a4b"><rect width="100" height="80"/><g transform="translate(20 10)" fill="wheat"><rect width="30" height="20"/></g></g></svg>'
const OPS = [{ op: 'addShape', id: 'loaf', label: 'Loaf', artSvg: LOAF }]

afterAll(closeThreeDoors)

describe('a picture with groups, by every door', () => {
  it('keeps the colour and the place that a group says, with no warning about it', async () => {
    const doors = await threeDoors({
      api: { method: 'POST', route: '/ops', body: { ops: OPS }, text: (body) => (body.warnings ?? []).join('\n') },
      cli: { args: ['apply', DIAGRAM, '-', '--json'], stdin: JSON.stringify(OPS) },
      mcp: { tool: 'apply_ops', args: { ops: OPS } },
    })
    for (const by of ['api', 'cli', 'mcp'] as const) {
      const door = doors[by]
      expect(door.ok, door.text).toBe(true)
      expect(door.text).not.toContain('"artSvg":')
      const artwork = parseArtwork(door.document.nodes.loaf.artSvg ?? '').artwork
      expect([artwork?.width, artwork?.depth]).toEqual([100, 80])
      expect(artwork?.elements.map((el) => el.fill)).toEqual(['#c98a4b', '#f5deb3'])
      expect((artwork?.elements[1].geometry.d ?? '').startsWith('M20 10') || artwork?.elements[1].geometry.x === '20').toBe(true)
    }
  })
})
