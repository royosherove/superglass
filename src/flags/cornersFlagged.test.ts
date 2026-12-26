import { describe, expect, it } from 'vitest'
import { cut, styled, yard, yardWithInside } from '../api/testing/kilnYard'
import type { ArchDocument } from '../model/types'
import { whatChanged } from './whatChanged'

/** The flag of a shape whose corners were cut or rounded: the word of its file is read to the letter, a colour in either case. */

const plain = yard()
const flags = (before: ArchDocument, now: ArchDocument) => whatChanged(before, now).map(({ kind, id, which }) => [kind, id, which])

describe('the flag of a shape whose corners changed', () => {
  it('stands where the corners were cut, and where they are round again', () => {
    expect(flags(plain, cut(plain, 'kiln'))).toEqual([['shape', 'kiln', ['restyled']]])
    expect(flags(cut(plain, 'kiln'), plain)).toEqual([['shape', 'kiln', ['restyled']]])
  })

  it('stands where the word changed in a capital alone, which rounds the corners', () => {
    expect(flags(cut(plain, 'kiln'), styled(plain, 'kiln', 'corner', 'Cut'))).toEqual([['shape', 'kiln', ['restyled']]])
  })

  it('stands on a shape of a diagram inside', () => {
    const inside = yardWithInside()
    expect(flags(inside, cut(inside, 'brick')).map(([kind, id, which]) => [kind, id, which])).toEqual([['shape', 'brick', ['restyled']]])
  })

  it('asks nothing of a style that is no style in a drawing built in memory', () => {
    const bare = (doc: ArchDocument): ArchDocument => ({ ...doc, nodes: { ...doc.nodes, kiln: { ...doc.nodes.kiln, style: null as never } } })
    expect(flags(bare(plain), bare(plain))).toEqual([])
  })

  it('does not stand where a fill changed in its capitals alone', () => {
    expect(flags(styled(plain, 'kiln', 'fill', '#aabbcc'), styled(plain, 'kiln', 'fill', '#AABBCC'))).toEqual([])
  })
})
