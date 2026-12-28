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

  it('draws a sign of its own for a new version of a service that goes out: a server of two units of one height under a wide arrow that points up', () => {
    expect(hasGlyph('custom:server-up')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:server-up']
    const [stem, head, server, middle] = nodes
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'rect', 'path'])
    expect([stem[1].d, head[1].d, middle[1].d]).toEqual(['M12 9V3', 'M7 8l5-5 5 5', 'M3 17h18'])
    // Each drawer sets one stroke for every sign: no element of this one says a stroke, a stroke width or a fill.
    expect(nodes.flatMap(([, attrs]) => Object.keys(attrs)).filter((key) => ['stroke', 'stroke-width', 'fill'].includes(key))).toEqual([])
    // The server fills the grid from side to side, 18 units wide, and the line across it parts it into two units of four.
    const [x, y, width, height] = [server[1].x, server[1].y, server[1].width, server[1].height].map(Number)
    const [lineX, lineY, across] = middle[1].d.match(/^M(\d+) (\d+)h(\d+)$/)!.slice(1).map(Number)
    expect([width, lineX, across]).toEqual([18, x, width])
    expect([lineY - y, y + height - lineY]).toEqual([4, 4])
    // The arrow stands over the middle of the server: its tip is the end of its stem, and four units of air are left under its foot.
    const [stemX, foot, tip] = stem[1].d.match(/^M(\d+) (\d+)V(\d+)$/)!.slice(1).map(Number)
    const [headX, headY, right, up] = head[1].d.match(/^M(\d+) (\d+)l(\d+)-(\d+) \3 \4$/)!.slice(1).map(Number)
    expect([headX + right, headY - up]).toEqual([stemX, tip])
    expect([stemX, y - foot]).toEqual([x + width / 2, 4])
    expect(y + height - tip).toBe(18)
  })

  it('draws a sign of its own for a package that bears its version: a box open at its upper right corner, and in that corner a tag with one pointed end', () => {
    expect(hasGlyph('custom:tagged-box')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:tagged-box']
    const [box, tag] = nodes
    expect(nodes.map(([name]) => name)).toEqual(['path', 'path'])
    expect([box[1].d, tag[1].d]).toEqual(['M9 7H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4', 'M13 7l4-4h4v8h-4Z'])
    // Each drawer sets one stroke for every sign: no element of this one says a stroke, a stroke width or a fill.
    expect(nodes.flatMap(([, attrs]) => Object.keys(attrs)).filter((key) => ['stroke', 'stroke-width', 'fill'].includes(key))).toEqual([])
    // The tag is closed and lies level: its point looks to the left, half way between its upper and its lower edge.
    const [pointX, pointY, slant, rise, long, tall] = tag[1].d.match(/^M(\d+) (\d+)l(\d+)-(\d+)h(\d+)v(\d+)h-\5Z$/)!.slice(1).map(Number)
    expect(rise).toBe(tall / 2)
    // The box is one stroke that stays open: it ends four units before the point of the tag and begins again four units under the tag.
    const [topEnd, top, left, corner, side, foot, up] = box[1].d.match(/^M(\d+) (\d+)H(\d+)a(\d+) \4 0 0 0-\4 \4v(\d+)a\4 \4 0 0 0 \4 \4h(\d+)a\4 \4 0 0 0 \4-\4v-(\d+)$/)!.slice(1).map(Number)
    const sideEnd = top + corner + side - up
    expect([pointX - topEnd, sideEnd - (pointY + rise)]).toEqual([4, 4])
    // The two fill the grid together, 18 units wide and 18 high.
    expect([pointX + slant + long - (left - corner), top + corner + side + corner - (pointY - rise)]).toEqual([18, 18])
    expect(foot).toBe(side)
  })

  it('draws a sign of its own for pages that go out to their readers: an open book of two like pages with its spine, and an arrow over it to the upper right', () => {
    expect(hasGlyph('custom:book-out')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:book-out']
    const [book, spine, stem, head] = nodes
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path', 'path'])
    expect(nodes.map(([, attrs]) => attrs.d)).toEqual(['M3 11c4 0 7 .5 9 2 2-1.5 5-2 9-2v8c-4 0-7 .5-9 2-2-1.5-5-2-9-2Z', 'M12 13v8', 'M13 7l5-5', 'M13.5 2H18v4.5'])
    // Each drawer sets one stroke for every sign: no element of this one says a stroke, a stroke width or a fill.
    expect(nodes.flatMap(([, attrs]) => Object.keys(attrs)).filter((key) => ['stroke', 'stroke-width', 'fill'].includes(key))).toEqual([])
    // The book is one closed outline: two pages of nine units each, which meet where the spine begins and eight units lower, where it ends.
    const [left, top, page, dip, wide, side] = book[1].d.match(/^M(\d+) (\d+)c4 0 7 \.5 (\d+) (\d+) 2-1\.5 5-2 (\d+)-\4v(\d+)c-4 0-7 \.5-\5 \4-2-1\.5-5-2-\3-\4Z$/)!.slice(1).map(Number)
    const [spineX, spineY, long] = spine[1].d.match(/^M(\d+) (\d+)v(\d+)$/)!.slice(1).map(Number)
    expect([page, wide]).toEqual([9, 9])
    expect([spineX, spineY, long]).toEqual([left + page, top + dip, side])
    // The arrow leaves to the upper right: as far to the right as up, its tip the corner of its head, with four units and more of air over the page.
    const [fromX, fromY, right, up] = stem[1].d.match(/^M(\d+) (\d+)l(\d+)-(\d+)$/)!.slice(1).map(Number)
    const [barb, headY, tip, down] = head[1].d.match(/^M([\d.]+) (\d+)H(\d+)v([\d.]+)$/)!.slice(1).map(Number)
    expect([fromX + right, fromY - up]).toEqual([tip, headY])
    expect([right, tip - barb]).toEqual([up, down])
    expect(top - (headY + down)).toBeGreaterThanOrEqual(4)
    // The form fills the grid: 18 units wide and 19 high.
    expect([page + wide, spineY + long - headY]).toEqual([18, 19])
  })

  it('draws a sign of its own for a change that somebody outside wrote: a frame, and to the left of it one dot at the height of its middle', () => {
    expect(hasGlyph('custom:outside-dot')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:outside-dot']
    const [dot, frame] = nodes
    expect(nodes.map(([tag]) => tag)).toEqual(['circle', 'rect'])
    expect([dot[1], frame[1]]).toEqual([{ cx: '3', cy: '12', r: '1.5' }, { x: '9', y: '5', width: '12', height: '14', rx: '2' }])
    // Each drawer sets one stroke for every sign: no element of this one says a stroke, a stroke width or a fill.
    expect(nodes.flatMap(([, attrs]) => Object.keys(attrs)).filter((key) => ['stroke', 'stroke-width', 'fill'].includes(key))).toEqual([])
    const [cx, cy, r] = [dot[1].cx, dot[1].cy, dot[1].r].map(Number)
    const [x, y, width, height] = [frame[1].x, frame[1].y, frame[1].width, frame[1].height].map(Number)
    // The dot stands outside the frame, four units and more from it, half way between its head and its foot.
    expect(x - (cx + r)).toBeGreaterThanOrEqual(4)
    expect(cy).toBe(y + height / 2)
    // The two fill the grid from side to side, and nothing stands in the frame.
    expect(x + width - (cx - r)).toBeGreaterThanOrEqual(18)
    expect(nodes).toHaveLength(2)
  })

  it('draws a sign of its own for the one door to the work: a post on a line of ground and one arm that rises from it over the way', () => {
    expect(hasGlyph('custom:entry-arm')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:entry-arm']
    const [post, arm, ground] = nodes
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path'])
    expect(nodes.map(([, attrs]) => attrs.d)).toEqual(['M3 21V11h5v10', 'M8 13l13-7', 'M2 21h20'])
    // Each drawer sets one stroke for every sign: no element of this one says a stroke, a stroke width or a fill.
    expect(nodes.flatMap(([, attrs]) => Object.keys(attrs)).filter((key) => ['stroke', 'stroke-width', 'fill'].includes(key))).toEqual([])
    // The post stands on the ground: both its sides end on that line.
    const [left, foot, top, wide, side] = post[1].d.match(/^M(\d+) (\d+)V(\d+)h(\d+)v(\d+)$/)!.slice(1).map(Number)
    const [groundX, groundY, along] = ground[1].d.match(/^M(\d+) (\d+)h(\d+)$/)!.slice(1).map(Number)
    expect([foot, top + side]).toEqual([groundY, groundY])
    // One arm: it begins on the right side of the post, near its head, and rises to the upper right, longer than it is high, to where the ground ends.
    const [fromX, fromY, right, up] = arm[1].d.match(/^M(\d+) (\d+)l(\d+)-(\d+)$/)!.slice(1).map(Number)
    expect(fromX).toBe(left + wide)
    expect([fromY > top, fromY < foot, right > up]).toEqual([true, true, true])
    expect(groundX + along - (fromX + right)).toBe(1)
    // The ground fills the grid, 20 units, and the way under the arm is eight units high where it is lowest.
    expect([along, groundY - fromY]).toEqual([20, 8])
  })

  it('draws a sign of its own for the proof that comes with a change: a sheet with a paper clip over its upper edge and one written line', () => {
    expect(hasGlyph('custom:clipped-sheet')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:clipped-sheet']
    const [sheet, clip, written] = nodes
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path'])
    expect(nodes.map(([, attrs]) => attrs.d)).toEqual(['M9 7H7a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-4', 'M9 13V5a2 2 0 0 1 4 0v6', 'M9 17h6'])
    // Each drawer sets one stroke for every sign: no element of this one says a stroke, a stroke width or a fill.
    expect(nodes.flatMap(([, attrs]) => Object.keys(attrs)).filter((key) => ['stroke', 'stroke-width', 'fill'].includes(key))).toEqual([])
    // The clip is one stroke of two legs, the left the longer, joined by half a circle over the edge of the sheet.
    const [clipX, longFoot, bend, radius, gap, shortLeg] = clip[1].d.match(/^M(\d+) (\d+)V(\d+)a(\d+) \4 0 0 1 (\d+) 0v(\d+)$/)!.slice(1).map(Number)
    expect(gap).toBe(2 * radius)
    expect(longFoot).toBeGreaterThan(bend + shortLeg)
    // The sheet's upper edge is open between the two legs: it begins at the one and ends at the other.
    const [openX, top, left, corner, side, foot, sideEnd] = sheet[1].d.match(/^M(\d+) (\d+)H(\d+)a(\d+) \4 0 0 0-\4 \4v(\d+)a\4 \4 0 0 0 \4 \4h(\d+)a\4 \4 0 0 0 \4-\4V(\d+)a\4 \4 0 0 0-\4-\4h-\d+$/)!.slice(1).map(Number)
    const [sheetX, sheetFoot] = [left - corner, top + corner + side + corner]
    expect([openX, sideEnd]).toEqual([clipX, top + corner])
    expect(bend).toBeLessThan(top)
    // Four units of air to the left of the clip, and four between its foot and the written line, which has four more to the foot of the sheet.
    const [lineX, lineY] = written[1].d.match(/^M(\d+) (\d+)h(\d+)$/)!.slice(1).map(Number)
    expect([clipX - sheetX, lineY - longFoot, sheetFoot - lineY, lineX]).toEqual([4, 4, 4, clipX])
    // From the head of the clip to the foot of the sheet the form fills the grid, 18 units; the sheet is 14 wide.
    expect([sheetFoot - (bend - radius), foot + 2 * corner]).toEqual([18, 14])
  })

  it('draws a sign of its own for work that is sent on by its risk: a way that parts into two arrows, with an exclamation mark over it before it parts', () => {
    expect(hasGlyph('custom:risk-fork')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:risk-fork']
    const [upper, lower, upperHead, lowerHead, bar, dot] = nodes
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path', 'path', 'path', 'path'])
    expect(nodes.map(([, attrs]) => attrs.d)).toEqual(['M3 14h4l5-5h9', 'M7 14l5 5h9', 'M18 6l3 3-3 3', 'M18 16l3 3-3 3', 'M5 3v3', 'M5 10h.01'])
    // Each drawer sets one stroke for every sign: no element of this one says a stroke, a stroke width or a fill.
    expect(nodes.flatMap(([, attrs]) => Object.keys(attrs)).filter((key) => ['stroke', 'stroke-width', 'fill'].includes(key))).toEqual([])
    // One way, and two that leave it at one point: the one as far up as the other goes down, both as long.
    const [fromX, way, before, right, up, on] = upper[1].d.match(/^M(\d+) (\d+)h(\d+)l(\d+)-(\d+)h(\d+)$/)!.slice(1).map(Number)
    expect(lower[1].d).toBe(`M${fromX + before} ${way}l${right} ${up}h${on}`)
    // Each ends in the tip of its arrow head, and four units of air and more are left between the two heads.
    const heads = [upperHead, lowerHead].map(([, attrs]) => attrs.d.match(/^M(\d+) (\d+)l(\d+) (\d+)-\3 \4$/)!.slice(1).map(Number))
    const end = fromX + before + right + on
    expect(heads.map(([x, y, along, down]) => [x + along, y + down])).toEqual([[end, way - up], [end, way + up]])
    expect(heads[1][1] - (heads[0][1] + 2 * heads[0][3])).toBeGreaterThanOrEqual(4)
    // The mark stands over the one way, between its beginning and the point where it parts: a bar, four units under it a dot, and four more to the way.
    const [barX, barY, long] = bar[1].d.match(/^M(\d+) (\d+)v(\d+)$/)!.slice(1).map(Number)
    const [dotX, dotY] = dot[1].d.match(/^M(\d+) (\d+)h\.01$/)!.slice(1).map(Number)
    expect([barX, dotY - (barY + long), way - dotY]).toEqual([dotX, 4, 4])
    expect([barX > fromX, barX < fromX + before]).toEqual([true, true])
    // The form fills the grid: 18 units wide and 19 high.
    expect([end - fromX, heads[1][1] + 2 * heads[1][3] - barY]).toEqual([18, 19])
  })

  it('draws a sign of its own for a task that stops to ask: the two bars of a pause, and a question mark beside them', () => {
    expect(hasGlyph('custom:pause-ask')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:pause-ask']
    const [first, second, hook, dot] = nodes
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path', 'path'])
    // Each drawer sets one stroke for every sign: no element of this one says a stroke, a stroke width or a fill.
    expect(nodes.flatMap(([, attrs]) => Object.keys(attrs)).filter((key) => ['stroke', 'stroke-width', 'fill'].includes(key))).toEqual([])
    // Two upright bars, alike but for their place, with six units between them.
    const bars = [first, second].map(([, attrs]) => attrs.d.match(/^M(\d+) (\d+)v(\d+)$/)!.slice(1).map(Number))
    expect([bars[1][0] - bars[0][0], bars[1][1] - bars[0][1], bars[1][2] - bars[0][2]]).toEqual([6, 0, 0])
    // The question mark begins five units east of them; its hook ends over its dot, between the top and the foot of the bars.
    const [left, top, east, down, back, on] = hook[1].d.match(/^M([\d.]+) ([\d.]+)a3\.5 3\.5 0 1 1 ([\d.]+) ([\d.]+)c-1\.4\.8-([\d.]+) 1\.6-\5 ([\d.]+)$/)!.slice(1).map(Number)
    const [dotX, dotY] = dot[1].d.match(/^M(\d+) (\d+)h\.01$/)!.slice(1).map(Number)
    expect([left - bars[1][0], left + east - back]).toEqual([5, dotX])
    expect(dotY - (top + down + on)).toBeGreaterThanOrEqual(4)
    expect([dotY > bars[0][1], dotY < bars[0][1] + bars[0][2]]).toEqual([true, true])
  })

  /** The straight strokes of a path that is written with M, H, V, h and v alone: each as [from x, from y, to x, to y]. */
  const straightStrokes = (d: string): number[][] => {
    const strokes: number[][] = []
    let [x, y] = [0, 0]
    for (const [, step, numbers] of d.matchAll(/([MHVhv])([-\d. ]+)/g)) {
      const from = [x, y]
      const [a, b] = numbers.trim().split(' ').map(Number)
      if (step === 'M') [x, y] = [a, b]
      else if (step === 'H') x = a
      else if (step === 'V') y = a
      else if (step === 'h') x += a
      else y += a
      if (step !== 'M') strokes.push([...from, x, y])
    }
    return strokes
  }

  it('draws a sign of its own for a network of your own inside the cloud: one wide closed cloud and one small room in it', () => {
    expect(hasGlyph('custom:room-in-cloud')).toBe(true)
    const [cloud, room] = CUSTOM_GLYPHS['custom:room-in-cloud']
    expect(CUSTOM_GLYPHS['custom:room-in-cloud'].map(([tag]) => tag)).toEqual(['path', 'rect'])
    // One outline of three round parts that closes along a flat foot.
    expect([cloud[1].d.match(/a/gi)?.length, cloud[1].d.endsWith('19.5Z')]).toEqual([3, true])
    expect(room[1]).toEqual({ x: '9', y: '10.5', width: '6', height: '5', rx: '1' })
    // The room stands midway across the grid, four units above the foot of the cloud.
    expect([Number(room[1].x) + Number(room[1].width) / 2, 19.5 - Number(room[1].y) - Number(room[1].height)]).toEqual([12, 4])
  })

  it('draws a sign of its own for who may do what: the head and shoulders of a person, and beside them one key that stands upright with two teeth to the right', () => {
    expect(hasGlyph('custom:person-key')).toBe(true)
    const [head, shoulders, key] = CUSTOM_GLYPHS['custom:person-key']
    expect(CUSTOM_GLYPHS['custom:person-key'].map(([tag]) => tag)).toEqual(['circle', 'path', 'path'])
    expect([head[1].cx, head[1].cy, head[1].r]).toEqual(['7', '6.5', '3.5'])
    // The shoulders stay open at the foot, on the line on which the key stands.
    expect([shoulders[1].d.startsWith('M2 21v'), shoulders[1].d.endsWith('V21'), /z/i.test(shoulders[1].d)]).toEqual([true, true, false])
    // The key: a ring, a shaft down from it to that line, a tooth at its foot and one five units above it, five units clear of the shoulders.
    expect(key[1].d).toBe('M18 11a3 3 0 1 1 .01 0V21h3.5M18 16h3.5')
  })

  it('draws a sign of its own for the way out: an upright wall with a gap in its middle and one arrow that goes out through the gap to the right', () => {
    expect(hasGlyph('custom:way-out')).toBe(true)
    const [wall, arrow] = CUSTOM_GLYPHS['custom:way-out']
    expect(CUSTOM_GLYPHS['custom:way-out'].map(([tag]) => tag)).toEqual(['path', 'path'])
    const [above, below] = straightStrokes(wall[1].d)
    const [shaft] = straightStrokes(arrow[1].d)
    expect([above, below, shaft]).toEqual([[11, 3, 11, 8], [11, 16, 11, 21], [2, 12, 21, 12]])
    // The arrow runs through the middle of the gap, four units from either part of the wall, and its head stands at its right end.
    expect([shaft[1] - above[3], below[1] - shaft[1]]).toEqual([4, 4])
    expect(arrow[1].d.endsWith('M17 8l4 4-4 4')).toBe(true)
  })

  it('draws a sign of its own for a service that moves and works on data: a hall with a roof of three saw teeth and one level line in it', () => {
    expect(hasGlyph('custom:saw-roof')).toBe(true)
    const [hall, belt] = CUSTOM_GLYPHS['custom:saw-roof']
    expect(CUSTOM_GLYPHS['custom:saw-roof'].map(([tag]) => tag)).toEqual(['path', 'path'])
    expect([hall[1].d, belt[1].d]).toEqual(['M3 21V10l6-5v5l6-5v5l6-5v16Z', 'M7 16h10'])
    // Three teeth of one size, each six units wide and five high, over a hall of eighteen units.
    expect(hall[1].d.match(/l6-5/g)?.length).toBe(3)
    // The line stands midway, four units clear of both walls and five above the foot.
    expect(straightStrokes(belt[1].d)).toEqual([[7, 16, 17, 16]])
  })

  it('draws a sign of its own for the rules that hold for everything: a low roof on two pillars that stand on one line of ground', () => {
    expect(hasGlyph('custom:pillared-house')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:pillared-house']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path'])
    const [roof, pillars, ground] = nodes
    expect(roof[1].d).toBe('M2 8l10-6 10 6Z')
    // Each pillar runs from the foot of the roof to the ground, both as far from the middle.
    const [left, right] = straightStrokes(pillars[1].d)
    const [floor] = straightStrokes(ground[1].d)
    expect([left, right, floor]).toEqual([[7, 8, 7, 21], [17, 8, 17, 21], [3, 21, 21, 21]])
  })

  it('draws a sign of its own for code that passed: a tick between two angle brackets', () => {
    expect(hasGlyph('custom:code-tick')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:code-tick']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path'])
    // The brackets are one another's mirror about the middle of the grid, and the tick stands clear of both.
    expect(nodes.map(([, attrs]) => attrs.d)).toEqual(['M6 6l-5 6 5 6', 'M8.5 12l2.5 3 4.5-6', 'M18 6l5 6-5 6'])
  })

  it('draws a sign of its own for a change that is shown running: a square screen with a play mark in it', () => {
    expect(hasGlyph('custom:screen-run')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:screen-run']
    expect(nodes.map(([tag]) => tag)).toEqual(['rect', 'path'])
    const [screen, mark] = nodes
    expect(screen[1]).toEqual({ x: '3', y: '3', width: '18', height: '18' })
    // The mark is closed and points to the right, half way down the screen.
    expect(mark[1].d).toBe('M9 8v8l7-4Z')
  })

  it('draws a sign of its own for work that is held to a written measure: a level ruler with three marks on its upper edge', () => {
    expect(hasGlyph('custom:level-ruler')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:level-ruler']
    expect(nodes.map(([tag]) => tag)).toEqual(['rect', 'path'])
    const [ruler, marks] = nodes
    expect(ruler[1]).toEqual({ x: '1', y: '7', width: '22', height: '10' })
    // Each mark hangs from the upper edge; the middle one is longer and stands in the middle.
    expect(straightStrokes(marks[1].d)).toEqual([[6.5, 7, 6.5, 11], [12, 7, 12, 12], [17.5, 7, 17.5, 11]])
  })

  it('draws a sign of its own for a scan for weak places: a closed shield and one level line across it that runs out at both sides', () => {
    expect(hasGlyph('custom:shield-scan')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:shield-scan']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path'])
    const [shield, line] = nodes
    expect(shield[1].d).toBe('M5 5l7-3 7 3v7c0 5-3 8-7 10-4-2-7-5-7-10Z')
    // The line runs from side to side of the grid, four units past the shield at either end.
    expect(straightStrokes(line[1].d)).toEqual([[1, 11, 23, 11]])
  })

  it('draws a sign of its own for cases that are marked: a tick and a cross side by side', () => {
    expect(hasGlyph('custom:right-wrong')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:right-wrong']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path'])
    // Four units of air stand between the two.
    expect(nodes.map(([, attrs]) => attrs.d)).toEqual(['M1 13l4 4L11 7', 'M15 8l8 8M23 8l-8 8'])
  })

  it('draws a sign of its own for a part that still fits: a piece with one tongue that goes into the open side of a larger piece', () => {
    expect(hasGlyph('custom:plug-in-socket')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:plug-in-socket']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path'])
    const [piece, socket] = nodes
    // The piece is closed and the socket is open at its left, both of one height.
    expect([piece[1].d, socket[1].d]).toEqual(['M1 5h6v4h8v6H7v4H1Z', 'M11 5h12v14H11'])
  })

  it('draws a sign of its own for how much a system carries: two upright weights on one level bar', () => {
    expect(hasGlyph('custom:dumbbell')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:dumbbell']
    expect(nodes.map(([tag]) => tag)).toEqual(['rect', 'path', 'rect'])
    const [left, bar, right] = nodes
    expect([left[1], right[1]]).toEqual(['3', '17'].map((x) => ({ x, y: '6', width: '4', height: '12' })))
    // The bar joins the inner edges of the two half way up.
    expect(straightStrokes(bar[1].d)).toEqual([[7, 12, 17, 12]])
  })

  it('draws a sign of its own for a release that is watched: field glasses with two round lenses and one bridge', () => {
    expect(hasGlyph('custom:field-glasses')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:field-glasses']
    expect(nodes.map(([tag]) => tag)).toEqual(['circle', 'circle', 'path'])
    const [left, right, barrels] = nodes
    // The two lenses are of one size on one level, as far from the middle.
    expect([left[1], right[1]]).toEqual(['6', '18'].map((cx) => ({ cx, cy: '16', r: '4' })))
    expect(barrels[1].d).toBe('M2.5 14L5 5h4v7h6V5h4l2.5 9')
  })

  it('draws a sign of its own for a close look at what went wrong: a magnifying glass with an exclamation mark in it', () => {
    expect(hasGlyph('custom:lens-alert')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:lens-alert']
    expect(nodes.map(([tag]) => tag)).toEqual(['circle', 'path', 'path'])
    const [lens, handle, mark] = nodes
    expect([lens[1], handle[1].d]).toEqual([{ cx: '11', cy: '11', r: '8' }, 'M17 17l5 5'])
    // The mark stands in the middle of the lens, a bar over a dot.
    expect(mark[1].d).toBe('M11 7v4M11 14.5h.01')
  })

  it('draws a sign of its own for a case that is added: a card with a plus on it and the edge of one more behind it', () => {
    expect(hasGlyph('custom:card-plus')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:card-plus']
    expect(nodes.map(([tag]) => tag)).toEqual(['rect', 'path', 'path'])
    const [card, behind, plus] = nodes
    expect([card[1], behind[1].d]).toEqual([{ x: '3', y: '9', width: '12', height: '12' }, 'M9 3h12v12'])
    // The plus stands in the middle of the front card.
    expect(straightStrokes(plus[1].d)).toEqual([[9, 12, 9, 18], [6, 15, 12, 15]])
  })

  it('draws a sign of its own for a note that is left for the next run: a square note with a turned corner and one written line', () => {
    expect(hasGlyph('custom:left-note')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:left-note']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path'])
    const [note, corner, line] = nodes
    // The corner that is turned up closes the square where the outline of the note cuts it off.
    expect([note[1].d, corner[1].d]).toEqual(['M14 21H3V3h18v11Z', 'M14 21v-7h7'])
    expect(straightStrokes(line[1].d)).toEqual([[7.5, 8, 16.5, 8]])
  })

  it('draws a sign of its own for a goal that was reached: a peak with a pennant on its top', () => {
    expect(hasGlyph('custom:peak-flag')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:peak-flag']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path'])
    const [peak, pennant] = nodes
    // The pole stands on the tip of the peak.
    expect([peak[1].d, pennant[1].d]).toEqual(['M2 21L12 10l10 11Z', 'M12 10V2l6 2.5L12 7'])
  })

  it('draws a sign of its own for a rule that is checked again and again: a tick between two arrows that run round it', () => {
    expect(hasGlyph('custom:tick-loop')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:tick-loop']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path'])
    const [tick, over, under] = nodes
    expect(tick[1].d).toBe('M8 12l3 3 5-6')
    // The one arrow is the other turned half round about the middle of the grid.
    expect([over[1].d, under[1].d]).toEqual(['M3 11V5h17M17 2l3 3-3 3', 'M21 13v6H4M7 16l-3 3 3 3'])
  })

  it('draws a sign of its own for what is kept for years: a safe on two short feet with one round dial in its door', () => {
    expect(hasGlyph('custom:safe')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:safe']
    expect(nodes.map(([tag]) => tag)).toEqual(['rect', 'circle', 'path'])
    const [door, dial, feet] = nodes
    // The dial stands in the middle of the door.
    expect([door[1], dial[1]]).toEqual([{ x: '3', y: '3', width: '18', height: '14' }, { cx: '12', cy: '10', r: '3' }])
    expect(straightStrokes(feet[1].d)).toEqual([[7, 17, 7, 21], [17, 17, 17, 21]])
  })

  it('draws a sign of its own for what is set out on a plan first: the walls of a house from above, with open doorways', () => {
    expect(hasGlyph('custom:floor-plan')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:floor-plan']
    expect(nodes.map(([tag]) => tag)).toEqual(['rect', 'path'])
    const [house, walls] = nodes
    expect(house[1]).toEqual({ x: '2', y: '4', width: '20', height: '16' })
    // Each wall starts at a side of the house or at another wall, and leaves a doorway open.
    expect(straightStrokes(walls[1].d)).toEqual([[10, 4, 10, 11], [10, 16, 10, 20], [10, 11, 2, 11], [15, 11, 22, 11]])
  })

  it('draws a sign of its own for a feature that is raised or lowered: a flag on a pole, its free side cut to two points', () => {
    expect(hasGlyph('custom:swallowtail-flag')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:swallowtail-flag']
    expect(nodes.map(([tag]) => tag)).toEqual(['path'])
    // The pole runs from the ground to the top, and the notch lies half way down the free side.
    expect(nodes[0][1].d).toBe('M6 22V3h14l-4 5 4 5H6')
  })

  it('draws a sign of its own for a table whose shape changes: two columns under a head row, and an arrow that leads away from its side', () => {
    expect(hasGlyph('custom:column-move')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:column-move']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path'])
    const [table, arrow] = nodes
    expect([table[1].d, arrow[1].d]).toEqual(['M1 3h12v18H1ZM1 9h12M7 9v12', 'M17 14h6M20 11l3 3-3 3'])
  })

  it('draws a sign of its own for a description that a computer reads: two written lines between curly brackets', () => {
    expect(hasGlyph('custom:brace-lines')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:brace-lines']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path'])
    const [brackets, lines] = nodes
    // The brackets are one another's mirror about the middle of the grid, and the lines stand clear of both.
    expect(brackets[1].d).toBe('M8 3H5v7l-3 2 3 2v7h3M16 3h3v7l3 2-3 2v7h-3')
    expect(straightStrokes(lines[1].d)).toEqual([[9, 8.5, 15, 8.5], [9, 15.5, 15, 15.5]])
  })

  it('draws a sign of its own for a system that is tried on real screens: a wide screen with a tick on it and a phone before its corner', () => {
    expect(hasGlyph('custom:screens-tick')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:screens-tick']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'rect'])
    const [wide, tick, phone] = nodes
    // The outline of the wide screen is open where the phone stands before it.
    expect([wide[1].d, tick[1].d]).toEqual(['M12 17H1V3h20v4', 'M5 10l3 3 5-6'])
    expect(phone[1]).toEqual({ x: '16', y: '11', width: '7', height: '11' })
  })

  it('draws a sign of its own for files that are kept whole: a cabinet of two drawers, each with its handle', () => {
    expect(hasGlyph('custom:file-drawers')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:file-drawers']
    expect(nodes.map(([tag]) => tag)).toEqual(['rect', 'path'])
    // One line parts the drawers half way down, and each handle lies in the middle of its drawer.
    expect(nodes[0][1]).toEqual({ x: '3', y: '2', width: '18', height: '20' })
    expect(straightStrokes(nodes[1][1].d)).toEqual([[3, 12, 21, 12], [10, 7, 14, 7], [10, 17, 14, 17]])
  })

  it('draws a sign of its own for what is kept close and given at once: a box with a bolt in it', () => {
    expect(hasGlyph('custom:bolt-box')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:bolt-box']
    expect(nodes.map(([tag]) => tag)).toEqual(['rect', 'path'])
    expect(nodes[0][1]).toEqual({ x: '3', y: '3', width: '18', height: '18' })
    expect(nodes[1][1].d).toBe('M13 6.5l-4 6h6l-4 5')
  })

  it('draws a sign of its own for records of unlike shape: three sheets that hang from one height, each of a length of its own', () => {
    expect(hasGlyph('custom:loose-sheets')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:loose-sheets']
    expect(nodes.map(([tag]) => tag)).toEqual(['rect', 'rect', 'rect'])
    const sheets = nodes.map(([, attrs]) => attrs)
    expect([new Set(sheets.map((sheet) => sheet.y)).size, new Set(sheets.map((sheet) => sheet.width)).size, new Set(sheets.map((sheet) => sheet.height)).size]).toEqual([1, 1, 3])
  })

  it('draws a sign of its own for the entry that is found among many: a lens over one of three dots', () => {
    expect(hasGlyph('custom:dot-lens')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:dot-lens']
    expect(nodes.map(([tag]) => tag)).toEqual(['circle', 'path', 'path'])
    const [lens, , dots] = nodes
    expect(lens[1]).toEqual({ cx: '13', cy: '10', r: '7' })
    // The first dot lies in the middle of the lens, the two others outside it.
    expect([...String(dots[1].d).matchAll(/M(\d+) (\d+)a1 1/g)].map((dot) => Math.hypot(Number(dot[1]) + 1 - 13, Number(dot[2]) - 10) < 7)).toEqual([true, false, false])
  })

  it('draws a sign of its own for totals over many rows: a sum sign beside two columns that rise', () => {
    expect(hasGlyph('custom:sum-columns')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:sum-columns']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path'])
    const [sum, columns] = nodes
    expect(sum[1].d).toBe('M11 4H3l5 8-5 8h8')
    // Both columns stand on the foot of the sum sign, and the second is the taller.
    expect(straightStrokes(columns[1].d)).toEqual([[16, 20, 16, 11], [21, 20, 21, 4]])
  })

  it('draws a sign of its own for data that is carried from one system to another: a wide pipe with two bends', () => {
    expect(hasGlyph('custom:bent-pipe')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:bent-pipe']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path'])
    // The two walls of the pipe are as far from one another at its end as at its start.
    expect(nodes.map(([, attrs]) => attrs.d)).toEqual(['M2 4h12v11h8', 'M2 10h6v11h14'])
  })

  it('draws a sign of its own for a copy that is brought back: an arrow that runs back round a box', () => {
    expect(hasGlyph('custom:box-return')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:box-return']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'rect'])
    const [arrow, box] = nodes
    expect(arrow[1].d).toBe('M2 3v6h6M2.5 9.5A10 10 0 1 1 2.5 15')
    // The box lies in the middle of the grid, clear of the arrow.
    expect(box[1]).toEqual({ x: '8', y: '9', width: '8', height: '6' })
  })

  it('draws a sign of its own for files on a disk that a program attaches: a folder that stands on a flat drive', () => {
    expect(hasGlyph('custom:folder-drive')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:folder-drive']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'rect'])
    const [folder, drive] = nodes
    expect(folder[1].d).toBe('M2 14V3h7l2 3h11v8Z')
    // The drive is as wide as the folder and stands clear under it.
    expect(drive[1]).toEqual({ x: '2', y: '18', width: '20', height: '4' })
  })

  it('draws a sign of its own for the place where code runs: a house with a play mark in it', () => {
    expect(hasGlyph('custom:house-play')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:house-play']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path'])
    expect(nodes.map(([, attrs]) => attrs.d)).toEqual(['M3 21V10l9-8 9 8v11Z', 'M9.5 11v7l6-3.5Z'])
  })

  it('draws a sign of its own for code that runs shut in: a jar that stands over a prompt', () => {
    expect(hasGlyph('custom:jar-prompt')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:jar-prompt']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path'])
    const [jar, ground, prompt] = nodes
    expect([jar[1].d, prompt[1].d]).toEqual(['M4 18V10a8 8 0 0 1 16 0v8', 'M10 9l4 3.5-4 3.5'])
    // The ground is wider than the jar on both sides.
    expect(straightStrokes(ground[1].d)).toEqual([[2, 21, 22, 21]])
  })

  it('draws a sign of its own for work that begins at its hour: a clock with three steps beside it', () => {
    expect(hasGlyph('custom:clock-steps')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:clock-steps']
    expect(nodes.map(([tag]) => tag)).toEqual(['circle', 'path', 'path'])
    const [clock, hands, steps] = nodes
    expect(clock[1]).toEqual({ cx: '8', cy: '12', r: '6.5' })
    expect(hands[1].d).toBe('M8 8.5V12l2.5 2')
    expect(straightStrokes(steps[1].d)).toEqual([[18, 5, 22, 5], [18, 12, 22, 12], [18, 19, 22, 19]])
  })

  it('draws a sign of its own for a picture that is made anew in other sizes: a picture before the corner of a second one', () => {
    expect(hasGlyph('custom:picture-sizes')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:picture-sizes']
    expect(nodes.map(([tag]) => tag)).toEqual(['rect', 'path', 'path'])
    const [front, hills, behind] = nodes
    expect(front[1]).toEqual({ x: '2', y: '2', width: '14', height: '14' })
    expect([hills[1].d, behind[1].d]).toEqual(['M2 13l4.5-5 4 4 2-2 3.5 3.5', 'M20 13v9H10'])
  })

  it('draws a sign of its own for graphics chips: a card with its fan and three pins', () => {
    expect(hasGlyph('custom:fan-card')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:fan-card']
    expect(nodes.map(([tag]) => tag)).toEqual(['rect', 'circle', 'path'])
    const [card, fan, pins] = nodes
    expect(card[1]).toEqual({ x: '2', y: '5', width: '20', height: '13' })
    // The fan turns in the middle of the card, and the pins hang from its lower edge.
    expect(fan[1]).toEqual({ cx: '12', cy: '11.5', r: '3.5' })
    expect(straightStrokes(pins[1].d)).toEqual([[6, 18, 6, 22], [12, 18, 12, 22], [18, 18, 18, 22]])
  })

  it('draws a sign of its own for a model that makes an answer: a spark with a small plus beside it', () => {
    expect(hasGlyph('custom:plus-spark')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:plus-spark']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path'])
    const [spark, plus] = nodes
    expect(spark[1].d).toBe('M10 3c1 7.5 2.5 9 10 10-7.5 1-9 2.5-10 10-1-7.5-2.5-9-10-10 7.5-1 9-2.5 10-10Z')
    expect(straightStrokes(plus[1].d)).toEqual([[20, 1, 20, 7], [17, 4, 23, 4]])
  })

  it('draws a sign of its own for one address in front of many: a gate that one line enters and three leave', () => {
    expect(hasGlyph('custom:one-to-three')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:one-to-three']
    expect(nodes.map(([tag]) => tag)).toEqual(['rect', 'path', 'path'])
    const [gate, enters, leave] = nodes
    expect(gate[1]).toEqual({ x: '8', y: '2', width: '5', height: '20' })
    expect(straightStrokes(enters[1].d)).toEqual([[2, 12, 8, 12]])
    expect(straightStrokes(leave[1].d)).toEqual([[13, 5, 22, 5], [13, 12, 22, 12], [13, 19, 22, 19]])
  })

  it('draws a sign of its own for what is kept from one session to the next: a notebook with a ribbon in it', () => {
    expect(hasGlyph('custom:ribbon-book')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:ribbon-book']
    expect(nodes.map(([tag]) => tag)).toEqual(['rect', 'path', 'path'])
    const [book, back, ribbon] = nodes
    expect(book[1]).toEqual({ x: '4', y: '2', width: '17', height: '20' })
    expect(straightStrokes(back[1].d)).toEqual([[8, 2, 8, 22]])
    expect(ribbon[1].d).toBe('M13 2v10l2.5-2.5 2.5 2.5V2')
  })

  it('draws a sign of its own for work that was judged: an A with a plus', () => {
    expect(hasGlyph('custom:grade-plus')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:grade-plus']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path'])
    const [letter, plus] = nodes
    expect(letter[1].d).toBe('M2 21L8.5 4 15 21M4.5 15h8')
    expect(straightStrokes(plus[1].d)).toEqual([[19, 3, 19, 10], [15.5, 6.5, 22.5, 6.5]])
  })

  it('draws a sign of its own for a search of the whole web: a globe that is the glass of a lens', () => {
    expect(hasGlyph('custom:globe-lens')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:globe-lens']
    expect(nodes.map(([tag]) => tag)).toEqual(['circle', 'path', 'path'])
    const [glass, lines, handle] = nodes
    expect(glass[1]).toEqual({ cx: '10', cy: '10', r: '8' })
    expect(lines[1].d).toBe('M2 10h16M10 2c3.5 5 3.5 11 0 16-3.5-5-3.5-11 0-16')
    expect(handle[1].d).toBe('M16 16l6 6')
  })

  it('draws a sign of its own for work that waits its turn: a letter with two more in line behind it', () => {
    expect(hasGlyph('custom:letter-line')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:letter-line']
    expect(nodes.map(([tag]) => tag)).toEqual(['rect', 'path', 'path'])
    const [letter, flap, behind] = nodes
    expect(letter[1]).toEqual({ x: '2', y: '9', width: '13', height: '11' })
    expect(flap[1].d).toBe('M2 9l6.5 6L15 9')
    // Each letter behind is taller than the one before it, and all stand on one line.
    expect(straightStrokes(behind[1].d)).toEqual([[18.5, 7, 18.5, 20], [22, 5, 22, 20]])
  })

  it('draws a sign of its own for the way in for requests: a doorway with an arrow into it', () => {
    expect(hasGlyph('custom:door-in')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:door-in']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path'])
    const [door, shaft, head] = nodes
    expect(door[1].d).toBe('M3 21V3h18v18')
    expect(head[1].d).toBe('M7.5 13.5L12 9l4.5 4.5')
    expect(straightStrokes(shaft[1].d)).toEqual([[12, 22, 12, 9]])
  })

  it('draws a sign of its own for a name on the web: a globe that wears a name tag', () => {
    expect(hasGlyph('custom:name-globe')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:name-globe']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path'])
    const [globe, lines, tag] = nodes
    expect(globe[1].d).toBe('M17.5 9A7.5 7.5 0 1 0 10 16.5')
    expect(lines[1].d).toBe('M2.5 9h15M10 1.5c-3 5-3 10 0 15')
    expect(tag[1].d).toBe('M12 14h7l3 4-3 4h-7Z')
  })

  it('draws a sign of its own for a closed network: a castle wall with one door in it', () => {
    expect(hasGlyph('custom:castle-wall')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:castle-wall']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path'])
    const [wall, door] = nodes
    expect(wall[1].d).toBe('M2 21V4h5v4h3V4h4v4h3V4h5v17Z')
    expect(door[1].d).toBe('M9 21v-5a3 3 0 0 1 6 0v5')
  })

  it('draws a sign of its own for a value that is never shown: a field with three dots in it', () => {
    expect(hasGlyph('custom:hidden-letters')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:hidden-letters']
    expect(nodes.map(([tag]) => tag)).toEqual(['rect', 'path'])
    const [field, dots] = nodes
    expect(field[1]).toEqual({ x: '1', y: '5', width: '22', height: '14' })
    expect(dots[1].d).toBe('M5.5 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0M11 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0M16.5 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0')
    expect(dots[1].d.match(/M/g)).toHaveLength(3)
  })

  it('draws a sign of its own for a rule that a machine weighs: a scale with two pans', () => {
    expect(hasGlyph('custom:plain-scale')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:plain-scale']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path'])
    const [post, beam, pans] = nodes
    expect(post[1].d).toBe('M12 3v18M7 21h10')
    expect(pans[1].d).toBe('M1.5 13a3 3 0 0 0 5.5 0L4.2 6ZM17 13a3 3 0 0 0 5.5 0L19.8 6Z')
    expect(straightStrokes(beam[1].d)).toEqual([[4, 6, 20, 6]])
  })

  it('draws a sign of its own for a weak spot that is found: a shield with a crack in it', () => {
    expect(hasGlyph('custom:cracked-shield')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:cracked-shield']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path'])
    const [shield, crack] = nodes
    expect(shield[1].d).toBe('M12 2l8.5 3v6c0 5.5-3.5 9-8.5 11-5-2-8.5-5.5-8.5-11V5Z')
    expect(crack[1].d).toBe('M12 2l-2.5 7 5 2.5L12 17')
  })

  it('draws a sign of its own for an origin that is proven: a rosette with a tick in it', () => {
    expect(hasGlyph('custom:rosette-tick')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:rosette-tick']
    expect(nodes.map(([tag]) => tag)).toEqual(['circle', 'path', 'path'])
    const [rosette, ribbons, tick] = nodes
    expect(rosette[1]).toEqual({ cx: '12', cy: '9', r: '7' })
    expect(ribbons[1].d).toBe('M8 15l-1.5 7.5L12 20l5.5 2.5L16 15')
    expect(tick[1].d).toBe('M9 9l2.2 2.2L15 7.5')
  })

  it('draws a sign of its own for a key that is never handed out: a key in a box', () => {
    expect(hasGlyph('custom:key-box')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:key-box']
    expect(nodes.map(([tag]) => tag)).toEqual(['rect', 'circle', 'path'])
    const [box, bow, bit] = nodes
    expect(box[1]).toEqual({ x: '2', y: '2', width: '20', height: '20' })
    expect(bow[1]).toEqual({ cx: '8.5', cy: '12', r: '3' })
    expect(bit[1].d).toBe('M11.5 12H18v3.5')
  })

  it('draws a sign of its own for a record that stands as proof: a sheet with a seal on it', () => {
    expect(hasGlyph('custom:seal-sheet')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:seal-sheet']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path'])
    const [sheet, lines, seal] = nodes
    expect(sheet[1].d).toBe('M19 8V2H4v19h6')
    expect(seal[1].d).toBe('M16.5 11a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7M14.5 17.5V23l2-1.5 2 1.5v-5.5')
    expect(straightStrokes(lines[1].d)).toEqual([[8, 7, 15, 7], [8, 12, 11, 12]])
  })

  it('draws a sign of its own for private words that are not read: a sheet with one line blacked out', () => {
    expect(hasGlyph('custom:black-line')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:black-line']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path'])
    const [sheet, lines, bar] = nodes
    expect(sheet[1].d).toBe('M4 2h16v20H4Z')
    expect(lines[1].d).toBe('M8 6.5h8M8 17.5h5')
    // Three strokes so near each other that they are one black bar.
    expect(straightStrokes(bar[1].d)).toEqual([[7.5, 10.8, 16.5, 10.8], [7.5, 12, 16.5, 12], [7.5, 13.2, 16.5, 13.2]])
  })

  it('draws a sign of its own for one who came in without leave: a mask with two eyes', () => {
    expect(hasGlyph('custom:eye-mask')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:eye-mask']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'circle', 'circle'])
    const [mask, left, right] = nodes
    expect(left[1]).toEqual({ cx: '7', cy: '11.5', r: '1.2' })
    expect(right[1]).toEqual({ cx: '17', cy: '11.5', r: '1.2' })
    expect(mask[1].d).toBe('M1 7c4-1.5 7-.5 11 1 4-1.5 7-2.5 11-1 0 7-2 11-6 11-2.5 0-3.5-3-5-3s-2.5 3-5 3c-4 0-6-4-6-11Z')
    expect([left[1].cy, right[1].cy]).toEqual(['11.5', '11.5'])
  })

  it('draws a sign of its own for a running system that is watched: a screen with a pulse on it', () => {
    expect(hasGlyph('custom:pulse-screen')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:pulse-screen']
    expect(nodes.map(([tag]) => tag)).toEqual(['rect', 'path', 'path'])
    const [screen, pulse, foot] = nodes
    expect(screen[1]).toEqual({ x: '2', y: '3', width: '20', height: '14' })
    expect(pulse[1].d).toBe('M5 10h3l2.5-4 3 8 2-4H19')
    expect(straightStrokes(foot[1].d)).toEqual([[8, 21.5, 16, 21.5]])
  })

  it('draws a sign of its own for what was spent: a bill with a torn edge', () => {
    expect(hasGlyph('custom:torn-bill')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:torn-bill']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path'])
    const [bill, lines] = nodes
    expect(bill[1].d).toBe('M4 2h16v20l-4-3-4 3-4-3-4 3Z')
    expect(straightStrokes(lines[1].d)).toEqual([[8, 7, 16, 7], [8, 12, 13, 12]])
  })

  it('draws a sign of its own for a person who is asked: a question in a speech bubble', () => {
    expect(hasGlyph('custom:ask-bubble')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:ask-bubble']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path'])
    const [bubble, question, dot] = nodes
    expect(bubble[1].d).toBe('M2 3h20v14H11l-5 5v-5H2Z')
    expect(question[1].d).toBe('M9.3 7.8C9.3 6.5 10.5 6 12 6s2.8.7 2.8 2c0 1.6-2.8 1.6-2.8 3.2')
    expect(dot[1].d).toBe('M12 14h.01')
  })

  it('draws a sign of its own for money that changes hands: two coins, one before the other', () => {
    expect(hasGlyph('custom:coin-pair')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:coin-pair']
    expect(nodes.map(([tag]) => tag)).toEqual(['circle', 'path', 'path'])
    const [front, behind, mark] = nodes
    expect(front[1]).toEqual({ cx: '9', cy: '9', r: '7' })
    expect(behind[1].d).toBe('M18.5 9.5A6.8 6.8 0 1 1 10 18.8')
    expect(straightStrokes(mark[1].d)).toEqual([[9, 6, 9, 12]])
  })

  it('draws a sign of its own for where what was decided is kept: a binder with three rings', () => {
    expect(hasGlyph('custom:ring-binder')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:ring-binder']
    expect(nodes.map(([tag]) => tag)).toEqual(['rect', 'path', 'path'])
    const [binder, rings, lines] = nodes
    expect(binder[1]).toEqual({ x: '5', y: '2', width: '16', height: '20' })
    expect(rings[1].d).toBe('M2.5 7h5M2.5 12h5M2.5 17h5')
    expect(lines[1].d).toBe('M12 7h5M12 12h5')
    // Each ring runs through the edge of the binder.
    expect(straightStrokes(rings[1].d).map(([from, , to]) => [from, to])).toEqual([[2.5, 7.5], [2.5, 7.5], [2.5, 7.5]])
  })

  it('draws a sign of its own for what users press, counted: three bars with a pointer before them', () => {
    expect(hasGlyph('custom:pointer-bars')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:pointer-bars']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path'])
    const [bars, pointer] = nodes
    expect(bars[1].d).toBe('M3 21V12M9 21V7M15 9V2')
    expect(pointer[1].d).toBe('M13 12l9 3.5-4 1.5-1.5 4Z')
  })

  it('draws a sign of its own for money that an agent may spend: a purse with its clasp', () => {
    expect(hasGlyph('custom:open-purse')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:open-purse']
    expect(nodes.map(([tag]) => tag)).toEqual(['rect', 'path', 'path'])
    const [purse, flap, clasp] = nodes
    expect(purse[1]).toEqual({ x: '2', y: '7', width: '20', height: '14' })
    expect(flap[1].d).toBe('M4 7l13-5v5')
    expect(clasp[1].d).toBe('M22 11.5h-6v5h6')
  })

  it('draws a sign of its own for data that goes back to an earlier moment: a drum with an arrow that turns back', () => {
    expect(hasGlyph('custom:drum-back')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:drum-back']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path'])
    const [lid, side, arrow] = nodes
    expect(lid[1].d).toBe('M3 5a7 2.5 0 1 0 14 0a7 2.5 0 1 0-14 0')
    expect(side[1].d).toBe('M3 5v13c0 1.4 3 2.5 7 2.5M17 5v4')
    expect(arrow[1].d).toBe('M21.5 21a5 5 0 1 0-7.5-5M13 12.5v4h4')
  })

  it('draws a sign of its own for data that answers fast: a drum with a stopwatch beside it', () => {
    expect(hasGlyph('custom:drum-stopwatch')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:drum-stopwatch']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path'])
    const [lid, side, watch] = nodes
    expect(lid[1].d).toBe('M2 5a6 2.3 0 1 0 12 0a6 2.3 0 1 0-12 0')
    expect(side[1].d).toBe('M2 5v13c0 1.3 2.5 2.3 5 2.3M14 5v3')
    expect(watch[1].d).toBe('M16.5 11a5.5 5.5 0 1 0 0 11 5.5 5.5 0 1 0 0-11M16.5 13.5v3l2 1.5')
  })

  it('draws a sign of its own for documents that are searched: two sheets with a lens over them', () => {
    expect(hasGlyph('custom:sheets-lens')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:sheets-lens']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path'])
    const [behind, front, lens] = nodes
    expect(behind[1].d).toBe('M8 6V2h13v15h-3')
    expect(front[1].d).toBe('M12 20H3V6h11v3')
    expect(lens[1].d).toBe('M14 10.8a3.7 3.7 0 1 0 0 7.4 3.7 3.7 0 1 0 0-7.4M17 17.5l4.5 4.5')
  })

  it('draws a sign of its own for figures gathered for a report: a sheet with three bars on it', () => {
    expect(hasGlyph('custom:bar-sheet')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:bar-sheet']
    expect(nodes.map(([tag]) => tag)).toEqual(['rect', 'path'])
    const [sheet, bars] = nodes
    expect(sheet[1]).toEqual({ x: '2', y: '2', width: '20', height: '20' })
    expect(bars[1].d).toBe('M7 17v-3M12 17V7M17 17v-7')
    // The three bars stand on one line.
    expect(bars[1].d.match(/ 17[vV]/g)).toHaveLength(3)
  })

  it('draws a sign of its own for a worker who keeps what is theirs: someone at a desk with a drawer', () => {
    expect(hasGlyph('custom:desk-drawer')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:desk-drawer']
    expect(nodes.map(([tag]) => tag)).toEqual(['circle', 'path', 'path'])
    const [head, desk, handle] = nodes
    expect(head[1]).toEqual({ cx: '12', cy: '4.8', r: '3.3' })
    expect(desk[1].d).toBe('M2 22V12h20v10Z')
    expect(straightStrokes(handle[1].d)).toEqual([[9, 17, 15, 17]])
  })

  it('draws a sign of its own for an event that reaches all who asked for it: one line with three ends that leave it', () => {
    expect(hasGlyph('custom:event-spine')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:event-spine']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'circle'])
    const [line, above, below] = nodes
    expect(below[1]).toEqual({ cx: '12', cy: '19.5', r: '2.5' })
    expect(above[1].d).toBe('M3.5 4.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M15.5 4.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0')
    expect(straightStrokes(line[1].d)).toEqual([[2, 12, 22, 12], [6, 7, 6, 12], [18, 7, 18, 12], [12, 12, 12, 17]])
  })

  it('draws a sign of its own for the one way in, guarded: a door with a shield before it', () => {
    expect(hasGlyph('custom:shielded-door')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:shielded-door']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path'])
    const [door, knob, shield] = nodes
    expect(door[1].d).toBe('M3 22V2h11v6M3 22h9')
    expect(knob[1].d).toBe('M7.5 12v.5')
    expect(shield[1].d).toBe('M17.5 10.5l5 1.9V16c0 3-2 5-5 6-3-1-5-3-5-6v-3.6Z')
  })

  it('draws a sign of its own for someone who is let in for a time: a person with a clock', () => {
    expect(hasGlyph('custom:person-clock')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:person-clock']
    expect(nodes.map(([tag]) => tag)).toEqual(['circle', 'path', 'path'])
    const [head, shoulders, clock] = nodes
    expect(head[1]).toEqual({ cx: '8', cy: '6.5', r: '3.8' })
    expect(shoulders[1].d).toBe('M1.5 21v-1a6 6 0 0 1 8-5.7')
    expect(clock[1].d).toBe('M17 11.5a5 5 0 1 0 0 10 5 5 0 1 0 0-10M17 14v2.8l1.8 1')
  })

  it('draws a sign of its own for what each keeps apart from the other: two people with a wall between them', () => {
    expect(hasGlyph('custom:wall-between')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:wall-between']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path'])
    const [wall, left, right] = nodes
    expect(left[1].d).toBe('M2.8 8a2.7 2.7 0 1 0 5.4 0a2.7 2.7 0 1 0-5.4 0M1.5 18.5a4 4 0 0 1 8 0')
    expect(right[1].d).toBe('M15.8 8a2.7 2.7 0 1 0 5.4 0a2.7 2.7 0 1 0-5.4 0M14.5 18.5a4 4 0 0 1 8 0')
    expect(straightStrokes(wall[1].d)).toEqual([[12, 1.5, 12, 22.5]])
  })

  it('draws a sign of its own for what is kept about one person, looked up: a lens with a person in it', () => {
    expect(hasGlyph('custom:person-lens')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:person-lens']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'circle', 'path'])
    const [lens, head, shoulders] = nodes
    expect(head[1]).toEqual({ cx: '10', cy: '8', r: '2.3' })
    expect(lens[1].d).toBe('M10 2a8 8 0 1 0 0 16 8 8 0 1 0 0-16M16 16l6 6')
    expect(shoulders[1].d).toBe('M6 14.2a4 4 0 0 1 8 0')
  })

  it('draws a sign of its own for an assistant inside a product: a window with a speech bubble at its corner', () => {
    expect(hasGlyph('custom:bubble-window')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:bubble-window']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path'])
    const [window, bar, bubble] = nodes
    expect(window[1].d).toBe('M9 20H2V3h20v5')
    expect(bubble[1].d).toBe('M12 11.5h10.5V19h-5l-3 3v-3H12Z')
    expect(straightStrokes(bar[1].d)).toEqual([[2, 8, 9, 8]])
  })

  it('draws a sign of its own for both sides that stay in step: an equals sign between two angle brackets', () => {
    expect(hasGlyph('custom:equal-code')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:equal-code']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path'])
    const [brackets, equals] = nodes
    expect(brackets[1].d).toBe('M7 4.5L1.5 12 7 19.5M17 4.5l5.5 7.5-5.5 7.5')
    expect(straightStrokes(equals[1].d)).toEqual([[9.5, 9.7, 14.5, 9.7], [9.5, 14.3, 14.5, 14.3]])
  })

  it('draws a sign of its own for calls that go another way when the first fails: a line that turns from a cross to an arrow', () => {
    expect(hasGlyph('custom:turned-line')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:turned-line']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path'])
    const [cross, line, head] = nodes
    expect(cross[1].d).toBe('M15 2.5L20.5 8M20.5 2.5L15 8')
    expect(line[1].d).toBe('M2 5.5h4c5 0 3 12.5 8 12.5h7.5')
    expect(head[1].d).toBe('M17.5 14l4 4-4 4')
  })

  it('draws a sign of its own for a model that may cost so much and no more: a spark under a line', () => {
    expect(hasGlyph('custom:capped-spark')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:capped-spark']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path'])
    const [line, spark] = nodes
    expect(spark[1].d).toBe('M12 6.5l2.2 5.8 5.8 2.2-5.8 2.2L12 22.5l-2.2-5.8L4 14.5l5.8-2.2Z')
    expect(straightStrokes(line[1].d)).toEqual([[2, 3, 22, 3]])
  })

  it('draws a sign of its own for spending that ends here: a stop sign with the mark of money in it', () => {
    expect(hasGlyph('custom:stop-coin')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:stop-coin']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path'])
    const [sign, curve, bar] = nodes
    expect(sign[1].d).toBe('M7.5 1.5h9l6 6v9l-6 6h-9l-6-6v-9Z')
    expect(curve[1].d).toBe('M15 8.5c-.8-1.2-5.5-1.5-5.5 1 0 2.7 5.5 1.7 5.5 4.5 0 2.5-5 2.5-6 .8')
    expect(straightStrokes(bar[1].d)).toEqual([[12, 6, 12, 18]])
  })

  it('draws a sign of its own for a key that works for a short time: a key with a clock', () => {
    expect(hasGlyph('custom:key-clock')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:key-clock']
    expect(nodes.map(([tag]) => tag)).toEqual(['circle', 'path', 'path'])
    const [bow, bit, clock] = nodes
    expect(bow[1]).toEqual({ cx: '6', cy: '6', r: '4' })
    expect(bit[1].d).toBe('M10 6h12v4.5M17 6v3')
    expect(clock[1].d).toBe('M15.5 12.5a4.8 4.8 0 1 0 0 9.6 4.8 4.8 0 1 0 0-9.6M15.5 15v2.5l1.5 1')
  })

  it('draws a sign of its own for the tools that are lent out: a box with a handle and a latch', () => {
    expect(hasGlyph('custom:toolbox')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:toolbox']
    expect(nodes.map(([tag]) => tag)).toEqual(['rect', 'path', 'path'])
    const [box, handle, latch] = nodes
    expect(box[1]).toEqual({ x: '2', y: '8', width: '20', height: '13' })
    expect(handle[1].d).toBe('M8 8V3.5h8V8')
    expect(latch[1].d).toBe('M2 14h7M15 14h7M9 12h6v4H9Z')
  })

  it('draws a sign of its own for a place of its own for one task: a workbench with a box on it', () => {
    expect(hasGlyph('custom:work-bench')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:work-bench']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path'])
    const [bench, work] = nodes
    expect(work[1].d).toBe('M8 11.5V4h8v7.5')
    expect(straightStrokes(bench[1].d)).toEqual([[1.5, 11.5, 22.5, 11.5], [4.5, 11.5, 4.5, 22], [19.5, 11.5, 19.5, 22], [4.5, 17, 19.5, 17]])
  })

  it('draws a sign of its own for a run that is watched over: an eye above a computer', () => {
    expect(hasGlyph('custom:eye-screen')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:eye-screen']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'circle', 'path'])
    const [eye, pupil, computer] = nodes
    expect(pupil[1]).toEqual({ cx: '12', cy: '5.5', r: '1' })
    expect(eye[1].d).toBe('M4 5.5c3.5-4.5 12.5-4.5 16 0-3.5 4.5-12.5 4.5-16 0Z')
    expect(computer[1].d).toBe('M2 13h20v6H2ZM8 22.5h8')
  })

  it('draws a sign of its own for a model that passed its checks: a spark with a tick', () => {
    expect(hasGlyph('custom:tick-spark')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:tick-spark']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path'])
    const [spark, tick] = nodes
    expect(spark[1].d).toBe('M9 1.5l2 5.5 5.5 2-5.5 2-2 5.5L7 11 1.5 9 7 7Z')
    expect(tick[1].d).toBe('M12.5 18l3.5 3.5 6.5-7.5')
  })

  it('draws a sign of its own for one build that is raised from step to step: a box under two chevrons', () => {
    expect(hasGlyph('custom:raised-box')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:raised-box']
    expect(nodes.map(([tag]) => tag)).toEqual(['rect', 'path', 'path'])
    const [box, upper, lower] = nodes
    expect(box[1]).toEqual({ x: '4', y: '15.5', width: '16', height: '7' })
    expect(upper[1].d).toBe('M6 5.5L12 1l6 4.5')
    expect(lower[1].d).toBe('M6 11.5L12 7l6 4.5')
  })

  it('draws a sign of its own for a change that reaches more and more users: three rings that grow', () => {
    expect(hasGlyph('custom:growing-rings')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:growing-rings']
    expect(nodes.map(([tag]) => tag)).toEqual(['circle', 'circle', 'circle'])
    const [first, second, third] = nodes
    expect(first[1]).toEqual({ cx: '2.6', cy: '12', r: '1.4' })
    expect(second[1]).toEqual({ cx: '9', cy: '12', r: '3' })
    expect(third[1]).toEqual({ cx: '18', cy: '12', r: '4.8' })
  })

  it('draws a sign of its own for data that moves over and can go back: two drums with a way between them each way', () => {
    expect(hasGlyph('custom:two-drums')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:two-drums']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path'])
    const [old, next, ways] = nodes
    expect(old[1].d).toBe('M1.5 4.5a4 1.7 0 1 0 8 0a4 1.7 0 1 0-8 0M1.5 4.5v7c0 1 1.8 1.7 4 1.7s4-.7 4-1.7v-7')
    expect(next[1].d).toBe('M14.5 12.5a4 1.7 0 1 0 8 0a4 1.7 0 1 0-8 0M14.5 12.5v7c0 1 1.8 1.7 4 1.7s4-.7 4-1.7v-7')
    expect(straightStrokes(ways[1].d)).toEqual([[14, 5, 21, 5], [21, 5, 21, 8.5], [10, 19.5, 3, 19.5], [3, 19.5, 3, 16]])
  })

  it('draws a sign of its own for what someone learned, marked for the next: a person with a bookmark', () => {
    expect(hasGlyph('custom:person-bookmark')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:person-bookmark']
    expect(nodes.map(([tag]) => tag)).toEqual(['circle', 'path', 'path'])
    const [head, shoulders, bookmark] = nodes
    expect(head[1]).toEqual({ cx: '7', cy: '6', r: '3.3' })
    expect(shoulders[1].d).toBe('M1.5 20a5.5 5.5 0 0 1 11 0')
    expect(bookmark[1].d).toBe('M15 2.5h7v11l-3.5-3-3.5 3Z')
  })

  it('draws a sign of its own for what has moved away from what was written: a line that leaves another', () => {
    expect(hasGlyph('custom:drift-line')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:drift-line']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'circle'])
    const [written, running, end] = nodes
    expect(end[1]).toEqual({ cx: '18', cy: '20.5', r: '1.8' })
    expect(running[1].d).toBe('M2 8h4c7 0 9 4 11 10')
    expect(straightStrokes(written[1].d)).toEqual([[2, 8, 22, 8]])
  })

  it('draws a sign of its own for the list of agents: two robot heads, each with a line beside it', () => {
    expect(hasGlyph('custom:bot-list')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:bot-list']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path'])
    const [above, below, lines] = nodes
    expect(above[1].d).toBe('M2 4h7v6H2ZM5.5 1.5V4')
    expect(below[1].d).toBe('M2 15h7v6H2ZM5.5 12.5V15')
    expect(straightStrokes(lines[1].d)).toEqual([[13, 7, 22, 7], [13, 18, 22, 18]])
  })

  it('draws a sign of its own for what is screened before it is let through: a sieve with drops under it', () => {
    expect(hasGlyph('custom:sieve')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:sieve']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path'])
    const [bowl, holes, drops] = nodes
    expect(bowl[1].d).toBe('M2 5h20c0 6-4 10-10 10S2 11 2 5Z')
    expect(holes[1].d).toBe('M7 9h.01M12 9h.01M17 9h.01')
    expect(straightStrokes(drops[1].d)).toEqual([[7, 19, 7, 22], [12, 19, 12, 22], [17, 19, 17, 22]])
  })

  it('draws a sign of its own for a run, written down: a play sign with lines beside and under it', () => {
    expect(hasGlyph('custom:play-lines')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:play-lines']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path'])
    const [play, lines] = nodes
    expect(play[1].d).toBe('M2 2.5L9 7l-7 4.5Z')
    expect(straightStrokes(lines[1].d)).toEqual([[13, 7, 22, 7], [2, 16, 22, 16], [2, 21, 15, 21]])
  })

  it('draws a sign of its own for one that plays the part of another: a mask of the stage that smiles', () => {
    expect(hasGlyph('custom:stage-mask')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:stage-mask']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path'])
    const [mask, eyes, mouth] = nodes
    expect(mask[1].d).toBe('M3 3c6 2 12 2 18 0v9c0 6-4 9-9 10-5-1-9-4-9-10Z')
    expect(mouth[1].d).toBe('M8 15c2 2.5 6 2.5 8 0')
    expect(straightStrokes(eyes[1].d)).toEqual([[7.5, 9.5, 9.5, 9.5], [14.5, 9.5, 16.5, 9.5]])
  })

  it('draws a sign of its own for data with the names taken out: a drum with a bar across it', () => {
    expect(hasGlyph('custom:barred-drum')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:barred-drum']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'rect'])
    const [lid, side, bar] = nodes
    expect(bar[1]).toEqual({ x: '7.5', y: '13', width: '9', height: '2' })
    expect(lid[1].d).toBe('M3 5a9 3 0 1 0 18 0a9 3 0 1 0-18 0')
    expect(side[1].d).toBe('M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5')
  })

  it('draws a sign of its own for a repository that comes in: a folder with an arrow that goes into it', () => {
    expect(hasGlyph('custom:folder-in')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:folder-in']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path'])
    const [folder, arrow] = nodes
    expect(folder[1].d).toBe('M8 20h14V7h-8.5L11 4H4v5')
    expect(arrow[1].d).toBe('M2 14h10M8.5 10.5L12 14l-3.5 3.5')
  })

  it('draws a sign of its own for the room where every run is seen: a desk under a wall of three screens', () => {
    expect(hasGlyph('custom:control-desk')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:control-desk']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path'])
    const [wall, between, desk] = nodes
    expect(wall[1].d).toBe('M2 2h20v9H2Z')
    expect(desk[1].d).toBe('M4 22l1.5-6h13L20 22Z')
    expect(straightStrokes(between[1].d)).toEqual([[8.7, 2, 8.7, 11], [15.3, 2, 15.3, 11]])
  })

  it('draws a sign of its own for an agent that lives on between tasks: a robot head above a loop without an end', () => {
    expect(hasGlyph('custom:bot-loop')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:bot-loop']
    expect(nodes.map(([tag]) => tag)).toEqual(['rect', 'path', 'path'])
    const [head, eyes, loop] = nodes
    expect(head[1]).toEqual({ x: '5', y: '2', width: '14', height: '9' })
    expect(loop[1].d).toBe('M2 18.5c0-5 6-3.5 10 0s10 5 10 0-6-3.5-10 0-10 5-10 0Z')
    expect(straightStrokes(eyes[1].d)).toEqual([[9.5, 6, 9.5, 7], [14.5, 6, 14.5, 7]])
  })

  it('draws a sign of its own for several agents on one task: a robot head with another behind it', () => {
    expect(hasGlyph('custom:bot-pair')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:bot-pair']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path', 'path'])
    const [front, eyes, behind] = nodes
    expect(front[1].d).toBe('M1.5 8h12v11H1.5ZM7.5 4.5V8')
    expect(behind[1].d).toBe('M17 8h5.5v11H17M19 4.5V8')
    expect(straightStrokes(eyes[1].d)).toEqual([[5.5, 12.5, 5.5, 14.5], [9.5, 12.5, 9.5, 14.5], [18.5, 12.5, 18.5, 14.5]])
  })

  it('draws a sign of its own for what the web says, with where it was said: a globe with quotation marks', () => {
    expect(hasGlyph('custom:globe-quote')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:globe-quote']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path'])
    const [globe, marks] = nodes
    expect(globe[1].d).toBe('M21.5 11A9.5 9.5 0 1 0 11 21.5M2.5 9h18M9.5 21c-4-5-4-13 1.5-18.5 3 2.5 4 5 4 7')
    expect(marks[1].d).toBe('M17.5 14c-2 .5-2.8 1.8-2.8 3.7v2.8h3v-3h-3M22.8 14c-2 .5-2.8 1.8-2.8 3.7v2.8h3v-3h-3')
  })

  it('draws a sign of its own for all that belongs to a release, together: a folder with a tick in it', () => {
    expect(hasGlyph('custom:folder-tick')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:folder-tick']
    expect(nodes.map(([tag]) => tag)).toEqual(['path', 'path'])
    const [folder, tick] = nodes
    expect(folder[1].d).toBe('M2 20.5v-17h7.5l2.5 3h10v14Z')
    expect(tick[1].d).toBe('M8 13.5l3 3 5.5-5.5')
  })

  it('draws a sign of its own for a place made ready before anyone comes: a round pad with the letter of a landing place', () => {
    expect(hasGlyph('custom:landing-pad')).toBe(true)
    const nodes = CUSTOM_GLYPHS['custom:landing-pad']
    expect(nodes.map(([tag]) => tag)).toEqual(['circle', 'path'])
    const [pad, letter] = nodes
    expect(pad[1]).toEqual({ cx: '12', cy: '12', r: '10' })
    expect(straightStrokes(letter[1].d)).toEqual([[8.5, 7, 8.5, 17], [15.5, 7, 15.5, 17], [8.5, 12, 15.5, 12]])
  })

  it.each(['custom:room-in-cloud', 'custom:person-key', 'custom:way-out', 'custom:saw-roof', 'custom:pillared-house', 'custom:code-tick', 'custom:screen-run', 'custom:level-ruler', 'custom:shield-scan', 'custom:right-wrong', 'custom:plug-in-socket', 'custom:dumbbell', 'custom:field-glasses', 'custom:lens-alert', 'custom:card-plus', 'custom:left-note', 'custom:peak-flag', 'custom:tick-loop', 'custom:safe', 'custom:floor-plan', 'custom:swallowtail-flag', 'custom:column-move', 'custom:brace-lines', 'custom:screens-tick', 'custom:file-drawers', 'custom:bolt-box', 'custom:loose-sheets', 'custom:dot-lens', 'custom:sum-columns', 'custom:bent-pipe', 'custom:box-return', 'custom:folder-drive', 'custom:house-play', 'custom:jar-prompt', 'custom:clock-steps', 'custom:picture-sizes', 'custom:fan-card', 'custom:plus-spark', 'custom:one-to-three', 'custom:ribbon-book', 'custom:grade-plus', 'custom:globe-lens', 'custom:letter-line', 'custom:door-in', 'custom:name-globe', 'custom:castle-wall', 'custom:hidden-letters', 'custom:plain-scale', 'custom:cracked-shield', 'custom:rosette-tick', 'custom:key-box', 'custom:seal-sheet', 'custom:black-line', 'custom:eye-mask', 'custom:pulse-screen', 'custom:torn-bill', 'custom:ask-bubble', 'custom:coin-pair', 'custom:ring-binder', 'custom:pointer-bars', 'custom:open-purse', 'custom:drum-back', 'custom:drum-stopwatch', 'custom:sheets-lens', 'custom:bar-sheet', 'custom:desk-drawer', 'custom:event-spine', 'custom:shielded-door', 'custom:person-clock', 'custom:wall-between', 'custom:person-lens', 'custom:bubble-window', 'custom:equal-code', 'custom:turned-line', 'custom:capped-spark', 'custom:stop-coin', 'custom:key-clock', 'custom:toolbox', 'custom:work-bench', 'custom:eye-screen', 'custom:tick-spark', 'custom:raised-box', 'custom:growing-rings', 'custom:two-drums', 'custom:person-bookmark', 'custom:drift-line', 'custom:bot-list', 'custom:sieve', 'custom:play-lines', 'custom:stage-mask', 'custom:barred-drum', 'custom:folder-in', 'custom:control-desk', 'custom:bot-loop', 'custom:bot-pair', 'custom:globe-quote', 'custom:folder-tick', 'custom:landing-pad'])('%s is drawn with three elements at the most and says no stroke, stroke width or fill of its own', (id) => {
    const nodes = CUSTOM_GLYPHS[id]
    expect(nodes.length).toBeLessThanOrEqual(3)
    expect(nodes.flatMap(([, attrs]) => Object.keys(attrs)).filter((key) => ['stroke', 'stroke-width', 'fill'].includes(key))).toEqual([])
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
