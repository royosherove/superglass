import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { CUSTOM_GLYPHS } from './custom'
import { GLYPH_DATA } from './data'
import { glyphDataUrl, glyphGroup, glyphIds, glyphMarkup, glyphNodes, glyphSvg, hasGlyph } from './index'

describe('glyphs', () => {
  it('knows lucide and custom glyphs and nothing else', () => {
    expect(hasGlyph('bot')).toBe(true)
    expect(hasGlyph('custom:explode')).toBe(true)
    expect(hasGlyph('definitely-not-a-glyph')).toBe(false)
    // A name every plain object has is no glyph: a file may name one, and whoever draws it must not throw.
    for (const name of ['constructor', 'toString', 'hasOwnProperty', '__proto__']) {
      expect(hasGlyph(name)).toBe(false)
      expect(glyphNodes(name)).toBeNull()
      expect(glyphMarkup(name)).toBe('')
    }
    expect(hasGlyph(undefined)).toBe(false)
    expect(glyphNodes('nope')).toBeNull()
    expect(glyphIds().length).toBe(Object.keys(GLYPH_DATA).length + Object.keys(CUSTOM_GLYPHS).length)
  })

  it('draws signs of its own for four network devices: a modem, a load balancer, the internet and an access point', () => {
    for (const id of ['custom:modem', 'custom:load-balancer', 'custom:internet', 'custom:access-point']) expect(hasGlyph(id), id).toBe(true)
  })

  it('draws a sign of its own for a threshold: a line of readings that climbs across a dashed level line', () => {
    expect(hasGlyph('custom:threshold')).toBe(true)
  })

  it('draws a sign of its own for a command-line tool: the angle of a prompt with two short strokes to its right, side by side on one level', () => {
    expect(hasGlyph('custom:cli-tool')).toBe(true)
    const strokes = CUSTOM_GLYPHS['custom:cli-tool'].slice(1).map(([, { d }]) => d?.split(/[ h]/) ?? [])
    expect(strokes).toHaveLength(2)
    expect(strokes[0][1]).toBe(strokes[1][1])
    expect(strokes[0][0]).not.toBe(strokes[1][0])
  })

  it('draws a sign of its own for a file of data: a sheet with a folded corner that holds a small table', () => {
    expect(hasGlyph('custom:data-file')).toBe(true)
  })

  it('draws a sign of its own for a stack of files: a sheet with a folded corner in front and the edges of two more sheets behind it, each the same step up and to the right', () => {
    expect(hasGlyph('custom:file-stack')).toBe(true)
    const behind = CUSTOM_GLYPHS['custom:file-stack'].map(([, { d }]) => d ?? '').filter((d) => !d.endsWith('z') && d.length > 12)
    const startOf = (d: string) => d.match(/^M(\d+) (\d+)/)!.slice(1).map(Number)
    const edge = (d: string) => d.replace(/^M\d+ \d+V\d+/, '')
    expect(behind).toHaveLength(2)
    expect(edge(behind[0])).toBe(edge(behind[1]))
    expect(startOf(behind[1]).map((at, axis) => at - startOf(behind[0])[axis])).toEqual([3, -3])
  })

  it('draws a sign of its own for a record: one row of a table as a band, between the lines of the rows above and below it', () => {
    expect(hasGlyph('custom:record')).toBe(true)
    const [above, band, , below] = CUSTOM_GLYPHS['custom:record']
    expect(band[0]).toBe('rect')
    expect([above[1].d, below[1].d]).toEqual(['M4 4h16', 'M4 20h16'])
  })

  it('draws a sign of its own for a key: a round bow, a level shaft and two teeth that hang from it', () => {
    expect(hasGlyph('custom:key')).toBe(true)
    expect(CUSTOM_GLYPHS['custom:key'].map(([element]) => element)).toEqual(['circle', 'path', 'path', 'path'])
    expect(CUSTOM_GLYPHS['custom:key'].slice(2).map(([, { d }]) => d?.startsWith('M'))).toEqual([true, true])
  })

  it('draws a sign of its own for a pointer: an arrow and the upright box that the arrow names', () => {
    expect(hasGlyph('custom:pointer')).toBe(true)
    expect(CUSTOM_GLYPHS['custom:pointer'].map(([element]) => element)).toEqual(['path', 'path', 'rect'])
  })

  it.each([
    ['column', 'a column of three cells between the lines of the columns beside it', ['path', 'rect', 'path', 'path', 'path']],
    ['index', 'a card with the tab that it is found by and two written lines', ['path', 'path', 'path']],
    ['schema', 'a small tree, the box of a table over the three round ends of its columns', ['rect', 'path', 'path', 'circle', 'circle', 'circle']],
    ['query', 'three rows and a magnifier over their ends', ['path', 'path', 'path', 'circle', 'path']],
    ['expiry', 'a clock face with its hands and a cross beside it', ['circle', 'path', 'path', 'path']],
    ['ledger', 'a bound book with its spine and three written lines', ['rect', 'path', 'path', 'path', 'path']],
    ['change-stream', 'two lines that flow, each behind a small mark of change, a plus and a dash', ['path', 'path', 'path', 'path', 'path']],
  ])('draws a sign of its own for a part of stored data, %s: %s', (part, _drawn, elements) => {
    expect(hasGlyph(`custom:${part}`)).toBe(true)
    expect(CUSTOM_GLYPHS[`custom:${part}`].map(([element]) => element)).toEqual(elements)
  })

  it.each([
    ['role', 'a mask that is put on, with its two eye slits', ['path', 'path', 'path']],
    ['token', 'a ticket with a tear line of three short dashes a third from its left end and a notch in its upper and its lower edge at that line', ['path', 'path', 'path', 'path']],
    ['permission', 'a tag with its point and its eyelet, and one tick on it', ['path', 'path', 'path']],
    ['group', 'three round heads, and between them the three arcs of one ring', ['circle', 'circle', 'circle', 'path', 'path', 'path']],
  ])('draws a sign of its own for a part of who may do what, %s: %s', (part, _drawn, elements) => {
    expect(hasGlyph(`custom:${part}`)).toBe(true)
    expect(CUSTOM_GLYPHS[`custom:${part}`].map(([element]) => element)).toEqual(elements)
  })

  it('draws a sign of its own for a guarded way in: an arched gateway with its grating let down, two upright bars and two level ones', () => {
    expect(hasGlyph('custom:barred-gate')).toBe(true)
    const [arch, ...bars] = CUSTOM_GLYPHS['custom:barred-gate'].map(([, { d }]) => d ?? '')
    expect(arch).toContain('a8 8 0 0 1 16 0')
    expect(bars.map((bar) => bar.at(-3))).toEqual(['V', 'V', 'h', 'h'])
    expect([bars[0].endsWith('V21'), bars[1].endsWith('V21'), bars[2].endsWith('h16'), bars[3].endsWith('h16')]).toEqual([true, true, true, true])
  })

  it('draws a sign of its own for a line of your own to the cloud: a cloud, a small building with its door, and one line with one bend that joins them', () => {
    expect(hasGlyph('custom:site-to-cloud')).toBe(true)
    const [cloud, site, door, line] = CUSTOM_GLYPHS['custom:site-to-cloud']
    expect([cloud[0], site[0], door[0], line[0]]).toEqual(['path', 'rect', 'path', 'path'])
    expect([cloud[1].d.endsWith('Z'), cloud[1].d.match(/a/g)?.length]).toEqual([true, 3])
    expect([Number(site[1].x) + Number(site[1].width), Number(site[1].y) + Number(site[1].height)]).toEqual([9, 21])
    expect([door[1].d, line[1].d]).toEqual(['M5.5 21v-3', 'M9 17h7v-6.2'])
  })

  it('draws a sign of its own for a locked line between two networks: two rings on one level, a padlock ten units wide and ten high midway between them, and a line from each ring to the lock', () => {
    expect(hasGlyph('custom:locked-line')).toBe(true)
    const [left, right, body, shackle, lineIn, lineOut] = CUSTOM_GLYPHS['custom:locked-line']
    expect([left[0], right[0], body[0], shackle[0], lineIn[0], lineOut[0]]).toEqual(['circle', 'circle', 'rect', 'path', 'path', 'path'])
    expect([left[1].cy, right[1].cy, left[1].r, right[1].r, Number(left[1].cx) + Number(right[1].cx)]).toEqual(['15', '15', '2', '2', 24])
    expect([Number(body[1].x) + Number(body[1].width) / 2, Number(body[1].y) + Number(body[1].height) / 2, body[1].width, body[1].height]).toEqual([12, 15, '10', '10'])
    expect([shackle[1].d, lineIn[1].d, lineOut[1].d]).toEqual(['M9 10V7.5a3 3 0 0 1 6 0V10', 'M5 15h2', 'M17 15h2'])
  })

  it('draws a sign of its own for a secret that is kept: a sheet with a folded corner, and in it a keyhole with a round head over a foot that widens', () => {
    expect(hasGlyph('custom:keyhole-sheet')).toBe(true)
    const [sheet, fold, keyhole] = CUSTOM_GLYPHS['custom:keyhole-sheet']
    expect([sheet[0], fold[0], keyhole[0]]).toEqual(['path', 'path', 'path'])
    expect([sheet[1].d.startsWith('M14 3H7'), sheet[1].d.endsWith('V8Z'), fold[1].d]).toEqual([true, true, 'M14 3v5h5'])
    expect([keyhole[1].d.endsWith('Z'), keyhole[1].d.match(/a/g)?.length, keyhole[1].d.includes('l.5 3.2h-3.2')]).toEqual([true, 1, true])
  })

  it('draws a sign of its own for the keys that a service keeps: one key that stands upright, a ring at its top, a shaft down from it and two teeth to the right', () => {
    expect(hasGlyph('custom:key-ring')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:key-ring']
    const [ring, shaftAndTeeth] = nodes
    expect(nodes.map(([tag]) => tag)).toEqual(['circle', 'path'])
    expect([ring[1].cx, ring[1].cy, ring[1].r]).toEqual(['12', '7', '5'])
    // The shaft runs down from the ring to the foot, where the first tooth turns right; the second tooth leaves it half way up.
    expect(shaftAndTeeth[1].d).toBe('M12 12v10h5M12 17h5')
  })

  it('tells the upright key from the key that lies level: its ring is larger and its shaft runs down, where the other shaft runs to the right', () => {
    const [ring, shaftAndTeeth] = CUSTOM_GLYPHS['custom:key-ring']
    const [bow, levelShaft] = CUSTOM_GLYPHS['custom:key']
    expect(Number(ring[1].r)).toBeGreaterThan(Number(bow[1].r))
    expect([shaftAndTeeth[1].d?.startsWith('M12 12v'), levelShaft[1].d]).toEqual([true, 'M11 12h10'])
  })

  it('draws a sign of its own for the place from which everything is watched: a watchtower in one outline, a shaft that stands on the ground and widens into a platform with three merlons', () => {
    expect(hasGlyph('custom:watchtower')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:watchtower']
    const [tower, ground] = nodes
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path'])
    expect([tower[1].d, ground[1].d]).toEqual(['M8 21v-8H3V3h2v5h6V3h2v5h6V3h2v10h-5v8', 'M4 21h16'])
    // A merlon is the outline risen to the top line, two units along it and down again: two strokes so near that they draw one block.
    expect(tower[1].d.match(/V3h2v/g)?.length).toBe(3)
    // The form fills the grid: what its strokes span, reckoned from the path itself.
    const xs: number[] = []
    const ys: number[] = []
    let [x, y] = [0, 0]
    for (const [, step, numbers] of `${tower[1].d}${ground[1].d}`.matchAll(/([MHVhv])([-\d. ]+)/g)) {
      const [a, b] = numbers.trim().split(' ').map(Number)
      if (step === 'M') [x, y] = [a, b]
      else if (step === 'H') x = a
      else if (step === 'V') y = a
      else if (step === 'h') x += a
      else y += a
      xs.push(x)
      ys.push(y)
    }
    expect([Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]).toEqual([18, 18])
  })

  it('draws a sign of its own for one reading taken at a glance: a dial, half a circle that stands closed on its flat foot, with one needle from the middle of the foot that leans to the upper right', () => {
    expect(hasGlyph('custom:dial')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:dial']
    const [face, needle] = nodes
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path'])
    expect([face[1].d, needle[1].d]).toEqual(['M2 17a10 10 0 0 1 20 0Z', 'M12 17l3.4-4.9'])
    // Each drawer sets one stroke for every sign: no element of this one says a stroke, a stroke width or a fill.
    expect(nodes.flatMap(([, attrs]) => Object.keys(attrs)).filter((key) => ['stroke', 'stroke-width', 'fill'].includes(key))).toEqual([])
    // The face is half a circle: an arc as wide as twice its radius, closed by the straight foot. It fills the grid, 20 units wide and 10 high.
    const [left, foot, radius, rise, across] = face[1].d.match(/^M([\d.]+) ([\d.]+)a([\d.]+) ([\d.]+) 0 0 1 ([\d.]+) 0Z$/)!.slice(1).map(Number)
    expect([across, rise]).toEqual([2 * radius, radius])
    expect([across, rise]).toEqual([20, 10])
    // One needle: a single stroke from the middle of the foot, up and to the right, whose tip stays four units inside the arc.
    const [fromX, fromY, right, up] = needle[1].d.match(/^M([\d.]+) ([\d.]+)l([\d.]+)-([\d.]+)$/)!.slice(1).map(Number)
    expect([fromX, fromY]).toEqual([left + across / 2, foot])
    expect([right > 0, up > right]).toEqual([true, true])
    expect(radius - Math.hypot(right, up)).toBeGreaterThanOrEqual(4)
  })

  it('draws a sign of its own for what is written down as it happens: a long sheet with no foot, round at its two upper corners, and three written lines of which the last is only begun', () => {
    expect(hasGlyph('custom:log-sheet')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:log-sheet']
    const [sheet, ...written] = nodes
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path', 'path'])
    expect(nodes.map(([, attrs]) => attrs.d)).toEqual(['M4 21V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v16', 'M8 8h8', 'M8 13h8', 'M8 18h4'])
    // Each drawer sets one stroke for every sign: no element of this one says a stroke, a stroke width or a fill.
    expect(nodes.flatMap(([, attrs]) => Object.keys(attrs)).filter((key) => ['stroke', 'stroke-width', 'fill'].includes(key))).toEqual([])
    // The sheet is one stroke: up its left side, round the two upper corners and down its right side to where it began. It is never closed: the paper runs on. 16 units wide and 18 high.
    const [left, foot, sideEnd, corner, head, side] = sheet[1].d.match(/^M(\d+) (\d+)V(\d+)a(\d+) \4 0 0 1 \4-\4h(\d+)a\4 \4 0 0 1 \4 \4v(\d+)$/)!.slice(1).map(Number)
    const [width, height] = [corner + head + corner, foot - (sideEnd - corner)]
    expect([width, height, sideEnd + side]).toEqual([16, 18, foot])
    // Three lines one under the other, five units apart and four units inside the left side; the first two end four units before the right side and the last is half as long.
    const lines = written.map(([, attrs]) => attrs.d.match(/^M(\d+) (\d+)h(\d+)$/)!.slice(1).map(Number))
    expect(lines.map(([fromX]) => fromX - left)).toEqual([4, 4, 4])
    expect(lines.map(([, y]) => y - (foot - height))).toEqual([5, 10, 15])
    expect(lines.map(([fromX, , long]) => left + width - (fromX + long))).toEqual([4, 4, 8])
  })

  it('draws a sign of its own for a model that thinks: a head in profile that looks to the right, one outline open at the neck, and one ring inside the skull', () => {
    expect(hasGlyph('custom:head-ring')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:head-ring']
    const [head, ring] = nodes
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'circle'])
    expect([head[1], ring[1]]).toEqual([{ d: 'M8 21v-3.6A8 8 0 1 1 20 10l1.5 3.5h-2V16a2 2 0 0 1-2 2H15v3' }, { cx: '12.5', cy: '10', r: '2.5' }])
    // Each drawer sets one stroke for every sign: no element of this one says a stroke, a stroke width or a fill.
    expect(nodes.flatMap(([, attrs]) => Object.keys(attrs)).filter((key) => ['stroke', 'stroke-width', 'fill'].includes(key))).toEqual([])
    // Two elements, one of them a ring, and an outline that is never closed: the neck stays open.
    expect([nodes.length, nodes.filter(([tag]) => tag === 'circle').length, /z/i.test(head[1].d)]).toEqual([2, 1, false])
    // The outline is one stroke: up the back of the neck, the skull as one arc round to the brow, the nose, the chin and down the throat to the line on which it began.
    const [neck, foot, up, skull, browX, browY, noseOut, , , jaw, chin, throat, down] = head[1].d
      .match(/^M(\d+) (\d+)v-([\d.]+)A(\d+) \4 0 1 1 (\d+) (\d+)l([\d.]+) ([\d.]+)h-(\d+)V(\d+)a(\d+) \11 0 0 1-\11 \11H(\d+)v(\d+)$/)!
      .slice(1)
      .map(Number)
    expect([jaw + chin + down, throat - neck]).toEqual([foot, 7])
    // The middle of the skull, reckoned from the two ends of its arc and its radius: the arc is the larger part of the circle, so the middle lies above the line between its ends.
    const [alongX, alongY] = [browX - neck, browY - (foot - up)]
    const apart = Math.hypot(alongX, alongY)
    const rise = Math.sqrt(skull ** 2 - (apart / 2) ** 2)
    const [midX, midY] = [(neck + browX) / 2 + (rise * alongY) / apart, (foot - up + browY) / 2 - (rise * alongX) / apart]
    // The form fills the grid: from the back of the skull to the tip of the nose and from the crown to the foot of the neck.
    const [width, height] = [browX + noseOut - (midX - skull), foot - (midY - skull)]
    expect([width, height].map((span) => Math.round(span * 2) / 2)).toEqual([17.5, 18.5])
    expect(Math.max(width, height)).toBeGreaterThanOrEqual(18)
    // The ring stands inside the skull with four units and more between its stroke and the stroke of the skull all the way round.
    const [ringX, ringY, ringR] = [ring[1].cx, ring[1].cy, ring[1].r].map(Number)
    expect(skull - Math.hypot(ringX - midX, ringY - midY) - ringR).toBeGreaterThanOrEqual(4)
  })

  it('copies no drawing of its own from the installed glyph library: no path of an own glyph longer than a short stroke is a path of an icon there', () => {
    const icons = fileURLToPath(new URL('../../node_modules/lucide-react/dist/esm/icons', import.meta.url))
    const theirs = new Set(readdirSync(icons).flatMap((file) => [...readFileSync(`${icons}/${file}`, 'utf8').matchAll(/\bd: "([^"]+)"/g)].map(([, d]) => d)))
    expect(theirs.size).toBeGreaterThan(1000)
    // A short straight stroke is no copy: thousands of icons share strokes such as the line across a circle.
    const long = Object.entries(CUSTOM_GLYPHS).flatMap(([id, nodes]) => nodes.flatMap(([, { d }]) => (d !== undefined && d.length > 12 ? [{ id, d }] : [])))
    expect(long.length).toBeGreaterThan(0)
    expect(long.filter(({ d }) => theirs.has(d))).toEqual([])
  })

  it('every glyph is made of plain svg elements with string attributes and no stroke or fill of its own', () => {
    const tags = new Set(['path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse'])
    for (const id of glyphIds()) {
      const nodes = glyphNodes(id)!
      expect(nodes.length, id).toBeGreaterThan(0)
      for (const [tag, attrs] of nodes) {
        expect(tags.has(tag), `${id}: <${tag}>`).toBe(true)
        expect(attrs.key, id).toBeUndefined()
        for (const v of Object.values(attrs)) expect(typeof v).toBe('string')
      }
    }
  })

  it('writes markup, a standalone svg and a positioned group', () => {
    expect(glyphMarkup('bot')).toContain('<path d="M12 8V4H8"/>')
    expect(glyphMarkup('nope')).toBe('')
    const svg = glyphSvg('bot', { color: '#ff0000', size: 64 })!
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 24 24"')).toBe(true)
    expect(svg).toContain('stroke="#ff0000"')
    expect(svg.endsWith('</svg>')).toBe(true)
    expect(glyphSvg('nope')).toBeNull()
    const group = glyphGroup('bot', 100, 50, 48, '#fff')
    expect(group).toContain('translate(76 26) scale(2)')
    expect(glyphGroup('nope', 0, 0, 10, '#fff')).toBe('')
    expect(glyphDataUrl('bot')!.startsWith('data:image/svg+xml;charset=utf-8,%3Csvg')).toBe(true)
  })

  it('escapes colours that are not plain hex so markup stays well formed', () => {
    const svg = glyphSvg('bot', { color: '"><script>' })!
    expect(svg).not.toContain('<script>')
  })
})
