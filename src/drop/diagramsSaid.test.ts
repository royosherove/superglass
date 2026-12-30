import { describe, expect, it } from 'vitest'
import { diagramsOpenedWords } from './diagramsSaid'
import type { DiagramsOpened } from './diagramsSaid'

const NOTHING: DiagramsOpened = { opened: 0, notes: [], refused: [], already: [], runs: [], left: [], noTab: 0, full: 'Every tab is taken: close one first', stopped: 0 }
const says = (drop: Partial<DiagramsOpened>) => diagramsOpenedWords({ ...NOTHING, ...drop })
const names = (count: number): string[] => Array.from({ length: count }, (_, n) => `${n + 1}.json`)

describe('the one message of a drop of several diagrams', () => {
  it('says how many were opened, and nothing more where that is all', () => {
    expect(says({ opened: 5 })).toEqual({ message: 'Opened 5 diagrams, each in a tab of its own.', tone: 'success' })
  })

  it('names three of the files that could not be opened with the reason, and counts the others', () => {
    const refused = names(5).map((name) => `“${name}” is empty.`)
    expect(says({ opened: 1, refused })).toEqual({ message: 'Opened 1 diagram. “1.json” is empty. “2.json” is empty. “3.json” is empty. 2 more files could not be opened.', tone: 'error' })
  })

  it('says the whole sentence of the one file that lost something, after what was not opened', () => {
    const notes = [{ file: '1.json', said: 'Opened “1.json”. 1 problem was repaired.' }]
    expect(says({ opened: 2, notes })).toEqual({ message: 'Opened 2 diagrams, each in a tab of its own. Opened “1.json”. 1 problem was repaired.', tone: 'info' })
    expect(says({ opened: 2, notes, refused: ['“2.json” is empty.'] }).message).toBe('Opened 2 diagrams, each in a tab of its own. “2.json” is empty. Opened “1.json”. 1 problem was repaired.')
  })

  it('names several files that lost something, with how to read what: a thing to read, no error', () => {
    const notes = names(4).map((file) => ({ file, said: `Opened “${file}”. 1 problem was repaired.` }))
    expect(says({ opened: 4, notes })).toEqual({
      message: 'Opened 4 diagrams, each in a tab of its own. “1.json”, “2.json”, “3.json” and 1 more were repaired or have something left out: open one by itself to read what.',
      tone: 'info',
    })
  })

  it('says how many found no free tab with what to do, in the words of the tabs', () => {
    expect(says({ opened: 2, noTab: 1 })).toEqual({ message: 'Opened 2 diagrams, each in a tab of its own. 1 diagram file was not opened. Every tab is taken: close one first.', tone: 'error' })
  })

  it('counts the files that were left out past the first three', () => {
    expect(says({ opened: 2, left: names(10) }).message).toBe(
      'Opened 2 diagrams, each in a tab of its own. “1.json”, “2.json”, “3.json” and 7 more were left out: beside a diagram only diagrams are opened.',
    )
  })

  it('says a name that a stranger chose on one line, cut', () => {
    const { message } = says({ opened: 2, left: [`${'n'.repeat(300)}\n.png`] })
    expect(message.length).toBeLessThan(170)
    expect(message).not.toContain('\n')
  })
})
