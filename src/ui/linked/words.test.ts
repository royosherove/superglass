import { describe, expect, it } from 'vitest'
import { LINK_ADDRESS_SAYS } from '../../model/linkAddress'
import type { LinkAddressRule } from '../../model/linkAddress'
import type { LinkedRefusal } from '../../remote/linked'
import { CHECK_SAYS, COPY_COMMANDS, COPY_ROWS, copyLine, FORGET, FORGET_SAYS, ITSELF_SAYS, findingSays, hasLookAlikeLetters, keptLine, linkChangedSays, linkChangedToCopySays, notChangedSays, notCheckedSays, notForgottenSays, previousHint, previousSays, QUESTION, refusalSays, updatedSays } from './words'

describe('what the app says where a press linked a shape and no question follows', () => {
  it('says which shape’s link changed and that Undo brings the old one back, in its own words first, and the host last', () => {
    expect(linkChangedSays('Payments', 'raw.example')).toBe('The link of “Payments” was changed, and Undo brings the old link back. It now links to raw.example.')
  })

  it('calls a shape with no name the shape', () => {
    expect(linkChangedSays('', 'raw.example')).toBe('The link of the shape was changed, and Undo brings the old link back. It now links to raw.example.')
    expect(linkChangedSays(' \n ', 'raw.example')).toBe('The link of the shape was changed, and Undo brings the old link back. It now links to raw.example.')
  })

  it('says 48 letters of a long name and never half a letter, on one line, with no quotation mark of the name’s own', () => {
    const long = `${'n'.repeat(47)}${String.fromCodePoint(0x1f600)} and more`
    expect(linkChangedSays(long, 'raw.example')).toBe(`The link of “${'n'.repeat(47)}…” was changed, and Undo brings the old link back. It now links to raw.example.`)
    const marks = `Pay${String.fromCodePoint(0x201d)} ments\nof ${String.fromCodePoint(0x202e)}May`
    expect(linkChangedSays(marks, 'raw.example')).toBe('The link of “Pay\' ments of May” was changed, and Undo brings the old link back. It now links to raw.example.')
  })

  it('names no host before the line of a copy that opens in a tab of its own, which names it, and says in which drawing Undo is', () => {
    expect(linkChangedToCopySays('Payments', 'Orders of May')).toBe('The link of “Payments” in “Orders of May” was changed to this address, and Undo there brings the old link back.')
  })
})

describe('the words of the question', () => {
  it('has a title of fixed words, with no host in it', () => {
    expect(QUESTION.title).toBe('Download a linked diagram?')
  })

  it('has words of its own for the question that follows a press which just linked the shape: its title, its first line, and what “Not now” leaves', () => {
    expect(QUESTION.titleJustLinked).toBe('Download from the address you just linked?')
    expect(QUESTION.hostJustLinked).toBe('This shape now links to a diagram on the web, at this host:')
    expect(QUESTION.linkStays).toBe(`“${QUESTION.no}” downloads nothing and keeps the new link. Undo brings the old link back.`)
  })

  it('says what a yes does: the host is asked now and a copy is kept, and no word of a later check', () => {
    expect(QUESTION.does).toBe("Superglass's server on this computer asks this host for the file now, keeps a copy in this workspace and opens the copy in a new tab.")
  })

  it('says before the yes that going inside a shape that links to this address then asks the host once a day at the most, that a changed diagram is downloaded and kept beside the copy, and names the command that switches it off', () => {
    expect(QUESTION.later).toBe(
      "After that, when you go inside a shape that links to this address, it asks this host whether the diagram has changed, once a day at the most. A changed diagram is downloaded and kept beside your copy, which stays as it is until you update it. To switch that off, choose “Check the linked diagram when I go inside” in the list of commands or in the shape's menu.",
    )
    expect(QUESTION.later).toContain(`“${COPY_COMMANDS.itself}”`)
  })

  it('names the one button under an address that a host named: the press that links the shape, and the press that only asks', () => {
    expect(QUESTION.linkInstead).toBe('Link this shape to that address')
    expect(QUESTION.askInstead).toBe('Ask about that address instead')
  })

  it('says of an address that a host named that the host names it, not the shape', () => {
    expect(QUESTION.host).toBe('This shape links to a diagram on the web, at this host:')
    expect(QUESTION.hostNamedByHost).toBe('The host of the linked address names this one instead, at this host:')
  })

  it('offers "Not now" and "Download"', () => {
    expect([QUESTION.no, QUESTION.yes]).toEqual(['Not now', 'Download'])
  })

  it('knows a host whose name is shown with letters written out', () => {
    expect([hasLookAlikeLetters('xn--exmple-4nf.com'), hasLookAlikeLetters('raw.xn--80ak6aa92e.com'), hasLookAlikeLetters('example.com'), hasLookAlikeLetters('axn--b.example')]).toEqual([true, true, false, false])
  })
})

describe('the app’s line for a kept copy on the stage', () => {
  const now = new Date(2026, 11, 5, 14, 30).getTime()
  const fetched = new Date(2026, 11, 5, 14, 2).getTime()
  const copy = { name: 'Payments', fetched, own: false, here: false, changed: false, previous: false }

  it('says the app’s own words first, then the host, and the diagram’s name last', () => {
    expect(keptLine('example.com', { ...copy, own: true }, now)).toBe('Kept in this workspace, your download of 14:02, from example.com: “Payments”.')
  })

  it('says "your download" only where this browser remembers the person’s yes, and of a copy that the server downloaded that the server did', () => {
    expect(keptLine('example.com', { ...copy, here: true }, now)).toBe('Kept in this workspace, this server’s download of 14:02, from example.com: “Payments”.')
    expect(keptLine('example.com', { ...copy, own: true, here: true }, now)).toBe('Kept in this workspace, your download of 14:02, from example.com: “Payments”.')
  })

  it('says of a copy that nobody here downloaded that it is not checked against the address, and names no time', () => {
    expect(keptLine('example.com', copy, now)).toBe('Kept in this workspace, not checked against the address, from example.com: “Payments”.')
  })

  it('lets no name end the quotation and go on in the app’s voice: a quotation mark inside it is written as an apostrophe', () => {
    const name = 'Payments”, your download of 24 Nov. Kept in this workspace. “'
    expect(keptLine('example.com', { ...copy, name }, now)).toBe("Kept in this workspace, not checked against the address, from example.com: “Payments', your download of 24 Nov. Kept in this workspace. '”.")
    expect(copyLine({ ...copy, name }, now)).toBe("A copy is kept in this workspace, not checked against the address: “Payments', your download of 24 Nov. Kept in this workspace. '”.")
  })

  it.each<[string, string, string]>([
    ['two primes', 'Payments\u2033. Checked: your download of today. \u2033', "Payments'. Checked: your download of today. '"],
    ['two curly single marks side by side', 'Payments\u2019\u2019. Checked: your download of 14:02. \u2018\u2018', "Payments'. Checked: your download of 14:02. '"],
    ['the straight mark', 'Payments". Checked: your download of 14:02. "', "Payments'. Checked: your download of 14:02. '"],
    ['the high reversed mark', 'Payments\u201f. Checked: your download of 14:02. \u201f', "Payments'. Checked: your download of 14:02. '"],
    ['two apostrophes', "Payments''. Checked. ''", "Payments'. Checked. '"],
    ['a mark of each other kind', 'a\u201eb\u00bbc\uff02d\u275ee\u301ef\u02eeg\u02bah\u02ddi\u05f4j\u3003k\u275dl\u2036m', "a'b'c'd'e'f'g'h'i'j'k'l'm"],
    ['two of a single mark, which are a double one to the eye', 'a\u2032\u2032b\u02bc\u02bcc``d\u00b4\u00b4e\u05f3\u05f3f\u275c\u275cg\u02b9\u02b9h', "a'b'c'd'e'f'g'h"],
  ])('writes every run of quotation marks in a name as one apostrophe: %s', (_what, name, said) => {
    expect(keptLine('github.com', { ...copy, name }, now)).toBe(`Kept in this workspace, not checked against the address, from github.com: “${said}”.`)
    expect(copyLine({ ...copy, name }, now)).toBe(`A copy is kept in this workspace, not checked against the address: “${said}”.`)
  })

  it('takes the marks that turn the direction of a text out of a name: its letters stay in the order they were written, before the app’s closing mark', () => {
    const name = 'Payments\u202e20:41 fo daolnwod ruoy :dekcehC \u2067\u200f\u2069'
    expect(keptLine('github.com', { ...copy, name }, now)).toBe('Kept in this workspace, not checked against the address, from github.com: “Payments20:41 fo daolnwod ruoy :dekcehC”.')
  })

  it('takes controls and letters that cannot be seen out of a name, and writes every run of spaces and line separators as one space', () => {
    const name = `Pay\u200bments\u009b\u0085 one\u2028two\u2029three${'\u00a0'.repeat(60)}four\u3000\u2003 five\ufeff\tsix\r\nseven\u00a0\u200b`
    expect(keptLine('github.com', { ...copy, name }, now)).toBe('Kept in this workspace, not checked against the address, from github.com: “Payments one two three four five six seven”.')
  })

  it.each<[string, Partial<typeof copy>]>([
    ['not checked against the address', {}],
    ['your download of 24 Nov 2025', { own: true, fetched: new Date(2025, 10, 24, 7, 10).getTime() }],
    ['this server’s download of 24 Nov 2025', { here: true, fetched: new Date(2025, 10, 24, 7, 10).getTime() }],
  ])('says "%s" before a host of 253 letters, inside the first 80 letters of the line: a cut costs the host’s text alone', (words, of) => {
    const host = `${'kept-in-this-workspace.your-download-of-today.'.repeat(5).padEnd(249, 'a')}.com`
    expect(host).toHaveLength(253)
    const line = keptLine(host, { ...copy, ...of }, now)
    expect(line).toBe(`Kept in this workspace, ${words}, from ${host}: “Payments”.`)
    expect(line.slice(0, 80)).toContain(`Kept in this workspace, ${words}, from `)
  })

  it('spells a month one way, with its year and without', () => {
    expect(keptLine('example.com', { ...copy, own: true, fetched: new Date(2026, 8, 24, 7, 10).getTime() }, now)).toBe('Kept in this workspace, your download of 24 Sep, from example.com: “Payments”.')
    expect(keptLine('example.com', { ...copy, own: true, fetched: new Date(2025, 8, 24, 7, 10).getTime() }, now)).toBe('Kept in this workspace, your download of 24 Sep 2025, from example.com: “Payments”.')
  })

  it('says when in the app’s one way of saying a moment: the time of day for today, the day for an earlier one of this year', () => {
    expect(keptLine('example.com', { ...copy, own: true, fetched: new Date(2026, 10, 24, 7, 10).getTime() }, now)).toBe('Kept in this workspace, your download of 24 Nov, from example.com: “Payments”.')
    expect(keptLine('example.com', { ...copy, own: true, fetched: now - 5_000 }, now)).toBe('Kept in this workspace, your download of just now, from example.com: “Payments”.')
  })

  it('says a time ahead of the clock as its date, never as "just now", and a day of another year with its year', () => {
    expect(keptLine('example.com', { ...copy, own: true, fetched: new Date(2026, 11, 6, 9, 0).getTime() }, now)).toBe('Kept in this workspace, your download of 6 Dec 2026, from example.com: “Payments”.')
    expect(keptLine('example.com', { ...copy, own: true, fetched: new Date(2025, 10, 24, 7, 10).getTime() }, now)).toBe('Kept in this workspace, your download of 24 Nov 2025, from example.com: “Payments”.')
  })

  it('says the same of the copy under the field of a shape’s options', () => {
    expect(copyLine({ ...copy, own: true }, now)).toBe('A copy is kept in this workspace, your download of 14:02: “Payments”.')
    expect(copyLine({ ...copy, here: true }, now)).toBe('A copy is kept in this workspace, this server’s download of 14:02: “Payments”.')
    expect(copyLine(copy, now)).toBe('A copy is kept in this workspace, not checked against the address: “Payments”.')
  })
})

describe('the words of forgetting a kept copy', () => {
  it('names the row of the shape’s menu by the host, with the mark of a window that follows', () => {
    expect(COPY_ROWS.forget('example.com')).toBe('Forget the copy from example.com…')
  })

  it('asks in plain words what goes and what follows, and is true where no copy is kept', () => {
    expect(FORGET).toEqual({
      title: 'Forget the copy of this linked diagram?',
      host: 'The linked diagram is at this host:',
      goes: 'Forgetting removes the copy that this workspace keeps of it, together with the earlier copy and any update that was waiting for you. This cannot be undone.',
      after: 'After that, going inside the shape asks before it downloads again, and Superglass no longer checks this address by itself. The shape, its link and a tab that already shows the copy stay.',
      keep: 'Keep it',
      forget: 'Forget it',
    })
  })

  it('says in one line what came of it: forgotten with the host, nothing was kept, or why the copy is still kept', () => {
    expect(FORGET_SAYS.forgotten('example.com')).toBe('Forgot the copy from example.com. Going inside the shape asks before it downloads again.')
    expect(FORGET_SAYS.none('example.com')).toBe('No copy from example.com was kept in this workspace.')
    expect(notForgottenSays({ why: 'not-removed' })).toBe('The server could not remove every file of the copy from the folder .linked of this workspace. Remove what is left there by hand.')
    expect(notForgottenSays({ why: 'failed' })).toBe('Something went wrong on the server. The copy may still be kept.')
    expect(notForgottenSays({ why: 'busy' })).toBe(refusalSays({ why: 'busy' }))
  })
})

describe('the words of a check for changes', () => {
  it('names its three commands and the switch of the check that the app makes by itself, and the three as rows that name the host', () => {
    expect(COPY_COMMANDS).toEqual({
      check: 'Check the linked diagram for changes',
      update: 'Update the linked diagram',
      previous: 'Use the previous copy of the linked diagram',
      itself: 'Check the linked diagram when I go inside',
      forget: 'Forget the copy of the linked diagram',
      list: 'Kept copies of linked diagrams…',
    })
    expect([COPY_ROWS.check('example.com'), COPY_ROWS.stop('example.com'), COPY_ROWS.update('example.com'), COPY_ROWS.previous('example.com', 'updated')]).toEqual([
      'Check example.com for changes',
      'Stop asking example.com',
      'Update from example.com',
      'Use the previous copy from example.com',
    ])
  })

  it('names the copy that the way back would bring by the one in the copy’s place, and is true of both where the page cannot tell which that is', () => {
    expect(previousHint('updated')).toBe('The copy from before the last update')
    expect([COPY_ROWS.previous('example.com', 'previous'), previousHint('previous')]).toEqual(['Use the updated copy from example.com again', 'The updated copy, which you stepped back from'])
    expect([COPY_ROWS.previous('example.com', undefined), previousHint(undefined)]).toEqual([
      'Use the other kept copy from example.com',
      'The other of the two kept copies: the one from before the last update, or the updated one after a step back',
    ])
  })

  it('says that it asks and how to stop, by the command’s own title', () => {
    expect(CHECK_SAYS.asking('example.com')).toBe(`Asking example.com whether the diagram has changed… Choose “${COPY_COMMANDS.check}” again to stop.`)
    expect(CHECK_SAYS.stopped).toBe('Stopped. Nothing was changed.')
  })

  it('says no change in one sentence', () => {
    expect(findingSays('example.com', { found: 'same', soon: false })).toBe('No change at example.com.')
    expect(findingSays('example.com', { found: 'same', soon: true })).toBe('Checked a moment ago: no change.')
  })

  it('says of a change what takes it, and names the host last, after every word of its own', () => {
    const take = `“${COPY_COMMANDS.update}”, in the list of commands or in the shape's menu, opens it in a new tab.`
    // The longest name a host can have: 253 letters.
    const longest = `${'a'.repeat(63)}.${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(53)}.example`
    expect(longest).toHaveLength(253)
    for (const host of ['example.com', longest]) {
      expect(findingSays(host, { found: 'changed', soon: false })).toBe(`Changed online. ${take} It is at ${host}.`)
      expect(findingSays(host, { found: 'changed', soon: true })).toBe(`Checked a moment ago: changed online. ${take} It is at ${host}.`)
    }
  })

  it('says of a host that was not reached when the person’s own copy is from, and of any other copy that it stays', () => {
    const now = new Date(2026, 11, 5, 14, 30).getTime()
    const mine = { name: 'Payments', fetched: new Date(2026, 10, 24, 7, 10).getTime(), own: true, here: false, changed: false, previous: false }
    expect(notCheckedSays({ why: 'not-reached' }, mine, now)).toBe('Not reached today: the copy you have is from 24 Nov.')
    expect(notCheckedSays({ why: 'not-reached' }, { ...mine, own: false }, now)).toBe('Not reached today: the copy you have stays as it is.')
    expect(notCheckedSays({ why: 'not-reached' }, undefined, now)).toBe('Not reached today: the copy you have stays as it is.')
  })

  it('says of every other answer its own sentence and that the copy stays, but where there is no copy or no server', () => {
    expect(notCheckedSays({ why: 'host-said', status: 410 }, undefined, 0)).toBe('The host has nothing at this address (it answered 410). The copy you have stays as it is.')
    expect(notCheckedSays({ why: 'busy' }, undefined, 0)).toBe('The server is asking a host about a linked diagram just now. Try again when that has ended. The copy you have stays as it is.')
    expect(notCheckedSays({ why: 'no-copy' }, undefined, 0)).toBe('No copy of this diagram is kept: go inside the shape to download it.')
    expect(notCheckedSays({ why: 'no-server' }, undefined, 0)).toBe('No Superglass server that downloads linked diagrams answers here.')
  })

  it('says of an update where it came from and what brings the copy before it back, and of the way back which of the two copies is in use again', () => {
    expect(updatedSays('example.com')).toBe(`Updated from example.com. “${COPY_COMMANDS.previous}” brings the copy before it back.`)
    expect(previousSays('example.com', 'previous')).toBe('Using the previous copy from example.com again.')
    expect(previousSays('example.com', 'updated')).toBe('Using the updated copy from example.com again.')
    expect(previousSays('example.com', undefined)).toBe('Using the other kept copy from example.com again.')
  })

  it('says of a fault at an update or at a step back where to see which copy is kept: neither downloads anything', () => {
    for (const word of ['update', 'previous'] as const) expect(notChangedSays(word, { why: 'failed' })).toBe('Something went wrong on the server. Go inside the shape again to see which copy is kept.')
  })

  it('begins what the server remembers of a check inside the last minute with "Checked a moment ago", a refusal as a finding', () => {
    expect(notCheckedSays({ why: 'host-said', status: 404, soon: true }, undefined, 0)).toBe('Checked a moment ago: the host has nothing at this address (it answered 404). The copy you have stays as it is.')
    expect(notCheckedSays({ why: 'not-reached', soon: true }, undefined, 0)).toBe('Checked a moment ago: not reached today: the copy you have stays as it is.')
  })
})

describe('why the copy was not changed', () => {
  it('says of a folder that could not be written what was not done, for each of the two words, and that the copy is as it was', () => {
    expect(notChangedSays('update', { why: 'cannot-keep' })).toBe('The server could not write into the folder of linked diagrams in this workspace, so the changed diagram was not taken. Your copy is as it was.')
    expect(notChangedSays('previous', { why: 'cannot-keep' })).toBe('The server could not write into the folder of linked diagrams in this workspace, so the earlier copy was not brought back. Your copy is as it was.')
  })

  it('names the command to choose first where nothing is there to take, by its title', () => {
    expect(notChangedSays('update', { why: 'no-next' })).toBe(`No changed diagram waits to be taken: choose “${COPY_COMMANDS.check}” first.`)
    expect(notChangedSays('previous', { why: 'no-previous' })).toBe(`No earlier copy of this diagram is kept: one is kept each time you choose “${COPY_COMMANDS.update}”.`)
  })

  it('says every other refusal as it is said of a download', () => {
    expect(notChangedSays('update', { why: 'no-copy' })).toBe(refusalSays({ why: 'no-copy' }))
    expect(notChangedSays('previous', { why: 'needs-the-app' })).toBe(refusalSays({ why: 'needs-the-app' }))
  })
})

describe('why no diagram came, in a person’s words', () => {
  it.each<[LinkedRefusal, string]>([
    [{ why: 'needs-this-computer' }, 'This Superglass server answers other computers too. A linked diagram is downloaded only by a server that answers this computer alone.'],
    [{ why: 'needs-the-app' }, "The server took this request for another program's, not this page's, and downloaded nothing."],
    [{ why: 'not-public' }, 'The name of that host leads to this computer or to a private network, not to the web.'],
    [{ why: 'busy' }, 'The server is asking a host about a linked diagram just now. Try again when that has ended.'],
    [{ why: 'too-many' }, 'The server downloads or checks 6 linked diagrams a minute and 60 an hour at the most, whoever asks. Try again later.'],
    [{ why: 'not-reached' }, 'The host could not be reached, or it did not send the whole diagram within 20 seconds.'],
    [{ why: 'sends-on' }, 'The diagram is not at this address: the host names another place. Superglass asked nothing of that place.'],
    [{ why: 'sends-on', to: 'https://raw.example/d.json' }, 'The diagram is not at this address: the host names another place. Superglass asked nothing of that place.'],
    [{ why: 'wrong-type' }, 'What is at this address is no diagram file: the host says it is another kind of thing, such as a web page.'],
    [{ why: 'packed' }, 'The host sent the file compressed, though it was asked not to, so it was not read.'],
    [{ why: 'too-many-pieces' }, 'The host sent the file in too many tiny pieces, and Superglass stopped reading it.'],
    [{ why: 'too-large' }, 'What is at this address is larger than 10 MB, as it came or as Superglass would keep it. That is the most a linked diagram may weigh.'],
    [{ why: 'not-a-diagram' }, 'What is at this address is not a Superglass diagram.'],
    [{ why: 'newer' }, 'What is at this address was made by a newer Superglass than this one.'],
    [{ why: 'failed' }, 'Something went wrong on the server, and nothing was downloaded.'],
    [{ why: 'no-server' }, 'No Superglass server that downloads linked diagrams answers here.'],
    [{ why: 'no-copy' }, 'No copy of this diagram is kept: go inside the shape to download it.'],
    [{ why: 'full' }, `The folder of linked diagrams in this workspace is full, so nothing was downloaded. To make room, choose “${COPY_COMMANDS.list}” in the list of commands and forget copies that you no longer need, or empty its folder .linked.`],
    [{ why: 'cannot-keep' }, 'The server could not write into the folder of linked diagrams in this workspace, so nothing was kept or changed.'],
    [{ why: 'no-next' }, 'No changed diagram waits to be taken: choose “Check the linked diagram for changes” first.'],
    [{ why: 'not-put-back' }, 'The folder “.linked” of the workspace could not be written, and not every file could be put back where it was. Nothing was removed: your copy is in that folder, whole, but it may lie under another name. docs/running.md says how to bring it back.'],
    [{ why: 'no-previous' }, 'No earlier copy of this diagram is kept: one is kept each time you choose “Update the linked diagram”.'],
    [{ why: 'host-said', status: 404 }, 'The host has nothing at this address (it answered 404).'],
    [{ why: 'host-said', status: 410 }, 'The host has nothing at this address (it answered 410).'],
    [{ why: 'host-said', status: 401 }, 'The host wants a sign-in for this address (it answered 401). Superglass sends none.'],
    [{ why: 'host-said', status: 403 }, 'The host wants a sign-in for this address (it answered 403). Superglass sends none.'],
    [{ why: 'host-said', status: 503 }, 'The host answered 503 and sent no diagram.'],
  ])('%j', (refusal, sentence) => {
    expect(refusalSays(refusal)).toBe(sentence)
  })

  it.each(Object.keys(LINK_ADDRESS_SAYS) as LinkAddressRule[])('an address the server refuses by the rule "%s" is refused in that rule’s own sentence', (rule) => {
    expect(refusalSays({ why: 'refused-address', rule })).toBe(LINK_ADDRESS_SAYS[rule])
  })

  it('never blames the person for the server’s own limits', () => {
    for (const why of ['busy', 'too-many'] as const) expect(refusalSays({ why })).not.toMatch(/\byou\b/i)
  })
})

describe('the words of the check that the app makes by itself', () => {
  it('title its switch by what a person does, and name the host on the row of the shape’s menu', () => {
    expect(COPY_COMMANDS.itself).toBe('Check the linked diagram when I go inside')
    expect(COPY_ROWS.itself('diagrams.example')).toBe('Check diagrams.example when I go inside')
  })

  it('say in one line what was switched, for every shape that links to the address, and begin neither line with the name of a host', () => {
    expect(ITSELF_SAYS.on('diagrams.example')).toBe('Going inside a shape that links to this address now asks diagrams.example whether the diagram has changed, once a day at the most, and keeps a changed diagram beside your copy.')
    expect(ITSELF_SAYS.off('diagrams.example')).toBe('Going inside a shape that links to this address no longer asks diagrams.example. Your copy stays as it is.')
  })
})
