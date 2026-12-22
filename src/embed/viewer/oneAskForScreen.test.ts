import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { sourcesOf } from '../../testing/imports'

/*
 * The whole screen is asked for in one act of the embed, the press of the last control of a reader's bar
 * (./readerBarActs.ts), and everything else of the embed reads the one place that answers
 * (src/commands/screen.ts): held here over the sources, since a second ask would stand outside a press.
 */
describe('the whole screen in the sources of the embed', () => {
  const files = sourcesOf('src/embed').map((file) => [file, readFileSync(file, 'utf8')] as const)
  const naming = (found: RegExp): string[] => files.filter(([, text]) => found.test(text)).map(([file]) => file)

  it('one file asks for it: the acts of the bar', () => {
    expect(naming(/\baskForScreen\b/)).toEqual(['src/embed/viewer/readerBarActs.ts'])
  })

  it('no file asks the browser for it, or to leave it, by itself', () => {
    expect(naming(/requestFullscreen|exitFullscreen|fullscreenEnabled/i)).toEqual([])
  })

  it('one file reads what has it and hears that it changed, and asks nothing: the turns of the loader, which lay no frame under it', () => {
    expect(naming(/fullscreenElement|fullscreenchange/i)).toEqual(['src/embed/loader/frameTurns.ts'])
  })
})
