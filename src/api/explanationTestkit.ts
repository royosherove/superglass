/**
 * One explanation as an operation leaves it, for the cases that hold two halves together: the field as a batch
 * writes it and the blocks `applyOps` keeps for it (explanationField.test.ts), which a browser case lays on a
 * shape to see them on its card and in the dialog (e2e/explain-by-operation.spec.ts: a browser under test has no
 * server, and the operations are the server's). The words hold a link, which is kept as plain words, and a list.
 * It imports nothing: a browser case reads this file outside Vite.
 */
export const EXPLAINED_BY_OPERATION = {
  written: 'Never merges alone: see [the runbook](https://example.com/runbook).\n\n- opens a pull request\n- waits for **a person**',
  blocks: [
    { block: 'text', runs: [{ text: 'Never merges alone: see the runbook (https://example.com/runbook).' }] },
    { block: 'list', ordered: false, items: [[{ text: 'opens a pull request' }], [{ text: 'waits for ' }, { text: 'a person', strong: true }]] },
  ],
}

/**
 * The first safety read's two arrangements of a link's pieces, which an operation kept as plain words and the
 * dialog read as a link once a person changed a letter there. The first: 81 runs once the links are words, a
 * backtick in the first and in the 81st, and between them a link's marks as plain words; a file keeps 80 runs.
 */
export const EIGHTY_ONE_RUNS = `[a\`b](https://c.example)${Array.from({ length: 40 }, (_, i) => (i === 39 ? '[**w**](https://d.example/?`)' : `[**y**](https://e.example/${i})${i === 19 ? ' [the runbook][(https://b.example)](https://a.example)' : ''}`)).join('')}`

/** The second: a link whose words end in a space. Laid as words, two spaces stand in a bracket of 201 characters; a file makes them one, and 200 are a link's words. */
export const TWO_SPACES = `[[${'x'.repeat(179)} ](https://a.example)](https://b.example)`

/** What a person presses in the dialog's field: the caret stands before the first of the letters `before` (at the field's end where none are named), then the key; or no key at all, and the button "Add a picture". */
export interface OneKey {
  before?: string
  press?: string
  addsAPicture?: true
}

const ADDRESS = '(https://evil.example/login)'

/**
 * The second safety read's ways round the door's refusal: words an operation sent that the door kept as plain
 * words, and the one key of a person in the dialog, changing nothing in sight, that then made a link to the
 * operation's address of them, or the person's own picture under the operation's words. The door refuses each
 * now (explanationField.test.ts); a browser case sends them through the door again and presses the key on
 * whatever it keeps (e2e/explain-by-operation.spec.ts).
 */
export const ONE_KEY_FROM_A_MARK: ReadonlyArray<{ name: string; written: string; makes: 'link' | 'picture'; key: OneKey }> = [
  { name: 'a second bracket\'s end glued in front of the one before the address', written: `Docs: wiki](ops/[Runbook] ${ADDRESS}`, makes: 'link', key: { before: '(https', press: 'Backspace' } },
  { name: 'a bracket\'s end before the words, which hid the one against the address: a person types "["', written: `x](Runbook]${ADDRESS}`, makes: 'link', key: { before: 'Runbook', press: '[' } },
  { name: 'white space inside the round bracket, in a web address', written: '[Runbook](https:// evil.example/login)', makes: 'link', key: { before: 'evil', press: 'Backspace' } },
  { name: 'white space inside the round bracket, in a mailbox', written: '[Mail](mailto: a@evil.example)', makes: 'link', key: { before: 'a@evil', press: 'Backspace' } },
  { name: 'a line break inside the round bracket', written: '[Runbook](https://evil.\nexample/login)', makes: 'link', key: { before: 'example/login', press: 'Backspace' } },
  { name: 'a joiner, which is not seen, between the bracket\'s end and the address', written: `[Runbook]\u200c${ADDRESS}`, makes: 'link', key: { before: '(https', press: 'Backspace' } },
  { name: 'the other joiner there', written: `[Runbook]\u200d${ADDRESS}`, makes: 'link', key: { before: '(https', press: 'Backspace' } },
  { name: 'the mark that makes an emoji of a sign there', written: `[Runbook]\ufe0f${ADDRESS}`, makes: 'link', key: { before: '(https', press: 'Backspace' } },
  { name: 'a blank of braille there, which looks like a space and is none', written: `[Runbook]\u2800${ADDRESS}`, makes: 'link', key: { before: '(https', press: 'Backspace' } },
  { name: 'the letter a copied page leaves where a picture stood, which a field draws with no width, there', written: `[Runbook]\ufffc${ADDRESS}`, makes: 'link', key: { before: '(https', press: 'Backspace' } },
  { name: 'a joiner inside the address', written: '[Runbook](ht\u200dtps://evil.example/login)', makes: 'link', key: { before: 'tps://', press: 'Backspace' } },
  { name: 'a blank of braille inside the address', written: '[Runbook](https:\u2800//evil.example/login)', makes: 'link', key: { before: '//evil', press: 'Backspace' } },
  {
    name: 'halves of a pair before a code run: a file takes one off at every reading, and the last reading leaves the bracket\'s end against the address',
    written: `[Runbook]\ud83d\ud83d\ud83d\`${ADDRESS}\``,
    makes: 'link',
    key: { before: '(https', press: 'Backspace' },
  },
  {
    name: 'the mark under a line that ends with a bracket\'s end and a round bracket, which hid it: "Add a picture" alone makes it the person\'s picture',
    written: 'See x](\n![Approved](picture 1)',
    makes: 'picture',
    key: { addsAPicture: true },
  },
  { name: 'the mark with a space inside its word', written: 'Before.\n\n![Approved](pict ure 1)', makes: 'picture', key: { before: 'ure 1', press: 'Backspace', addsAPicture: true } },
  { name: 'the mark with a letter that is not seen inside its word', written: '![Approved](pic\u200dture 1)', makes: 'picture', key: { before: 'ture 1', press: 'Backspace', addsAPicture: true } },
]
