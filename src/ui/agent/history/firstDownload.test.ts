import { describe, expect, it } from 'vitest'
import { importsOf, loadedWith } from '../../../testing/imports'

/**
 * The chat history and the app's first download: its doors and its mount are there from the start; what is seen
 * only after asking (the dialog's body, the history's store, the list, its style sheet) is a chunk of its own.
 * Held from the text of the imports.
 */

const LATER = ['src/ui/agent/history/ChatHistoryBody.tsx', 'src/ui/agent/history/history.ts', 'src/ui/agent/history/historyStore.ts', 'src/ui/agent/history/list.ts']

describe('what of the chat history loads with the app', () => {
  it.each(['src/commands/defs/agent.ts', 'src/ui/agent/AgentHeader.tsx', 'src/ui/agent/store.ts'])('%s (a door, or the chat’s store) brings neither the dialog’s body nor the history’s store', (first) => {
    const { files, others } = loadedWith(first)
    for (const file of LATER) expect(files, file).not.toContain(file)
    expect([...others.keys()], 'the sheet').not.toContain('src/ui/agent/history/history.css')
  })

  it('the door asks nothing of the chat: it names the interface’s store alone', () => {
    expect(importsOf('src/ui/agent/history/open.ts').map((line) => line.from)).toEqual(['../../../store/uiStore'])
  })

  it('the dialog’s mount takes its body by `import()` alone: what it names is React, the interface’s store, the kit and the door', () => {
    const named = importsOf('src/ui/agent/history/ChatHistoryDialog.tsx').filter((line) => line.runs && line.takes !== '')
    expect(named.map((line) => line.from)).toEqual(['react', '../../../store/uiStore', '../../kit', './open'])
    expect(importsOf('src/ui/agent/history/ChatHistoryDialog.tsx').filter((line) => line.takes === '').map((line) => line.from)).toEqual(['./ChatHistoryBody'])
  })
})
