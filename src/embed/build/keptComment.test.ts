import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { NAME } from '../../name.mjs'
import { marks } from '../block/blockTestkit'
import { keptComment, licenceInShort, type WhoseItIs } from './keptComment.ts'
import { notForHandingOut } from './stageText.ts'
import { NOTICES_FILE } from './viewerNotices.ts'

const MADE_UP: WhoseItIs = { name: 'Glasswork', version: '7.1.3', licence: 'MIT License, Copyright (c) 2031 The Glasswork makers', notices: 'glass.notices.txt' }
const [STAR, SLASH, LESS] = [marks(0x2a), marks(0x2f), marks(0x3c)]

describe('the comment at the head of the file of the viewer', () => {
  it('is one comment that a minifier keeps, with the name, the version, the licence and the notices file in it', () => {
    const comment = keptComment(MADE_UP)
    expect(comment).toBe(`${SLASH}${STAR}! Glasswork 7.1.3 | MIT License, Copyright (c) 2031 The Glasswork makers | The licences of what is inside: glass.notices.txt, beside this file. ${STAR}${SLASH}\n`)
    expect(comment).toHaveLength(149)
    expect([comment.split(`${SLASH}${STAR}`).length - 1, comment.split(`${STAR}${SLASH}`).length - 1]).toEqual([1, 1])
    expect(comment).toMatch(/^[\x20-\x7e]+\n$/)
  })

  it.each([
    ['the end of a comment', `${STAR}${SLASH}`],
    ['a line break', marks(0x0a)],
    ['a line break', marks(0x0d)],
    ['a letter that is not plain ASCII', marks(0xa9)],
    ['a letter that is not plain ASCII', marks(0x2028)],
    ['the end of a script element', `${LESS}${SLASH}ScRiPt`],
    ['an address or a folder', `opt${SLASH}glass`],
    ['an address or a folder', marks(0x5c)],
  ])('stops at a value that holds %s, in each of the four places', (what, hostile) => {
    for (const place of Object.keys(MADE_UP) as (keyof WhoseItIs)[]) {
      expect(() => keptComment({ ...MADE_UP, [place]: `${MADE_UP[place]}${hostile}` }), place).toThrow(new RegExp(`^The comment at the head of the file cannot say the ${place}: it holds .*${what}`))
    }
  })

  it('stops at a value that says nothing and at a comment of more than 400 letters', () => {
    expect(() => keptComment({ ...MADE_UP, version: ' ' })).toThrow('cannot say the version: it is empty.')
    const most = 400 - keptComment(MADE_UP).length
    expect(keptComment({ ...MADE_UP, name: `Glasswork${'k'.repeat(most)}` })).toHaveLength(400)
    expect(() => keptComment({ ...MADE_UP, name: `Glasswork${'k'.repeat(most + 1)}` })).toThrow('The comment at the head of the file is 401 letters long, over its 400.')
  })

  it('is made of the name, the version and the licence file of the app without a stop', () => {
    const read = (file: string): string => readFileSync(new URL(`../../../${file}`, import.meta.url), 'utf8')
    const whose = { name: NAME.display, version: JSON.parse(read('package.json')).version as string, licence: licenceInShort(read('LICENSE')), notices: NOTICES_FILE }
    expect(whose.licence).toMatch(/^MIT License, Copyright \(c\) \d{4} \S/)
    const comment = keptComment(whose)
    for (const value of Object.values(whose)) expect(comment).toContain(value)
    expect(comment.length).toBeLessThan(200)
  })

  it('leaves a file that begins with it one to hand out', () => {
    expect(notForHandingOut(`${keptComment(MADE_UP)}(function(){})();\n`, '/opt/built-here')).toEqual([])
  })
})

describe('the licence of the app in short', () => {
  const LICENCE = ['Glass Licence', '', 'Copyright (c) 2031 The Glasswork makers', '', 'Permission is given to everyone.', 'Copyright (c) 1999 Someone before'].join('\n')

  it('is the first line of the licence file with its first copyright line, as the file has them', () => {
    expect(licenceInShort(LICENCE)).toBe('Glass Licence, Copyright (c) 2031 The Glasswork makers')
    expect(licenceInShort(LICENCE.replaceAll('\n', '\r\n'))).toBe('Glass Licence, Copyright (c) 2031 The Glasswork makers')
  })

  it('stops at a licence file without a copyright line', () => {
    expect(() => licenceInShort('Glass Licence\n\nPermission is given to everyone.')).toThrow('The licence file has no line that begins with Copyright.')
  })
})
