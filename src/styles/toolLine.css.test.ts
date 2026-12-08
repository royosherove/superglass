import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/*
 * The height of the status bar's cell, which every part that keeps clear of the cell reads (--statusbar-h): the
 * bar's one line, and in the simple UI (UI-v2) the tool line above the foot line for as long as it stands. Held
 * from the text of the two sheets of the first download; what a window computes is the browser cases'
 * (e2e/lean-build.spec.ts).
 */

const sheet = (name: string): string => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const tokens = sheet('tokens.css')
const shell = sheet('shell.css')

/** Every rule of a sheet that declares `property`: its selector and the value it gives. */
function declares(text: string, property: string): [string, string][] {
  const found: [string, string][] = []
  for (const rule of text.matchAll(/(?:^|[{}])\s*([^{}@]+?)\s*\{([^{}]*)(?=\})/g)) {
    for (const line of rule[2].split(';')) {
      const at = line.indexOf(':')
      if (at > 0 && line.slice(0, at).trim() === property) found.push([rule[1].replace(/\s+/g, ' '), line.slice(at + 1).trim()])
    }
  }
  return found
}

describe('the height of the status bar’s cell', () => {
  it('is the bar’s one line, whose 26 px are written once: the cell’s height reads that line, so in the classic UI it computes to what it was (a guard)', () => {
    expect([declares(tokens, '--footline-h'), declares(tokens, '--statusbar-h'), declares(tokens, '--toolline-h')]).toEqual([[[':root', '26px']], [[':root', 'var(--footline-h)']], [[':root', '40px']]])
    expect(`${tokens}${shell}`.split('26px').length - 1).toBe(1)
  })

  it('grows by the tool line through one rule, written on the root as the strip of open diagrams writes the top’s height: `:root:has(.app--tool-line)`; no other rule of the two sheets gives the cell a height', () => {
    expect(declares(shell, '--statusbar-h')).toEqual([[':root:has(.app--tool-line)', 'calc(var(--footline-h) + var(--toolline-h))']])
    expect(tokens).not.toContain('app--tool-line')
  })

  it('lays the cell’s two rows by the same class, the tool line’s and the foot line’s under it, and puts a part that is alone in the cell into the second: the status bar, until the folder of the simple UI’s lines has come, so that the line’s place stands before the line', () => {
    expect(declares(shell, 'grid-template')).toContainEqual(['.app--tool-line .app__status', 'var(--toolline-h) minmax(0, 1fr) / minmax(0, 1fr)'])
    expect(declares(shell, 'grid-row')).toEqual([['.app--tool-line .app__status > :only-child', '2']])
    // The class is named by those three rules and by no other of the sheet.
    expect(shell.split('app--tool-line').length - 1).toBe(3)
  })

  it('takes the rail’s width from the window through one rule, written on the root as the tool line’s is: `:root:has(.app--no-rail)` gives it 0px, a length, because every reader has it inside a sum; the tokens’ 52 px stand, and no other rule of the two sheets gives the rail a width', () => {
    expect([declares(tokens, '--rail-w'), declares(shell, '--rail-w')]).toEqual([[[':root', '52px']], [[':root:has(.app--no-rail)', '0px']]])
    expect([shell.split('app--no-rail').length - 1, tokens.includes('app--no-rail')]).toEqual([1, false])
  })
})
