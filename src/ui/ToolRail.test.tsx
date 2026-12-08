// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { FIND_A_COMMAND, helpCommands } from '../commands/defs/help'
import { splitDefs } from '../commands/meta'
import { getCommand, registerCommands } from '../commands/registry'
import { ToolRail } from './ToolRail'

/** The rail's own buttons as a person and a screen reader meet them; its families and doors have tests of their own in ./rail. */

let host: HTMLDivElement
let root: Root

beforeAll(() => registerCommands(splitDefs(helpCommands())))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<ToolRail />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the tool rail', () => {
  it('names the button that opens the list of commands by its command’s title', () => {
    // A lesson rings this button and calls it by that title (src/tutorials/lessons/drawing.ts).
    expect(host.querySelector('[data-rail="palette"]')?.getAttribute('aria-label')).toBe(getCommand(FIND_A_COMMAND)!.title)
  })
})
