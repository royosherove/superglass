/**
 * What the words on a flow say of how it travels: a protocol that encrypts, a protocol that does not, other
 * words, or nothing. A word on a line is what the drawing says, never what a system does: nothing here answers
 * that a flow is protected.
 */

/** Protocols that encrypt what they carry, each as a sentence writes it. */
export const ENCRYPTED: readonly string[] = [
  'HTTPS', 'TLS', 'mTLS', 'STARTTLS', 'SSL', 'SSH', 'SFTP', 'SCP', 'FTPS', 'WSS', 'QUIC', 'HTTP/3', 'IPsec', 'WireGuard', 'VPN',
  'SMTPS', 'IMAPS', 'POP3S', 'LDAPS', 'AMQPS', 'MQTTS',
]

/** Protocols that anyone on the way can read and change, each as a sentence writes it. */
export const PLAIN: readonly string[] = ['HTTP', 'FTP', 'TFTP', 'Telnet', 'WS', 'SMTP', 'POP3', 'IMAP', 'LDAP']

export type Travel =
  | { says: 'nothing' }
  /** `word`: the protocol as its table writes it, not as the label does. */
  | { says: 'encrypted' | 'plain'; word: string }
  /** Words that name no protocol of the two tables. */
  | { says: 'words' }

/**
 * A reader of a text in small letters that answers the first word of a table in it. A word is read whole: no
 * letter and no digit stands before it or after it, so "HTTP" is not found in "HTTPS" and "WS" not in "news".
 */
function finderOf(table: readonly string[]): (small: string) => string | undefined {
  const written = new Map(table.map((word) => [word.toLowerCase(), word]))
  const whole = new RegExp(`(?<![\\p{L}\\p{N}])(?:${[...written.keys()].join('|')})(?![\\p{L}\\p{N}])`, 'u')
  return (small) => written.get(whole.exec(small)?.[0] ?? '')
}

const encryptedIn = finderOf(ENCRYPTED)
const plainIn = finderOf(PLAIN)

/** What a label says of how its flow travels. Capitals count for nothing; where it names both, the encrypted protocol wins ("HTTP/2 over TLS"). */
export function travelSaid(label: string): Travel {
  const small = label.toLowerCase()
  if (small.trim() === '') return { says: 'nothing' }
  const encrypted = encryptedIn(small)
  if (encrypted !== undefined) return { says: 'encrypted', word: encrypted }
  const plain = plainIn(small)
  return plain === undefined ? { says: 'words' } : { says: 'plain', word: plain }
}
