import { describe, expect, it } from 'vitest'
import { FORMS_READ } from '../../drop/words'
import { splitDefs } from '../meta'
import { listed } from '../palette/testkit'
import { customCommands } from './custom'

describe('“My shapes…” in the list of commands', () => {
  const commands = splitDefs(customCommands())

  it.each(['my shapes', 'pack', 'packs', 'icon pack', 'my icons', 'icon', 'icons', 'import'])('is found by “%s”, as a person asks for a pack of icons', (typed) => {
    expect(listed(commands, typed).map((row) => row.command.id)).toContain('insert.myShapes')
  })
})

describe('the command that adds a file of any kind, in the list of commands', () => {
  const commands = splitDefs(customCommands())

  it.each(FORMS_READ)('is found by “%s”, a form of 3D model that is read', (form) => {
    expect(listed(commands, form.toLowerCase()).map((row) => row.command.id)).toContain('insert.file')
  })
})
