/** The headers that follow the technical word, each by the name behind its head: see ./wire.mjs. */
export type WireHeader = 'client' | 'renderer' | 'said'

/** The marks that the server lays in the page it hands out, each by the name behind its head. */
export type PageMark = 'server' | 'extensions' | 'packs'

/** What was sent in the header of this name, under today's word first: the headers are a request's or an answer's as Node read them. */
export declare function sentHeader(headers: Readonly<Record<string, string | string[] | undefined>>, name: WireHeader): string | string[] | undefined

/** Whether a health's answer names the server by today's word or by an earlier one. */
export declare function isHealthName(name: unknown): boolean

/** Whether the server laid this mark in a page, under any word. */
export declare function pageIsMarked(page: { querySelector(question: string): unknown }, mark: PageMark): boolean
