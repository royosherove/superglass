import { afterEach, describe, expect, it } from 'vitest'
import { commandDefs } from '../../commands/defs'
import { START } from '../../samples/browser/catalog'
import { useUI } from '../../store/uiStore'
import { PATTERNS_COMMAND, patternCommands } from './commands'
import { useGallery } from './store'
import { START_FROM_PATTERN } from './words'

afterEach(() => {
  useUI.setState({ dialog: null, appMode: 'factory' })
  useGallery.setState({ tab: START, asked: null })
})

describe('“Start from a pattern…”', () => {
  it('is one command of File, with no chord', () => {
    expect(patternCommands().map((def) => [def.id, def.title, def.group, def.keys])).toEqual([[PATTERNS_COMMAND, START_FROM_PATTERN, 'File', undefined]])
  })

  it('opens the Examples dialog with Patterns in front', () => {
    void patternCommands()[0].run()
    expect([useUI.getState().dialog, useGallery.getState().tab]).toEqual(['examples', 'patterns'])
  })

  it.each(['pattern', 'template', 'gallery', 'questions', 'starter', 'reference factory', 'start from', 'industry', 'size', 'parameters', 'new', 'wizard', 'generate', 'blueprint'])('is found by “%s”', (typed) => {
    const [def] = patternCommands()
    expect(`${def.title} ${def.keywords}`.toLowerCase()).toContain(typed)
  })

  it.each(['factory', 'basic'] as const)('is in the app’s list in %s, above the extensions’ block', (appMode) => {
    useUI.setState({ appMode })
    const ids = commandDefs().map((def) => def.id)
    expect(ids.filter((id) => id === PATTERNS_COMMAND)).toEqual([PATTERNS_COMMAND])
    const extensions = ids.indexOf('extend.manage')
    if (extensions >= 0) expect(ids.indexOf(PATTERNS_COMMAND)).toBeLessThan(extensions)
  })
})
