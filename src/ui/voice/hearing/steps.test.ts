import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { AGENT_PROMPT, MAC_SCRIPT, STEPS } from './steps'

/** What a terminal takes as typed: the letters from the blank to the tilde, and the line feed. */
const PLAIN = /^[ -~\n]*$/
const REPOSITORY = 'https://github.com/ggml-org/whisper.cpp.git'
/** Words that fetch by another road, ask for a password, remove, move or overwrite. */
const NEVER = ['sudo', 'curl', 'wget', 'rm', 'rmdir', 'unlink', 'mv', 'dd', 'chmod', 'chown', 'eval', 'source', 'export']

const wordsOf = (text: string): string[] => text.split(/[^A-Za-z0-9_-]+/)
const addressesOf = (text: string): string[] => text.match(/https?:\/\/[^\s",;]+/g) ?? []
const stepOf = (id: string) => STEPS.find((step) => step.id === id)!

describe('the script that starts Whisper on a Mac or on Linux', () => {
  const lines = MAC_SCRIPT.split('\n')

  it('is these thirteen lines, to the letter', () => {
    expect(lines).toEqual([
      '(',
      'set -e',
      'cd "${HOME:?}"',
      'if ! git --version >/dev/null; then echo "git is missing. On a Mac run: xcode-select --install"; exit 1; fi',
      'if ! cmake --version >/dev/null; then echo "CMake is missing. On a Mac run: brew install cmake"; exit 1; fi',
      'if [ ! -d whisper.cpp ]; then git clone https://github.com/ggml-org/whisper.cpp.git; fi',
      'cd ./whisper.cpp',
      'sh ./models/download-ggml-model.sh large-v3-turbo',
      'cmake -B build',
      'cmake --build build -j --config Release',
      'echo "Whisper starts now. Leave this window open, then press Check again and Try it in Superglass."',
      './build/bin/whisper-server -m models/ggml-large-v3-turbo.bin',
      ')',
    ])
  })

  it('runs every line of the six steps in the order of the table: the two of step 0 inside a test that says and stops, the clone only where the folder is not there', () => {
    const where = (line: string): number => lines.findIndex((own) => own === line || own.startsWith(`if ! ${line} >/dev/null; then echo "`) || own === `if [ ! -d whisper.cpp ]; then ${line}; fi`)
    expect(STEPS.flatMap((step) => step.lines).map(where)).toEqual([3, 4, 5, 6, 7, 8, 9, 11])
  })

  it('prints the line that installs a missing program and never runs it', () => {
    const installs = STEPS.flatMap((step) => (step.orElse === undefined ? [] : [step.orElse]))
    expect(installs).toHaveLength(2)
    for (const install of installs) {
      const holding = lines.filter((own) => own.includes(install))
      expect(holding, install).toHaveLength(1)
      // One quoted sentence, said by echo, ends with the line; the group stops after it.
      const [before, said, after] = holding[0].split('"')
      expect(before.endsWith('; then echo '), install).toBe(true)
      expect(said.endsWith(`: ${install}`), install).toBe(true)
      expect(after, install).toBe('; exit 1; fi')
    }
  })

  it('is plain text that zsh and bash read alike: no tab, no curved quote, no line that begins with the comment sign, no line break at its end', () => {
    expect(MAC_SCRIPT).toMatch(PLAIN)
    expect(lines.filter((own) => own.startsWith('#') || own !== own.trim() || own === '')).toEqual([])
  })

  it('asks for no password, pipes nothing, removes nothing and names one address, the repository of the steps', () => {
    expect(wordsOf(MAC_SCRIPT).filter((word) => NEVER.includes(word))).toEqual([])
    expect(MAC_SCRIPT).not.toContain('|')
    expect(addressesOf(MAC_SCRIPT)).toEqual([REPOSITORY])
    expect(stepOf('get').lines[0]).toBe(`git clone ${REPOSITORY}`)
  })
})

describe('the prompt for a coding agent on a person’s own computer', () => {
  it('is this one paragraph, to the letter', () => {
    expect(AGENT_PROMPT).toBe(
      'Set up speech recognition for Superglass on this computer. Get whisper.cpp from its official repository, https://github.com/ggml-org/whisper.cpp.git, into the folder whisper.cpp in my home folder (keep the folder if it is already there). Inside it, download the model large-v3-turbo (about 1.5 GiB) with the repository\'s own script (sh ./models/download-ggml-model.sh large-v3-turbo; on Windows models\\download-ggml-model.cmd large-v3-turbo), build it (cmake -B build, then cmake --build build -j --config Release) and start its server with that model (./build/bin/whisper-server -m models/ggml-large-v3-turbo.bin). Superglass looks for it at http://127.0.0.1:8080/inference, which is where whisper-server answers when it is started with no other option: do not change the host, the port or the path. Do not use sudo, download nothing from any other place and remove nothing. If git, CMake or a C++ compiler is missing, stop and tell me what to install. Leave the server running and tell me when it prints "whisper server listening at http://127.0.0.1:8080".',
    )
  })

  it('names the repository, the model and the lines of the steps as the table and the script have them, in their order', () => {
    const said = [REPOSITORY, ...stepOf('model').lines, ...stepOf('build').lines, ...stepOf('start').lines, `"${stepOf('start').prints}".`]
    const places = said.map((line) => AGENT_PROMPT.indexOf(line))
    expect(places.every((place, at) => place > (places[at - 1] ?? -1))).toBe(true)
    expect(said.slice(0, -1).filter((line) => !MAC_SCRIPT.includes(line))).toEqual([])
  })

  it('names the address at which this app’s server looks for Whisper', () => {
    const server = readFileSync(new URL('../../../../server/voice/hear/program.ts', import.meta.url), 'utf8')
    const address = /^const WHISPER_CPP = '(.+)'$/m.exec(server)?.[1]
    // Reading no address is no pass.
    expect(address).toBeTruthy()
    expect(AGENT_PROMPT).toContain(`looks for it at ${address}, `)
  })

  it('is plain text with no line break', () => {
    expect(AGENT_PROMPT).toMatch(PLAIN)
    expect(AGENT_PROMPT).not.toContain('\n')
    expect(AGENT_PROMPT).toBe(AGENT_PROMPT.trim())
  })

  it('names sudo and removing only to forbid them, pipes nothing and holds three addresses: the repository, the server’s, and the line that Whisper prints', () => {
    const forbids = 'Do not use sudo, download nothing from any other place and remove nothing.'
    expect(AGENT_PROMPT).toContain(forbids)
    expect(wordsOf(AGENT_PROMPT.replace(forbids, '')).filter((word) => [...NEVER, 'remove', 'delete'].includes(word))).toEqual([])
    expect(AGENT_PROMPT).not.toContain('|')
    expect(addressesOf(AGENT_PROMPT)).toEqual([REPOSITORY, 'http://127.0.0.1:8080/inference', 'http://127.0.0.1:8080'])
  })
})
