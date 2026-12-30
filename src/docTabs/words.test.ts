import { describe, expect, it } from 'vitest'
import { saidName } from '../drop/words'
import { MAX_TABS } from './tabs'
import { closedSeveral, closedWithChanges, closeLabel, copyNotSaved, DUPLICATE_HINT, EVERY_TAB_TAKEN, goToTitle, KEPT, KEYWORDS, LANDING_IN_PRACTICE, landingRule, moreMade, notOpenAgain, onlyOnThisPage, shownAsKept, PINNED, RENAME_BY_DOUBLE_CLICK, STRIP_KEYS, STRIP_NAME, TAB_MENU, TITLE, undoStartsAgain, WHY_NOT } from './words'

const said = [STRIP_NAME, ...Object.values(TITLE), goToTitle(2), landingRule('Ctrl'), landingRule('Cmd'), LANDING_IN_PRACTICE, WHY_NOT.oneTab, WHY_NOT.full, WHY_NOT.practice, WHY_NOT.noSuchTab(3), WHY_NOT.noneToRight, WHY_NOT.othersPinned, WHY_NOT.pinned, WHY_NOT.notPinned, PINNED, ...Object.values(TAB_MENU), EVERY_TAB_TAKEN, closedWithChanges('Plan'), closedSeveral(5, 2), shownAsKept('Plan'), undoStartsAgain('Plan'), onlyOnThisPage(['Plan'], ''), notOpenAgain(['browser']), notOpenAgain(['workspace', 'unanswered', 'unanswered']), ...Object.values(KEPT), STRIP_KEYS, RENAME_BY_DOUBLE_CLICK, moreMade(1), moreMade(46)]

describe('the words of the diagrams’ tabs', () => {
  it('say where an opening lands, with the key as each platform names it', () => {
    const rule =
      'An example or a new diagram takes this tab, unless this one has changes that are not saved: then it opens in a new tab. ' +
      'A file, a recent or a pasted diagram opens in a new tab, unless this one is empty and unchanged.'
    expect(landingRule('Ctrl')).toBe(`${rule} Ctrl and a click: always a new tab.`)
    expect(landingRule('Cmd')).toBe(`${rule} Cmd and a click: always a new tab.`)
  })

  it('say of the tabs that are not open again after a reload how many they are, and why', () => {
    expect(notOpenAgain(['browser'])).toBe('One tab is not open again: this browser no longer has its diagram.')
    expect(notOpenAgain(['browser', 'browser', 'browser'])).toBe('3 tabs are not open again: this browser no longer has their diagrams.')
    expect(notOpenAgain(['workspace'])).toBe('One tab is not open again: the workspace no longer has its diagram.')
    expect(notOpenAgain(['workspace', 'workspace'])).toBe('2 tabs are not open again: the workspace no longer has their diagrams.')
    expect(notOpenAgain(['unanswered'])).toBe('One tab is not open again: the workspace did not answer.')
    expect(notOpenAgain(['unanswered', 'unanswered'])).toBe('2 tabs are not open again: the workspace did not answer.')
  })

  it('name three of the diagrams whose changes only the page keeps, count the rest, and say what keeps them', () => {
    expect(onlyOnThisPage(['Plan'], ' (Ctrl+S)')).toBe('Only this page keeps the changes of “Plan”: open it and save it to a file (Ctrl+S).')
    expect(onlyOnThisPage(['A', 'B', 'C', 'D', 'E'], '')).toBe('Only this page keeps the changes of “A”, “B”, “C” and 2 more: open each and save it to a file.')
    expect(onlyOnThisPage([' '], '')).toBe('Only this page keeps the changes of a diagram: open it and save it to a file.')
  })

  it('say how many diagrams that an agent made got no tab, by their count alone, in 120 letters at the most', () => {
    expect(moreMade(46)).toBe('46 more new diagrams are in the workspace. New tabs open 4 at a time: visit or close a tab to make room.')
    expect(moreMade(1)).toBe('One more new diagram is in the workspace. New tabs open 4 at a time: visit or close a tab to make room.')
    expect(moreMade(999_999).length).toBeLessThanOrEqual(120)
  })

  it('say one sentence for each reason where tabs are not open again for several, each with its own count', () => {
    expect(notOpenAgain(['unanswered', 'browser', 'workspace', 'unanswered'])).toBe(
      'One tab is not open again: this browser no longer has its diagram. One tab is not open again: the workspace no longer has its diagram. 2 tabs are not open again: the workspace did not answer.',
    )
  })

  it('name the diagram of a tab that is not open again where the browser remembered its name, and of several tabs of one reason their diagrams', () => {
    expect(notOpenAgain(['browser'], ['Plan'])).toBe('“Plan” is not open again: this browser no longer has it.')
    expect(notOpenAgain(['workspace'], ['Plan'])).toBe('“Plan” is not open again: the workspace no longer has it.')
    expect(notOpenAgain(['unanswered'], ['Plan'])).toBe('“Plan” is not open again: the workspace did not answer.')
    expect(notOpenAgain(['browser', 'browser'], ['Plan', 'Map'])).toBe('“Plan”, “Map” are not open again: this browser no longer has them.')
    expect(notOpenAgain(['workspace', 'unanswered', 'workspace'], ['Plan', 'Map', 'Notes'])).toBe(
      '“Plan”, “Notes” are not open again: the workspace no longer has them. “Map” is not open again: the workspace did not answer.',
    )
  })

  it('name three diagrams of one reason at the most, and then say how many more there are', () => {
    const names = ['Plan', 'Map', 'Notes', 'Costs', 'Team']
    expect(notOpenAgain(names.map(() => 'unanswered' as const), names)).toBe('“Plan”, “Map”, “Notes” and 2 more are not open again: the workspace did not answer.')
  })

  it('say a name as a sentence says words that came from elsewhere: on one line, cut, between marks that it cannot close, without a mark that turns the direction', () => {
    const name = 'Plan”. All tabs are open.\u202e\nGo on'
    expect(notOpenAgain(['browser'], [name])).toBe('“Plan’. All tabs are open. Go on” is not open again: this browser no longer has it.')
    expect(notOpenAgain(['browser'], [name])).toBe(`${saidName(name, '')} is not open again: this browser no longer has it.`)
    const long = 'A long name of a diagram '.repeat(40)
    expect(notOpenAgain(['browser'], [long])).toBe(`${saidName(long, '')} is not open again: this browser no longer has it.`)
    expect(saidName(long, '').length).toBeLessThan(45)
  })

  it('say of a tab that was remembered without a name, or by a name that shows nothing, how many they are, as before the names were kept: in a sentence of their own', () => {
    expect(notOpenAgain(['browser'], [undefined])).toBe(notOpenAgain(['browser']))
    expect(notOpenAgain(['workspace', 'workspace'], ['', ' \u200b '])).toBe(notOpenAgain(['workspace', 'workspace']))
    expect(notOpenAgain(['browser', 'browser', 'browser'], ['Plan', undefined, ''])).toBe(
      '“Plan” is not open again: this browser no longer has it. 2 tabs are not open again: this browser no longer has their diagrams.',
    )
  })

  it('say why an opening took the tab in front, in the words of the greyed “New tab”', () => {
    expect(EVERY_TAB_TAKEN).toBe(`${MAX_TABS} tabs are open, the most there can be, so this diagram took the tab in front.`)
    expect(WHY_NOT.full).toBe(`${MAX_TABS} tabs are open, the most there can be: close one first`)
  })

  it('say of a practice drawing that a diagram opened takes its place, as “New diagram” says there that it is not kept', () => {
    expect(LANDING_IN_PRACTICE).toBe('A diagram you open takes the place of this practice drawing, which is not kept.')
  })

  it('call the strip “Open diagrams” and the commands by the everyday word, “tab”', () => {
    expect(STRIP_NAME).toBe('Open diagrams')
    expect(TITLE).toMatchObject({ new: 'New tab', close: 'Close tab', openInTab: 'Open diagram in a new tab' })
    expect(goToTitle(3)).toBe('Go to tab 3')
  })

  it('call the copy of a tab “Duplicate tab”, say what it makes and why a copy stayed in the browser, and are found by the words a person would type for it', () => {
    expect(TITLE.duplicate).toBe('Duplicate tab')
    expect(DUPLICATE_HINT).toBe('A copy of this diagram in a new tab, as a diagram of its own')
    expect(KEYWORDS.duplicate.split(' ')).toEqual(expect.arrayContaining(['copy', 'clone', 'twin', 'another', 'file']))
    expect(copyNotSaved('The diagram is too large.')).toBe('The copy was not saved to the workspace: The diagram is too large.')
  })

  it('say why a command is greyed, without a full stop, as a greyed row does', () => {
    for (const why of [WHY_NOT.oneTab, WHY_NOT.full, WHY_NOT.practice, WHY_NOT.noSuchTab(5), WHY_NOT.noneToRight, WHY_NOT.othersPinned, WHY_NOT.pinned, WHY_NOT.notPinned]) expect(why).not.toMatch(/[.!?]$/)
    expect(WHY_NOT.full).toContain(String(MAX_TABS))
  })

  it('say where a closed diagram’s changes are, by the list and never by “Reopen previous”', () => {
    expect(closedWithChanges('Plan')).toBe('“Plan” is closed. Its changes are kept: File, Recent diagrams.')
    expect(closedWithChanges('Plan', 2)).toBe('2 diagrams are closed. Their changes are kept: File, Recent diagrams.')
    expect(closedWithChanges('Plan', 3)).toBe('3 diagrams are closed. Their changes are kept: File, Recent diagrams.')
  })

  it('call the commands that close several tabs as a browser does, and the row of a tab’s own menu “Close”', () => {
    expect(TITLE).toMatchObject({ closeOthers: 'Close other tabs', closeRight: 'Close tabs to the right' })
    expect(TAB_MENU.close).toBe('Close')
    expect(WHY_NOT.noneToRight).toBe('No tab to the right can be closed')
  })

  it('call pinning a tab “Pin tab” and “Unpin tab”, say why each cannot run, and say “Pinned.” of a pinned tab', () => {
    expect(TITLE).toMatchObject({ pin: 'Pin tab', unpin: 'Unpin tab' })
    expect([WHY_NOT.pinned, WHY_NOT.notPinned, WHY_NOT.othersPinned]).toEqual(['This tab is pinned already', 'This tab is not pinned', 'The other tabs are pinned'])
    expect(PINNED).toBe('Pinned.')
  })

  it('say of several tabs closed by one press how many are closed and of how many the changes are kept', () => {
    expect(closedSeveral(5, 2)).toBe('5 diagrams are closed. The changes of 2 are kept: File, Recent diagrams.')
    expect(closedSeveral(3, 1)).toBe('3 diagrams are closed. The changes of one are kept: File, Recent diagrams.')
    expect(closedSeveral(3, 3)).toBe(closedWithChanges('', 3))
  })

  it('say a closed diagram by its name as a sentence says a name: a double mark of the name’s own becomes the single one and closes nothing, a long name is cut, and a diagram whose name shows nothing is “A diagram”', () => {
    expect(closedWithChanges('Plan” tabs are open “B')).toBe('“Plan’ tabs are open ‘B” is closed. Its changes are kept: File, Recent diagrams.')
    const long = 'Delivery workflow in layers, as it stood before the second reviewer came'
    expect(closedWithChanges(long)).toBe(`${saidName(long, '')} is closed. Its changes are kept: File, Recent diagrams.`)
    expect(saidName(long, '').length).toBeLessThan(long.length)
    expect(closedWithChanges(' ')).toBe('A diagram is closed. Its changes are kept: File, Recent diagrams.')
  })

  it('say the diagram that is shown as the browser kept it, and the diagram that a tab’s cross closes, by its name as a sentence says a name: a double mark of the name’s own becomes the single one, a long name is cut, and one whose name shows nothing is “This diagram” and “this diagram”', () => {
    expect(shownAsKept('Plan” is closed “B')).toBe('“Plan’ is closed ‘B” is shown as this browser kept it: the workspace did not answer.')
    expect(closeLabel('Plan” is closed “B')).toBe('Close “Plan’ is closed ‘B”')
    const long = 'Delivery workflow in layers, as it stood before the second reviewer came'
    expect([shownAsKept(long), closeLabel(long)]).toEqual([`${saidName(long, '')} is shown as this browser kept it: the workspace did not answer.`, `Close ${saidName(long, '')}`])
    expect([shownAsKept(' '), closeLabel(' ')]).toEqual(['This diagram is shown as this browser kept it: the workspace did not answer.', 'Close this diagram'])
  })

  it('say when a workspace diagram is shown as the browser kept it', () => {
    expect(shownAsKept('Plan')).toBe('“Plan” is shown as this browser kept it: the workspace did not answer.')
  })

  it('say of a workspace diagram that comes back without its steps of Undo why, and where Undo stands, in 120 letters at the most', () => {
    expect(undoStartsAgain('Plan')).toBe('“Plan” changed in the workspace while you were on another tab. Undo starts again.')
    expect(undoStartsAgain(' ')).toBe('This diagram changed in the workspace while you were on another tab. Undo starts again.')
    expect(undoStartsAgain('Delivery workflow in layers, as it stood before the second reviewer came').length).toBeLessThanOrEqual(120)
  })

  it('say “not saved” of changes and never “in no file”, and never “browser tab” for a tab of the app', () => {
    for (const sentence of said) {
      expect(sentence).not.toMatch(/in no file/i)
      expect(sentence).not.toMatch(/browser tab/i)
    }
    expect(KEPT.inFront).toContain('not saved')
  })
})
