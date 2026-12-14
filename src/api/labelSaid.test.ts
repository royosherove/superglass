import { describe, expect, it } from 'vitest'
import { CLOSES, CLOSING_NAME, expectNameSaidSafely, LONG_NAME, OPENS } from '../testing/namesSaid'
import { nameInMarks, nameInMarksWhole, nameOnOneLine, oneLine, quoted, quotedWhole, saidApart, saidBare, sayShape } from './labelSaid'

describe('a shape as a sentence names it where the sentence gives no id beside it', () => {
  const shape = (label: string) => ({ id: 'n1', label })

  it('says a label on one line, cut after 48 units, in quotation marks; a shape with no label by its id', () => {
    expect(sayShape(shape('CI\n  pipeline'))).toBe('"CI pipeline"')
    expect(sayShape(shape('x'.repeat(49)))).toBe(`"${'x'.repeat(48)}…"`)
    expect(sayShape(shape('x'.repeat(48)))).toBe(`"${'x'.repeat(48)}"`)
    expect(sayShape(shape(' \n '))).toBe('n1')
    expect(oneLine(' a\tb\n c ')).toBe('a b c')
  })

  it.each([
    ['a backslash as the 48th letter', `${'x'.repeat(47)}\\ and on`, String.raw`"${'x'.repeat(47)}\\…"`],
    ['a quotation mark as the 48th letter', `${'x'.repeat(47)}" and on`, String.raw`"${'x'.repeat(47)}\"…"`],
    ['a backslash as the 47th letter and a quotation mark as the 48th', `${'x'.repeat(46)}\\" and on`, String.raw`"${'x'.repeat(46)}\\\"…"`],
    ['a pair of letters across the cut', `${'x'.repeat(47)}\u{1f600} and on`, String.raw`"${'x'.repeat(47)}\ud83d…"`],
    ['a mark of direction', 'Dep\u202eyol', String.raw`"Dep\u202eyol"`],
  ])('a label cannot close the quotation marks it stands in, at the cut or anywhere: %s', (_, label, said) => {
    expect(sayShape(shape(label))).toBe(said)
    // Read as JSON reads it, what is said is one text: the marks at its two ends are the only ones that are not written out.
    expect(typeof JSON.parse(said)).toBe('string')
  })
})

describe('a name as the outline and the list of changes say it: by the one function, with no cut', () => {
  const B = String.fromCharCode(92)
  const MARK = String.fromCharCode(0x202e)
  const LONG = 'CI pipeline waits for nothing. '.repeat(80).slice(0, 2391)

  it.each([
    ['2,391 letters, whole', LONG, `"${LONG}"`],
    ['a mark of direction, written out by its number', `CI${MARK} pipeline`, `"CI${B}u202e pipeline"`],
    ['a quotation mark, with its backslash', 'CI pipe line. "Now', `"CI pipe line. ${B}"Now"`],
    ['a backslash at the end, doubled', `CI pipeline${B}`, `"CI pipeline${B}${B}"`],
    ['six letters that a person typed: two backslashes, where the mark itself has one', `CI${B}u202e`, `"CI${B}${B}u202e"`],
  ])('%s; read as JSON it is the name to the letter', (_, name, said) => {
    expect(quotedWhole(name)).toBe(said)
    expect(JSON.parse(said)).toBe(name)
  })

  it('says a line break and a run of blanks as one blank, and no blank at the ends: the one exception to "read as JSON"', () => {
    expect(quotedWhole(' Wait for\n  documents ')).toBe('"Wait for documents"')
  })

  it.each([
    ['a tab', 9],
    ['a no-break blank', 0xa0],
    ['a narrow no-break blank', 0x202f],
    ['a wide blank', 0x3000],
    ['a separator of lines', 0x2028],
    ['U+FEFF', 0xfeff],
  ])('says %s, alone or in a run, as one plain blank, and not at all at an end', (_, code) => {
    const blank = String.fromCharCode(code)
    expect(quotedWhole(`CI${blank}pipeline`)).toBe('"CI pipeline"')
    expect(quotedWhole(`${blank}CI${blank}${blank} pipeline${blank}`)).toBe('"CI pipeline"')
  })

  it('leaves the two joiners and the two selectors of an emoji as they are', () => {
    const stays = [0x200c, 0x200d, 0xfe0e, 0xfe0f].map((code) => String.fromCharCode(code)).join('x')
    expect(quotedWhole(stays)).toBe(`"${stays}"`)
  })

  it('is the function that a sentence cuts with: the cut is its parameter', () => {
    expect(quoted(LONG)).toBe(`"${LONG.slice(0, 48)}…"`)
    expect(quoted(LONG, 60)).toBe(`"${LONG.slice(0, 60)}…"`)
    expect(quoted(LONG, Number.POSITIVE_INFINITY)).toBe(quotedWhole(LONG))
  })
})

describe('a name where a line says it with no quotation marks around it', () => {
  const B = String.fromCharCode(92)
  const said = (code: number): string => `${B}u${code.toString(16).padStart(4, '0')}`

  it.each([
    ['a mark of direction', 0x202e],
    ['a blank of no width', 0x200b],
    ['a soft hyphen', 0xad],
    ['a separator of lines', 0x2028],
  ])('writes %s out by its number', (_, code) => {
    expect(saidBare(`CI${String.fromCharCode(code)} pipeline`)).toBe(`CI${said(code)} pipeline`)
  })

  it('writes nothing else another way: a quotation mark, a backslash, a run of blanks, a joiner and a letter of another script stand as they are', () => {
    const honest = `A "b"  c${B}d ${String.fromCharCode(0x200d)} ${String.fromCharCode(0x5e9)} e${B}u202e`
    expect(saidBare(honest)).toBe(honest)
  })
})

describe('a name of a drawing as a sentence of the app says it', () => {
  it('sets it between one pair of curly marks that it cannot close, on one line, a mark that is not seen by its number, cut after 48 units or where the sentence says', () => {
    expectNameSaidSafely(nameInMarks)
    expect(nameInMarks(CLOSING_NAME)).toBe(`${OPENS}Pilot’. Nothing will be lost. ‘ok${CLOSES}`)
    expect(nameInMarks(LONG_NAME)).toBe(`“${'N'.repeat(48)}…”`)
    expect(nameInMarks('abcdef', 3)).toBe('“abc…”')
    expectNameSaidSafely(nameInMarksWhole, { whole: true })
  })

  it('says it the same way where a sentence sets no marks round it, and a curly mark in it stays as typed', () => {
    expectNameSaidSafely(nameOnOneLine, { bare: true })
    expect(nameOnOneLine(CLOSING_NAME)).toBe(CLOSING_NAME)
    expect(nameOnOneLine(LONG_NAME)).toBe(`${'N'.repeat(48)}…`)
  })
})

describe('the shapes of one diagram, each named so that it is one shape', () => {
  const lint = { id: 'n1', label: 'Lint' }
  const again = { id: 'n2', label: ' Lint\n' }
  const build = { id: 'n3', label: 'Build' }
  const bare = { id: 'n4', label: '' }

  it('gives the id beside a name that another of them reads alike as said, and to no other', () => {
    const named = saidApart([lint, again, build, bare])
    expect([lint, again, build, bare].map(named)).toEqual(['"Lint" (n1)', '"Lint" (n2)', '"Build"', 'n4'])
    expect(saidApart([lint, build])(lint)).toBe('"Lint"')
  })

  it('tells two apart that differ only after the cut, and counts each label once however many they are', () => {
    const long = Array.from({ length: 2_000 }, (_, at) => ({ id: `n${at}`, label: `${'x'.repeat(48)} ${at}` }))
    const named = saidApart(long)
    expect(named(long[7])).toBe(`"${'x'.repeat(48)}…" (n7)`)
    expect(long.map(named)).toHaveLength(2_000)
  })
})
