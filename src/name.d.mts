/** The three words that say the product's name: see ./name.mjs. */
export interface NameWords {
  /** The name as a person reads it. */
  display: string
  /** Its article in a sentence: "a" or "an". */
  article: string
  /** The command as a person types it, which package.json has as its name too. */
  command: string
}

/** Every form of a name that a sentence or a line to type needs. */
export interface NameForms extends NameWords {
  /** The name after its article, inside a sentence. */
  withArticle: string
  /** The name after its article, where a sentence begins. */
  withCapitalArticle: string
  /** The name as an owner: the name, an apostrophe and an s. */
  possessive: string
  /** The command after `npx`. */
  npx: string
  /** The file that a release starts by, as a shell names it: `./` and the command. */
  launcher: string
  /** The file that a release starts by on Windows: the command and `.cmd`. */
  launcherCmd: string
  /** What a failure of the command begins with: the command, a colon and a space. */
  failure: string
  /** The two words as a pattern needs them: with a pattern's marks escaped. */
  pattern: Readonly<{ display: string; command: string }>
}

/** Every form of a name, made from its three words. It throws, saying why, where the words may not be held. */
export function nameForms(words: NameWords): Readonly<NameForms>

/** The names that the product had before this one, each as its three words. */
export const EARLIER: readonly NameWords[]

/** The name: its three words, and every form of them. */
export const NAME: Readonly<NameForms>

/** The name of the package at npm, under which the release workflow publishes the app: the one name that is handed to npm. */
export const NPM_PACKAGE: string

/** The technical words: see ./name.mjs. */
export interface TechWords {
  /** The word inside the spellings that files and programs know: small letters and digits, with a letter first. */
  word: string
  /** The words that it was before, the newest first. */
  earlier: readonly string[]
  /** The keys of the forms that are still written with an earlier word. */
  notYet: readonly string[]
  /** The earlier word that the forms of `notYet` are written with; left out: the newest. */
  notYetWord?: string
}

/** One form of the technical word. */
export interface TechForm {
  /** The spelling that is written today. */
  written: string
  /** Every spelling that is read: today's word first, then each earlier one. */
  read: readonly string[]
}

/** The technical words, and every form of them. */
export interface TechForms extends TechWords {
  /** The folder of a person's diagrams in their home. */
  homeFolder: Readonly<TechForm>
  /** The ending of a drawing's file. */
  drawing: Readonly<TechForm>
  /** The name that the server's health answers. */
  healthName: Readonly<TechForm>
  /** The head of a header that the server and its callers send, in small letters. */
  header: Readonly<TechForm>
  /** The head of a mark in the page that the server hands out. */
  pageMark: Readonly<TechForm>
  /** The word as a mark inside a file. */
  fileMark: Readonly<TechForm>
  /** What a key of the browser's storage begins with: the word and a dot. */
  browserPrefix: Readonly<TechForm>
  /** What a variable of the environment begins with: the word in capitals and an underscore. */
  variable: Readonly<TechForm>
  /** The key under which an agent's program keeps the MCP server: the names that it gives the tools, the scheme of a resource's address, the server's name in its handshake and an agent's profile are made of it. */
  mcpKey: Readonly<TechForm>
  /** The name of the agent skill: its folder, in the repository and where an agent's program keeps it, and the name in the head of its first page. */
  skill: Readonly<TechForm>
  /** The name of the file by which a starter repository is known. The starter's drawing is spelled with the same word. */
  starterMark: Readonly<TechForm>
  /** The ending of the file of a run that is saved by itself. */
  run: Readonly<TechForm>
  /** The name of the note that `start` leaves in a workspace: where its app answers. */
  startNote: Readonly<TechForm>
  /** The app's own settings of a person, as a path under their home folder: a folder of the app there, and the file in it. */
  homeSettings: Readonly<TechForm>
  /** The ending of the file of one extension. */
  extension: Readonly<TechForm>
  /** The word in the app's own names in a trace: a name on a span begins with it and a dot, and the word of a span that stands on no shape with it and a colon. */
  traceWord: Readonly<TechForm>
  /** The name of the page's handle for a person's script: a property of the window. */
  pageHandle: Readonly<TechForm>
  /** The name of the small file at the top of a pack's folder, which says what the pack is called and what it brings. */
  packFile: Readonly<TechForm>
  /** The word that begins each name the app makes in the system's temporary folder, with a hyphen and the name's own part behind it. */
  temporary: Readonly<TechForm>
  /** The class of the element that holds an embedded diagram in a page of a person's own. */
  embedClass: Readonly<TechForm>
  /** The attribute of that element which holds the diagram and its options. */
  embedAttribute: Readonly<TechForm>
}

/** The technical words, and every form of them. It throws, saying why, where the words may not be held. */
export function techForms(words: TechWords): Readonly<TechForms>

/** The technical words, and every form of them. */
export const TECH: Readonly<TechForms>
