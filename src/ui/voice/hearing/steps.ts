import { NAME } from '../../../name.mjs'

/**
 * The steps that start Whisper on a person's own Mac, in ONE table: every line a person copies, the line that
 * checks it and what they see when it worked, each as the page named beside it says it (the pages were
 * read on 27 November 2026). What a page gives to the letter
 * is `prints`, what it says in words is `sees`; a step whose pages say neither has no such row. Under the table,
 * the same lines as one script to paste and as one prompt for a coding agent. NOBODY RAN THESE STEPS OR THE
 * SCRIPT ON A MAC: the dialog says that too.
 */

export interface HearingStep {
  id: string
  title: string
  /** What the person runs, in order: each line has its own Copy. */
  lines: readonly string[]
  /** The line that shows whether the step worked, where the step's own line does not show it. */
  check?: string
  /** What the terminal prints when it worked, to the letter of a page. */
  prints?: string
  /** Where no page gives the letter: what the person sees, in plain words, as a page says it. */
  sees?: string
  /** The line that puts it right where step 0 finds a thing missing. */
  orElse?: string
  note?: string
  /** Where the lines are from. */
  pages: readonly string[]
}

/** Whisper large, the fast one: 1.5 GiB (whisper.cpp's models page). */
const MODEL = 'large-v3-turbo'
export const MODEL_SIZE = '1.5 GiB'
const REPOSITORY = 'https://github.com/ggml-org/whisper.cpp.git'
/** Where this app's server looks for whisper.cpp unless it is told another address. */
const WHISPER_AT = 'http://127.0.0.1:8080/inference'
const README = 'github.com/ggml-org/whisper.cpp, “Quick start”'
const SERVER = 'github.com/ggml-org/whisper.cpp, examples/server'
const MODELS = 'github.com/ggml-org/whisper.cpp, models'

export const STEPS: readonly HearingStep[] = [
  {
    id: 'git',
    title: 'Step 0. Your Mac has git',
    lines: ['git --version'],
    sees: 'When it is there the Terminal prints the version of git.',
    orElse: 'xcode-select --install',
    note: 'It installs Apple’s Command Line Tools, with the compiler that step 3 needs.',
    pages: ['git-scm.com/docs/git-version', 'developer.apple.com, Technical Note TN2339'],
  },
  {
    id: 'cmake',
    title: 'Step 0. Your Mac has CMake',
    lines: ['cmake --version'],
    sees: 'When it is there the Terminal prints the name CMake and its version.',
    orElse: 'brew install cmake',
    note: 'It installs CMake with Homebrew, ready-made for a Mac with Apple silicon. CMake’s own installer is at cmake.org/download.',
    pages: ['cmake.org, the manual of cmake', 'formulae.brew.sh/formula/cmake'],
  },
  {
    id: 'get',
    title: 'Step 1. Get whisper.cpp',
    // './' so that a CDPATH of the person's shell cannot lead to another folder of that name.
    lines: [`git clone ${REPOSITORY}`, 'cd ./whisper.cpp'],
    check: 'ls models/download-ggml-model.sh',
    note: 'The next step runs that file, so it must be there. Every step from here on is run inside the folder whisper.cpp.',
    pages: [README],
  },
  {
    id: 'model',
    title: `Step 2. Download the model: ${MODEL_SIZE}`,
    lines: [`sh ./models/download-ggml-model.sh ${MODEL}`],
    prints: `Done! Model '${MODEL}' saved in 'models/ggml-${MODEL}.bin'`,
    note: 'This is Whisper large, the fast one. The slower “large-v3” is 2.9 GiB and about an eighth as fast.',
    pages: [MODELS, 'github.com/openai/whisper, “Available models”'],
  },
  {
    id: 'build',
    title: 'Step 3. Build it',
    lines: ['cmake -B build', 'cmake --build build -j --config Release'],
    check: './build/bin/whisper-server -h',
    prints: 'usage: ./build/bin/whisper-server [options]',
    pages: [README, SERVER],
  },
  {
    id: 'start',
    title: 'Step 4. Start Whisper, and leave it running',
    lines: [`./build/bin/whisper-server -m models/ggml-${MODEL}.bin`],
    prints: 'whisper server listening at http://127.0.0.1:8080',
    note: 'Then press “Check again” and “Try it” on this page.',
    pages: [SERVER],
  },
]

const [GIT, CMAKE, GET, DOWNLOAD, BUILD, START] = STEPS

/**
 * The steps as ONE text to paste into the Terminal of a Mac or of Linux, made of the table's own lines. It is a
 * constant: nothing that arrives is ever laid into it. The round brackets make a shell of its own, so the first
 * thing that fails ends the script and never the person's Terminal. A missing program is said, with the line
 * that installs it, and never installed. No line begins with a comment sign: zsh reads none at its prompt.
 * It stops at once where the shell knows no home folder, and steps into the folder by its own name.
 */
export const MAC_SCRIPT = [
  '(',
  'set -e',
  'cd "${HOME:?}"',
  `if ! ${GIT.lines[0]} >/dev/null; then echo "git is missing. On a Mac run: ${GIT.orElse}"; exit 1; fi`,
  `if ! ${CMAKE.lines[0]} >/dev/null; then echo "CMake is missing. On a Mac run: ${CMAKE.orElse}"; exit 1; fi`,
  `if [ ! -d whisper.cpp ]; then ${GET.lines[0]}; fi`,
  ...GET.lines.slice(1),
  ...DOWNLOAD.lines,
  ...BUILD.lines,
  `echo "Whisper starts now. Leave this window open, then press Check again and Try it in ${NAME.display}."`,
  ...START.lines,
  ')',
].join('\n')

/**
 * The same steps as one paragraph for a coding agent on a person's own computer: what to get, build and start,
 * where the app looks for it, and what the agent must not do. A constant, as the script is.
 */
export const AGENT_PROMPT = `Set up speech recognition for ${NAME.display} on this computer. Get whisper.cpp from its official repository, ${REPOSITORY}, into the folder whisper.cpp in my home folder (keep the folder if it is already there). Inside it, download the model ${MODEL} (about ${MODEL_SIZE}) with the repository's own script (${DOWNLOAD.lines[0]}; on Windows models\\download-ggml-model.cmd ${MODEL}), build it (${BUILD.lines.join(', then ')}) and start its server with that model (${START.lines[0]}). ${NAME.display} looks for it at ${WHISPER_AT}, which is where whisper-server answers when it is started with no other option: do not change the host, the port or the path. Do not use sudo, download nothing from any other place and remove nothing. If git, CMake or a C++ compiler is missing, stop and tell me what to install. Leave the server running and tell me when it prints "${START.prints}".`
