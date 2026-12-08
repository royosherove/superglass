import type { NodeItem } from '../../model/types'

/**
 * THE TWO FACTS of a shape that was drawn from a file, named in this ONE place: what it was made from and what
 * the file does not say of it. Whoever writes or reads them (the guide an agent is handed, the count of what
 * stands) reads the names here. A fact is plain text: "Not known" does not fall by itself
 * when a person types the figure; the words are the person's to strike.
 */
export const MADE_FROM = 'Made from'
export const NOT_KNOWN = 'Not known'

/** How "Made from" ends where the shape's concept was the agent's judgement and not a fixed word of the file's form. */
export const JUDGED = '(judged from its name)'

/** The ONE list of what a factory needs and a company's file seldom holds: the words of "Not known". */
export const NOT_KNOWN_WORDS = ['how long it takes', 'how often it fails', 'what it costs', 'who does it', 'who approves it', 'how much work arrives', 'what it runs on'] as const

/** What a shape says under a fact's name; empty where it says nothing. */
export const factOf = (node: Pick<NodeItem, 'factory'>, name: string): string => node.factory?.facts?.[name] ?? ''
