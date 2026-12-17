import { describe, expect, it } from 'vitest'
import * as words from './words'
import { EMPTY_DIAGRAM_SUGGESTIONS, harnessDescription, SERVE_COMMAND, SUGGESTIONS } from './words'

describe('the second line of a harness in the picker', () => {
  it('says installed or not, the version as a number, and which one is the default', () => {
    expect(harnessDescription({ installed: true, version: '2.1.330 (Claude Code)' }, true)).toBe('Installed, version 2.1.330, the default')
    expect(harnessDescription({ installed: true, version: 'kiro-cli 3.5.0' }, false)).toBe('Installed, version 3.5.0')
    expect(harnessDescription({ installed: true }, false)).toBe('Installed')
    expect(harnessDescription({ installed: true, version: 'nightly' }, false)).toBe('Installed, version nightly')
    expect(harnessDescription({ installed: false, version: '1.0.0', note: 'Install it with npm.' }, false)).toBe('Not installed')
    expect(harnessDescription({ installed: false }, true)).toBe('Not installed, the default')
  })

  it('says what is wrong with a harness that is installed but not ready', () => {
    expect(harnessDescription({ installed: true, version: 'kiro-cli 3.5.0', note: 'Not signed in yet: run "kiro-cli login" in a terminal, then try again.' }, false)).toBe(
      'Installed, version 3.5.0. Not signed in yet: run "kiro-cli login" in a terminal, then try again.',
    )
  })
})

describe('the words of the panel', () => {
  it('shows the one command that starts the server and opens the app', () => {
    expect(SERVE_COMMAND).toBe('npx superglass start')
  })

  it('offers five things to ask, in sentence case, without a full stop', () => {
    expect(SUGGESTIONS).toHaveLength(5)
    for (const idea of SUGGESTIONS) expect(idea).toMatch(/^[A-Z][^.]*[a-z]$/)
  })

  it('offers five things to ask of an empty diagram, in the same form: each asks for a drawing, and none names a shape of an example', () => {
    expect(EMPTY_DIAGRAM_SUGGESTIONS).toHaveLength(5)
    for (const idea of EMPTY_DIAGRAM_SUGGESTIONS) {
      expect(idea).toMatch(/^[A-Z][^.]*[a-z]$/)
      expect(idea).toMatch(/\b[Dd]raw\b/)
      expect(idea).not.toMatch(/this diagram|orchestrator|pipeline/)
    }
    expect(EMPTY_DIAGRAM_SUGGESTIONS.filter((idea) => SUGGESTIONS.includes(idea))).toEqual([])
  })
})

describe('the sentences of the pictures that go with a message', () => {
  const said: Array<[string, string]> = [
    [words.PICTURES_WAIT, 'Pictures to go with your next message'],
    [words.waitingName(1, 2), 'Picture 1 of 2 for your next message'],
    [words.removePicture(2), 'Remove picture 2'],
    [words.sayWhatToDo(1), 'Say what to do with the picture.'],
    [words.sayWhatToDo(3), 'Say what to do with the pictures.'],
    [words.readingPictures(1), 'Reading the picture…'],
    [words.readingPictures(2), 'Reading the pictures…'],
    [words.PICTURE_TOO_LARGE, 'That picture is over 2 MB even made smaller, so it was not added. Crop it and paste again.'],
    [words.tooManyPictures(1), 'A message takes 3 pictures: 1 more was not added.'],
    [words.tooManyPictures(2), 'A message takes 3 pictures: 2 more were not added.'],
    [words.NOTHING_TO_PASTE, 'Nothing this page can read is on the clipboard. A screenshot copied to the clipboard always works.'],
    [words.NO_PICTURES_HERE, 'This server does not take pictures: it is older than this page. Stop the server and start it again.'],
    [words.takeOffToSend(1), 'To send your words without it, take the picture off (its x).'],
    [words.takeOffToSend(2), 'To send your words without them, take the pictures off (the x on each).'],
    [words.NO_PICTURES_IN_TUTORIAL, 'A chat about a tutorial takes no pictures.'],
    [words.picturesAdded(1), '1 picture added to your next message.'],
    [words.picturesAdded(3), '3 pictures added to your next message.'],
    [words.pictureRemoved(2), 'Picture 2 removed.'],
    [words.sentName(1, 2), 'Picture 1 of 2'],
    [words.PICTURE_OF_MESSAGE, 'Picture of your message'],
    [words.sentLargeName(1, 3), 'Picture 1 of 3 of your message'],
    [words.PICTURE_TO_SEND, 'Picture for your next message'],
    [words.picturesGone(1), '1 picture of this message is no longer here.'],
    [words.picturesGone(2), '2 pictures of this message are no longer here.'],
    [words.picturesNotShown(1), '1 picture of this message is not shown here: it is too large, or the browser cannot read it.'],
    [words.picturesNotShown(2), '2 pictures of this message are not shown here: they are too large, or the browser cannot read them.'],
    [words.pasteToAskAgain(1), 'To ask this again, paste the picture again.'],
    [words.pasteToAskAgain(2), 'To ask this again, paste the pictures again.'],
    [words.withPictures(1, 'Build this'), '[1 picture] Build this'],
    [words.withPictures(3, 'Build this'), '[3 pictures] Build this'],
  ]

  it.each(said)('"%s" is to the letter, short, and names no function key', (sentence, letter) => {
    expect(sentence).toBe(letter)
    expect(sentence.length).toBeLessThanOrEqual(100)
    expect(sentence).not.toMatch(/\bF\d{1,2}\b/)
  })

  it('the thumbnail\'s tooltip says what the picture was made, and which agent it goes to', () => {
    const made = { bytes: 412 * 1024, width: 2576, height: 1449, from: { width: 5120, height: 2880 } }
    expect(words.waitingTitle(1, 1, made, 'Claude Code')).toBe('Picture 1 of 1: 2,576 x 1,449 px, 412 kB, made smaller from 5,120 x 2,880. With your next message it goes to Claude Code and to the service that runs its model.')
    expect(words.waitingTitle(2, 3, { bytes: 1536, width: 320, height: 200 }, null)).toBe('Picture 2 of 3: 320 x 200 px, 2 kB. With your next message it goes to the agent and to the service that runs its model.')
    expect(words.waitingTitle(1, 1, made, 'Claude Code')).not.toMatch(/\bF\d{1,2}\b/)
  })
})

describe('a sentence that the server sends back with a message, as the chat shows and says it', () => {
  const mark = (point: number): string => String.fromCodePoint(point)

  it('of 180 plain letters is said to the letter', () => {
    const plain = `${'a sentence '.repeat(16)}ends`
    expect([plain.length, words.serverSaid(plain)]).toEqual([180, plain])
  })

  it('of 100,000 letters is said by its first 400 and an ellipsis', () => {
    expect(words.serverSaid('x'.repeat(100_000))).toBe(`${'x'.repeat(400)}…`)
  })

  it('with a line break, a tab, a run of blanks and marks that no person sees stands on one line, each mark written out by its number', () => {
    const sentence = ['one', mark(0x0a), 'two', mark(0x09), 'three   four', mark(0x202e), 'five', mark(0x2066), 'six', mark(0x200b), 'seven', mark(0x1b), 'eight', mark(0x07), 'nine'].join('')
    expect(words.serverSaid(sentence)).toBe('one two three four\\u202efive\\u2066six\\u200bseven\\u001beight\\u0007nine')
  })

  it('counts a mark as one letter of the 400 and writes it out after the cut', () => {
    expect(words.serverSaid(mark(0x202e).repeat(401))).toBe(`${'\\u202e'.repeat(400)}…`)
  })

  it('with markup is said as the text it is, letter for letter', () => {
    const markup = '<img src="x" onerror="alert(1)"> <b>bold</b> &amp; [a link](https://example.com)'
    expect(words.serverSaid(markup)).toBe(markup)
  })
})
