import { describe, expect, it } from 'vitest'
import { parseArtwork } from '../art/parse'
import { svgWorkOfBatch } from '../art/readSvg'
import { createDocument } from '../model/defaults'
import { parseDocument, serializeDocument } from '../model/validate'
import { applyOps } from './ops'
import { byTagsAlone, judgeSentArtwork, laidSentence, SENT_TEXT_SAYS, SVG_SPENT } from './sentArtwork'

/** A sent picture that says what only SVG has a word for is read as SVG, with no browser: colour and place as a browser draws them. */

const picture = (inside: string, says = 'viewBox="0 0 100 80"'): string => `<svg xmlns="http://www.w3.org/2000/svg" ${says}>${inside}</svg>`
const PLATE = '<rect width="100" height="80" fill="#223344"/>'

interface Kept {
  artSvg: string
  warnings: string[]
}
function kept(sent: string, work = svgWorkOfBatch()): Kept {
  const judged = judgeSentArtwork(sent, work)
  if ('refusal' in judged) throw new Error(judged.refusal)
  return { artSvg: judged.artSvg, warnings: [...judged.warnings] }
}
const refusal = (sent: string, work = svgWorkOfBatch()): string => {
  const judged = judgeSentArtwork(sent, work)
  return 'refusal' in judged ? judged.refusal : ''
}
const elementsOf = (sent: string) => parseArtwork(kept(sent).artSvg).artwork?.elements ?? []
/** The colours of the parts of a picture, in the order they are drawn. */
const fills = (sent: string) => elementsOf(sent).map((el) => el.fill)

/** The box that the numbers of a part span. */
function boxOf(part: ReturnType<typeof elementsOf>[number]): number[] {
  const g = part.geometry as Record<string, number | string>
  if (part.tag === 'rect') return [g.x, g.y, Number(g.x) + Number(g.width), Number(g.y) + Number(g.height)].map((n) => Math.round(Number(n ?? 0)))
  const said = String(g.d ?? g.points)
  const numbers = (said.match(/-?[\d.]+/g) ?? []).map(Number)
  const [xs, ys] = [numbers.filter((_, i) => i % 2 === 0), numbers.filter((_, i) => i % 2 === 1)]
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(Math.round)
}

describe('a picture that says what only SVG has a word for', () => {
  it('keeps the colour of a group, and of a group in a group', () => {
    const sent = picture(`${PLATE}<g fill="#e2572b"><rect x="10" y="10" width="20" height="20"/><g fill="#2be257"><rect x="40" y="10" width="20" height="20"/></g></g>`)
    expect(fills(sent)).toEqual(['#223344', '#e2572b', '#2be257'])
    expect(kept(sent).warnings).toEqual([])
  })

  it('keeps the place and the turn of a group', () => {
    const [, moved, turned] = elementsOf(picture(`${PLATE}<g transform="translate(30 20)"><rect width="20" height="10" fill="#ff8800"/></g><g transform="rotate(90 50 40)"><rect x="50" y="40" width="30" height="10" fill="#0088ff"/></g>`))
    expect(boxOf(moved)).toEqual([30, 20, 50, 30])
    expect(boxOf(turned)).toEqual([40, 40, 50, 70])
  })

  it.each([
    ['said by the picture itself', picture('<rect width="50" height="40"/>', 'viewBox="0 0 100 80" fill="#abcdef"')],
    ['said by a style', picture('<rect width="50" height="40" style="fill:#abcdef"/>')],
    ['said by a class', picture('<style>.a{fill:#abcdef}</style><rect class="a" width="50" height="40"/>')],
    ['said on a copy', picture('<defs><rect id="a" width="50" height="40"/></defs><use href="#a" fill="#abcdef"/>')],
    ['said as numbers', picture('<rect width="50" height="40" fill="rgb(171, 205, 239)"/>')],
  ])('reads a colour %s', (_how, sent) => {
    expect(fills(sent)).toEqual(['#abcdef'])
  })

  it('reads a colour by its name and a measure in percent', () => {
    const [part] = elementsOf(picture('<rect width="100%" height="50%" fill="teal"/>'))
    expect([part.fill, boxOf(part)]).toEqual(['#008080', [0, 0, 100, 40]])
  })

  it('keeps the size its sender gave it, and moves a frame that begins elsewhere to 0 0', () => {
    const { artwork } = parseArtwork(kept(picture('<g fill="#abcdef"><rect x="-50" y="-20" width="100" height="40"/></g>', 'viewBox="-50 -20 300 40"')).artSvg)
    expect([artwork?.width, artwork?.depth, artwork && boxOf(artwork.elements[0])]).toEqual([300, 40, [0, 0, 100, 40]])
  })

  it('keeps what the format itself says of a part: its role, its height, a line on the canvas', () => {
    const parts = elementsOf(picture(`<g transform="translate(5 5)"><rect width="50" height="40" fill="#223344" data-role="body"/><path d="M5 5h20v20z" fill="#ffffff" data-role="mark" data-raise="3"/><path d="M0 60h80" stroke="#445566" data-line="canvas"/></g>`))
    expect(parts.map(({ role, raise, line }) => [role, raise, line])).toEqual([['body', null, undefined], ['mark', 3, undefined], ['detail', null, 'canvas']])
  })

  it('gets no plate under its lines', () => {
    const parts = elementsOf(picture('<g fill="none" stroke="#abcdef" stroke-width="4"><path d="M10 10L90 70"/></g>'))
    expect(parts).toHaveLength(1)
  })

  it.each([
    ['moved', 'translate(50 45)', [38, 30, 62, 45]],
    ['moved by the groups around its own', 'translate(20 5)"><g transform="translate(30 40)', [38, 30, 62, 45]],
    ['turned', 'translate(40 40) rotate(90)', [40, 28, 55, 52]],
  ])('keeps a word about the 0 0 of its group where the group is %s', (_how, transform, [left, top, right, bottom]) => {
    const ends = '</g>'.repeat(transform.split('<g').length)
    const sent = picture(`${PLATE}<g transform="${transform}"><text text-anchor="middle" font-size="20" fill="#ffffff">HH</text>${ends}`)
    const [, word] = elementsOf(sent)
    const [x0, y0, x1, y1] = boxOf(word)
    expect([x0 >= left, y0 >= top, x1 <= right, y1 <= bottom]).toEqual([true, true, true, true])
    expect(kept(sent).warnings[0]).toContain('1 <text> element was laid as 1 path of the outlines of 2 letters')
  })

  it('leaves out a word that its group moves out of the frame, though it would stand in it alone', () => {
    const sent = picture(`${PLATE}<g transform="translate(400 0)"><text x="10" y="40" font-size="20" fill="#ffffff">HH</text></g>`)
    expect(elementsOf(sent)).toHaveLength(1)
    expect(kept(sent).warnings.join(' ')).toContain('none of its letters lies inside the frame of the picture')
  })

  it('lays its words at the place of their group, and says what the group does not give them', () => {
    const { artSvg, warnings } = kept(picture(`${PLATE}<g transform="translate(20 0)"><text x="0" y="40" font-size="20" fill="#ffffff">H</text></g>`))
    const letter = parseArtwork(artSvg).artwork?.elements[1]
    expect(letter?.fill).toBe('#ffffff')
    expect(letter && boxOf(letter)[0]).toBeGreaterThanOrEqual(20)
    expect(warnings.map((said) => said.replace('"artSvg": ', ''))).toEqual([laidSentence(1, 1, 1), SENT_TEXT_SAYS.placed])
  })

  it('stands so in the drawing by addShape and by updateShape, and the saved drawing opens with the same text', () => {
    const sent = picture(`${PLATE}<g fill="#e2572b"><circle cx="50" cy="40" r="20"/></g>`)
    const added = applyOps(createDocument('Test'), [{ op: 'addShape', id: 'X', artSvg: picture(PLATE) }, { op: 'addShape', id: 'Y', artSvg: sent }]).doc
    const { doc } = applyOps(added, [{ op: 'updateShape', shape: 'X', artSvg: sent }])
    expect([doc.nodes.X.artSvg, doc.nodes.Y.artSvg]).toEqual([kept(sent).artSvg, kept(sent).artSvg])
    const opened = parseDocument(serializeDocument(doc))
    expect(opened.warnings).toEqual([])
    expect(opened.doc?.nodes.Y.artSvg).toBe(kept(sent).artSvg)
  })
})

describe('what a picture holds beside its shapes', () => {
  it('is left out and said: scripts, pictures by an address, what stands in another file', () => {
    const { artSvg, warnings } = kept(picture(`<g fill="#abcdef">${PLATE.replace(' fill="#223344"', '')}</g><script>1</script><image href="http://192.0.2.1/a.png" width="9" height="9"/><use href="http://192.0.2.1/b.svg#a"/>`))
    expect(fills(picture(`<g fill="#abcdef">${PLATE.replace(' fill="#223344"', '')}</g>`))).toEqual(['#abcdef'])
    expect(artSvg).not.toMatch(/script|image|href|192/)
    expect(warnings.length).toBeGreaterThan(0)
  })

  it('is refused with the reason where nothing of it can be drawn', () => {
    expect(refusal(picture('<g fill="#abcdef"></g>'))).toContain('There is nothing to draw in the artwork.')
    expect(refusal(picture('<style>.a{fill:red}</style><image href="a.png"/>'))).toMatch(/^"artSvg" cannot be used as artwork: .*There is nothing to draw in the artwork\. Artwork is SVG text/)
  })
})

describe('a picture that the format has every word for', () => {
  it.each([
    ['plain shapes', picture(`${PLATE}<path d="M10 10h20v20z" fill="#ffffff" stroke="#000000" stroke-width="2"/>`)],
    ['a group that says nothing', picture(`<g id="a">${PLATE}</g>`)],
    ['a group whose word every shape in it says itself', picture(`<g fill="#ffffff">${PLATE}</g>`)],
    ['roles and heights', picture(`<g>${PLATE.replace('/>', ' data-role="body" data-raise="2"/>')}</g>`)],
  ])('is judged by the format alone: %s', (_what, sent) => {
    const flat = sent.replace(/<\/?g[^>]*>/g, '')
    expect(kept(sent).artSvg).toBe(kept(flat).artSvg)
    // It draws on the batch for being sent and for its letters, and for nothing of what it draws.
    const work = { left: 1000 }
    judgeSentArtwork(sent, work)
    expect(1000 - work.left).toBe(100 + 2 * Math.ceil(sent.length / 8))
  })

  it('is read by its tags where it is no XML, and the answer says what of a group is not in it', () => {
    const { artSvg, warnings } = kept(`<svg viewBox="0 0 100 80"><g fill="#e2572b"><rect width="50" height="40" fill="#223344"></g></svg>`)
    expect(parseArtwork(artSvg).artwork?.elements.map((el) => el.fill)).toEqual(['#223344'])
    expect(warnings.at(-1)).toBe(`"artSvg": ${byTagsAlone('it is not well-formed XML')}`)
  })
})

describe('the pictures of one batch', () => {
  const sent = picture(`${PLATE}<g fill="#e2572b"><circle cx="50" cy="40" r="20"/></g>`)

  it('draw on one budget: each takes what it drew, and one that begins when nothing is left is refused by name', () => {
    const work = svgWorkOfBatch()
    const before = work.left
    judgeSentArtwork(sent, work)
    const drawn = before - work.left
    expect(drawn).toBeGreaterThan(0)
    judgeSentArtwork(sent, work)
    expect(before - work.left).toBe(2 * drawn)
    expect(refusal(sent, { left: 0 })).toBe(SVG_SPENT)
    expect(refusal(sent, { left: 1 })).toBe('')
  })

  it('draw on it for being sent and for their letters whatever comes of the look, of one that says no SVG and of one that is no XML', () => {
    const plain = picture(PLATE)
    const broken = `<svg viewBox="0 0 100 80"><g fill="#e2572b">${PLATE}</svg>`
    for (const text of [plain, broken]) {
      const work = { left: 1000 }
      // The look goes through the letters, and the format does once more.
      const answer = kept(text, work)
      expect(1000 - work.left).toBe(100 + 2 * Math.ceil(text.length / 8))
      expect(refusal(text, { left: 0 })).toBe(SVG_SPENT)
      expect(kept(text, { left: 1 })).toEqual(answer)
    }
  })

  it('draw a hundred steps for each letter of their words, laid or left out, by both ways of reading', () => {
    const drawn = (inside: string): number => {
      const work = svgWorkOfBatch()
      const before = work.left
      judgeSentArtwork(picture(PLATE + inside), work)
      return before - work.left
    }
    for (const more of ['', '<g fill="#e2572b"><circle cx="50" cy="40" r="20"/></g>']) {
      const word = (letters: string, y: number): string => `${more}<text x="5" y="${y}" font-size="9">${letters}</text>`
      expect(drawn(word('Rye bread', 40)) - drawn(word('Rye', 40))).toBeGreaterThan(500)
      // Below the frame: the letters are laid out and left out again.
      expect(drawn(word('Rye bread', 900)) - drawn(word('Rye', 900))).toBeGreaterThan(400)
    }
  })

  it('draw a step more for every 32 clips that a piece is seen through, for each copy of it', () => {
    const drawn = (clips: number): number => {
      const work = svgWorkOfBatch()
      const before = work.left
      const text = picture(
        `<clipPath id="c"><rect width="99" height="79"/></clipPath><defs><g id="p">${'<line x2="9"/>'.repeat(10)}</g></defs>${'<g stroke="#e2572b" clip-path="url(#c)">'.repeat(clips)}${'<use href="#p"/>'.repeat(7)}${'</g>'.repeat(clips)}`,
      )
      kept(text, work)
      return before - work.left - 2 * Math.ceil(text.length / 8)
    }
    // From 29 clips to 32 the corners of the clips cost a line the same, so one group more is one group's steps more.
    const group = drawn(31) - drawn(30)
    expect(drawn(30) - drawn(29)).toBe(group)
    expect(drawn(32) - drawn(31)).toBe(group + 7 * 10)
  })

  it('are refused past it whole, as any operation of a batch is, and a new batch begins with all of it', () => {
    // Copies of copies: a short text that draws all that one picture may, and is kept with its first parts.
    const copies = Array.from({ length: 30 }, (_, i) => `<g id="a${i + 1}"><use href="#a${i}"/><use href="#a${i}" x="1"/></g>`).join('')
    const full = picture(`<g id="a0"><rect width="9" height="9"/></g>${copies}<use href="#a30" fill="#e2572b"/>`)
    const ops = (count: number) => Array.from({ length: count }, () => ({ op: 'addShape', artSvg: full }))
    let said = ''
    try {
      applyOps(createDocument('Test'), ops(3))
    } catch (error) {
      said = (error as Error).message
    }
    expect(said).toBe(`ops[2] (addShape): ${SVG_SPENT}`)
    expect(Object.keys(applyOps(createDocument('Test'), ops(2)).doc.nodes)).toHaveLength(2)
  })
})
