/** Where the Whisper program stands, as the app's server works it out; never a fixed word. */
export type Where = 'this machine' | 'the server' | 'another machine'

/** What `GET /api/voice` says of hearing: what this server can do, and nothing secret. */
export interface HearingAbout {
  way: 'whisper'
  where: Where
  /** With 'another machine': the host name of the program's address alone. */
  host?: string
  /** Whether the program answers now; false too where the server has no address for one. */
  answers: boolean
}
