import { describe, expect, it } from 'vitest'
import { whatChanged } from '../flags/whatChanged'
import { createDocument, createNode } from '../model/defaults'
import { CANVAS_RUN_WORDS } from '../model/fillRun'
import type { ArchDocument } from '../model/types'
import { describeChanges, MAX_CHANGE_CHARACTERS, MAX_CHANGE_LINES } from './diff'
import { show } from './fields'
import { describeDocument } from './outline'
import { gradient, HIDDEN_MARK, HOSTILE, lineOf, settingsInFile, settingsLine, styled, styledInFile, withSettings, WORDS_ALONE, yard } from './testing/kilnYard'

/**
 * Anything under the word for the corners of a shape and under the three words of a gradient of the canvas, in
 * memory and through a file: nothing throws, no line shows a mark that is obeyed or not shown, and no line
 * shows more of a value than its bound.
 */

const plain = yard()
const laid = gradient(plain)
const CANVAS_WORDS = Object.values(CANVAS_RUN_WORDS)

/** Every line that the outline and the list of what changed say of a pair, either way round, with the flags asked as well. */
function everyLine(before: ArchDocument, now: ArchDocument): string[] {
  whatChanged(before, now)
  whatChanged(now, before)
  return [...describeDocument(now).split('\n'), ...describeChanges(before, now), ...describeChanges(now, before)]
}

/** The versions of a drawing that say a hostile value: under the corners of the kiln and under each word of the canvas, in memory and through a file. */
function versions(value: unknown): ArchDocument[] {
  return [
    styled(plain, 'kiln', 'corner', value),
    styledInFile(plain, 'kiln', 'corner', value),
    ...CANVAS_WORDS.flatMap((word) => [withSettings(laid, { [word]: value }), settingsInFile(laid, { [word]: value })]),
  ]
}

describe('anything under the word of the corners and the words of the gradient of the canvas', () => {
  it.each(HOSTILE)('%s: no line holds a hidden mark, and the outline has as many lines as before', (_what, value) => {
    for (const version of versions(value)) {
      expect(everyLine(plain, version).filter((line) => HIDDEN_MARK.test(line))).toEqual([])
      expect(describeDocument(version).split('\n').length).toBe(describeDocument(plain).split('\n').length)
    }
  })

  it.each(HOSTILE)('%s under a word of the canvas: the line of the settings and the list of what changed say fixed words and no letter of it', (_what, value) => {
    const withEntry = settingsLine(describeDocument(laid))
    const without = withEntry.replace(/, canvas gradient [^,]+/, '')
    for (const word of CANVAS_WORDS) {
      const version = withSettings(laid, { [word]: value })
      // A direction that this build does not know runs downward, as the gradient that was laid does: the canvas draws on.
      const draws = word === CANVAS_RUN_WORDS.direction
      expect(settingsLine(describeDocument(version))).toBe(draws ? withEntry : without)
      expect(describeChanges(laid, version)).toEqual([draws ? WORDS_ALONE : 'the canvas shows no gradient any more'])
    }
  })

  it.each(HOSTILE)('%s under the corners in memory: the entry of the outline is the word and what a shown value is at its bound', (_what, value) => {
    const base = lineOf(describeDocument(plain), 'kiln')
    const entry = lineOf(describeDocument(styled(plain, 'kiln', 'corner', value)), 'kiln').slice(base.length)
    expect(entry).toBe(`, corners ${show(value)}`)
  })

  it('the longest entry of the corners and the longest line of the corners have their count', () => {
    const long = 'k'.repeat(10_000)
    const entry = lineOf(describeDocument(styled(plain, 'kiln', 'corner', long)), 'kiln').slice(lineOf(describeDocument(plain), 'kiln').length)
    expect(entry.length).toBe(', corners '.length + 63)
    const [line] = describeChanges(plain, styled(plain, 'kiln', 'corner', long))
    expect(line.length).toBe('changed the corners of kiln "Kiln" to '.length + 63)
    expect(line.length).toBeLessThan(MAX_CHANGE_CHARACTERS / MAX_CHANGE_LINES)
  })

  it('the longest line of the canvas has its count', () => {
    const lines = [...describeChanges(plain, laid), ...describeChanges(laid, gradient(plain, { from: '#000000', to: '#ffffff', direction: 'right' })), ...describeChanges(laid, plain), ...describeChanges(laid, withSettings(laid, { backgroundDirection: 'down' }))]
    expect(Math.max(...lines.map((line) => line.length))).toBe(WORDS_ALONE.length)
    expect(settingsLine(describeDocument(laid)).length - settingsLine(describeDocument(plain).replace(plain.settings.background, laid.settings.background)).length).toBe(', canvas gradient #204060 into #e0c080 downward'.length)
  })

  it(
    '20,000 shapes whose corners are cut: the list of what changed is one line, and the outline grows by one entry a shape',
    () => {
      const many = createDocument('Many')
      const layerId = many.layers[0].id
      for (let at = 0; at < 20_000; at++) many.nodes[`s${at}`] = createNode({ id: `s${at}`, kind: 'box', layerId, label: `S${at}` })
      const all = Object.keys(many.nodes)
      const cutAll = structuredClone(many)
      for (const id of all) cutAll.nodes[id].style.corner = 'cut'
      const lines = describeChanges(many, cutAll)
      expect(lines).toEqual(['changed the corners of 20000 shapes to cut'])
      expect(lines.length).toBeLessThanOrEqual(MAX_CHANGE_LINES)
      expect(lines.join('\n').length).toBeLessThanOrEqual(MAX_CHANGE_CHARACTERS)
      expect(describeDocument(cutAll).length - describeDocument(many).length).toBe(all.length * ', corners cut'.length)
      expect(whatChanged(many, cutAll).length).toBe(all.length)
    },
    120_000,
  )
})
