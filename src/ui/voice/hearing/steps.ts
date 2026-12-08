/**
 * The steps that start Whisper on a person's own Mac, in ONE table: every line a person copies, the line that
 * checks it and what they see when it worked, each as the page named beside it says it (the pages were
 * read on 27 November 2026). What a page gives to the letter
 * is `prints`, what it says in words is `sees`; a step whose pages say neither has no such row. NOBODY RAN
 * THESE STEPS ON A MAC: the dialog says that too.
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
    lines: ['git clone https://github.com/ggml-org/whisper.cpp.git', 'cd whisper.cpp'],
    check: 'ls models/download-ggml-model.sh',
    note: 'The next step runs that file, so it must be there. Every step from here on is run inside the folder whisper.cpp.',
    pages: [README],
  },
  {
    id: 'model',
    title: 'Step 2. Download the model: 1.5 GiB',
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
