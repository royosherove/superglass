import { describe, expect, it } from 'vitest'
import { CHECKED_MOST, HANDED_MOST } from './bounds'
import { handsPassword, namedOn, seemsSecret } from './secrets'
import type { Seems } from './secrets'
import { unitsAsked } from './testing/asked'
import { lineOf, madeTrace, says, WRITINGS } from './testing/madeTraces'
import type { Writing } from './testing/madeTraces'

/** A made-up value, joined from three parts so that no line of this file holds it whole. */
const VALUE = `${'Jr6'}${'kiln'}${'Tb41'}`

/** The words that end the name of a secret, each joined from two halves. */
const PASSWORD = `${'pass'}${'word'}`
const TOKEN = `${'to'}${'ken'}`
const KEY = `${'api'}${'_key'}`
const SECRET = `${'sec'}${'ret'}`

/** What a tool writes where it hid a value: the word, and stars from the fewest to the most that are taken. */
const WORD = 'REDACTED'
const STARS = '*'.repeat(3)
const CLEANINGS: readonly string[] = [WORD, STARS, '*'.repeat(4), '*'.repeat(8), '*'.repeat(64)]

/** The names of an attribute that end as the name of a secret does, with a dot and without. */
const NAMES: readonly string[] = [`kiln.${PASSWORD}`, `kiln_${PASSWORD}`, `oauth.client.${SECRET}`, `client_${SECRET}`, `session.${TOKEN}`, `auth_${TOKEN}`, `carrier.${KEY}`, KEY]

const plain = (looks: string, line = 1): Seems => ({ line, looks: `${looks} set to a plain value`, mayBeSent: true })
const under = (looks: string, line: number): Seems => ({ line, looks: `${looks} set to a plain value under its name`, mayBeSent: true })
const handed = (line = 1): Seems => ({ line, looks: 'a password handed to a command', mayBeSent: true })

/** A variable of a Terraform file whose default is a text. */
const variable = (text: string): string => `variable "kiln_${PASSWORD}" {\n  type    = string\n  default = "${text}"\n}\n`

describe('a trace of OpenTelemetry whose text under the name of a secret was hidden before it was written', () => {
  it.each(NAMES.flatMap((name) => WRITINGS.map((writing) => [name, writing] as const)))('is let go, with honest pairs around it: %s, %s', (name, writing) => {
    for (const cleaning of [WORD, '*'.repeat(4)]) {
      expect(seemsSecret('trace.json', madeTrace([says('kiln.shelf', 'north'), says(name, cleaning), says('kiln.cone', 'cone-6')], writing))).toBeNull()
    }
  })

  it.each(WRITINGS)('is let go where two such names stand in one span, each hidden: %s', (writing) => {
    expect(seemsSecret('trace.json', madeTrace([says(NAMES[0], WORD), says(NAMES[4], STARS), says('kiln.cone', 'cone-6')], writing))).toBeNull()
  })

  it.each(WRITINGS)('is stopped at a plain text under a later such name, with what that name looks like: %s', (writing: Writing) => {
    const text = madeTrace([says(NAMES[0], WORD), says(NAMES[6], VALUE)], writing)
    expect(seemsSecret('trace.json', text)).toEqual(under('a key', lineOf(text, VALUE)))
  })
})

describe('a value that was hidden as the word or as stars before the file was written', () => {
  it.each(
    CLEANINGS.flatMap((cleaning) => [
      ['a setting on its line', 'kiln.yaml', `kiln:\n  ${PASSWORD}: ${cleaning}\n  shelf: 4`],
      ['a setting in quotation marks, in JSON', 'kiln.json', `{\n  "${TOKEN}": "${cleaning}",\n  "shelf": 4\n}`],
      ['a setting in single quotation marks', 'kiln.yaml', `${PASSWORD}: '${cleaning}'`],
      ['a setting of an environment', 'kiln.txt', `KILN_${PASSWORD.toUpperCase()}=${cleaning}\nKILN_SHELF=4`],
      ['an object on one line', 'kiln.json', `{"${PASSWORD}":"${cleaning}","user":"potter"}`],
      ['a call on one line', 'kiln.log', `connect(user=potter, ${PASSWORD}=${cleaning})`],
      ['the first of two values of a call', 'kiln.log', `connect(${PASSWORD}=${cleaning}, user=potter) ok`],
      ['settings joined by semicolons', 'kiln.conf', `Server=127.0.0.1;User=potter;${PASSWORD}=${cleaning};Encrypt=yes;`],
      ['a query', 'links.txt', `GET /fire?${KEY}=${cleaning}&cone=6`],
      ['two settings of a log line', 'kiln.log', `${TOKEN}=${cleaning} ${PASSWORD}=${cleaning} user=potter`],
      ['a setting behind one that is set to nothing', 'kiln.log', `${TOKEN}=null ${PASSWORD}=${cleaning} user=potter`],
      ['a value under its name', 'kiln.yaml', `- name: KILN_${PASSWORD.toUpperCase()}\n  value: ${cleaning}`],
      ['a value in quotation marks under its name', 'kiln.yaml', `- name: KILN_${PASSWORD.toUpperCase()}\n  value: "${cleaning}"`],
      ['a command that is handed it behind a short option', 'kiln.sh', `docker login -u potter -p ${cleaning} registry.invalid`],
      ['a command that is handed it behind a name and a colon', 'kiln.sh', `curl -u potter:${cleaning} http://127.0.0.1:15901/fire`],
      ['a command folded over lines that is handed it in quotation marks on a line of its own', 'kiln.sh', `aws secretsmanager put-secret-value \\\n  --secret-id kiln \\\n  --secret-string "${cleaning}" \\\n  --region eu-north-1`],
      ['the default of a variable of a Terraform file', 'kiln.tf', variable(cleaning)],
      ['a name of an environment of a Terraform file', 'kiln.tf', `resource "kiln_job" "fire" {\n  environment = {\n    KILN_${PASSWORD.toUpperCase()} = "${cleaning}"\n  }\n}\n`],
      ['a line of a heredoc of a Terraform file', 'kiln.tf', `resource "kiln_job" "fire" {\n  script = <<EOT\nexport KILN_${PASSWORD.toUpperCase()}=${cleaning}\nEOT\n}\n`],
    ] as const),
  )('is let go: %s, %s', (_, name, text) => {
    expect(seemsSecret(name, text)).toBeNull()
  })

  it.each([
    ['on the same line', `${PASSWORD}=${STARS} ${KEY}=${VALUE}`, plain('a key')],
    ['in an object on one line', `{"${PASSWORD}":"${WORD}","${TOKEN}":"${VALUE}"}`, plain('a token')],
    ['behind settings joined by semicolons', `${PASSWORD}=${WORD};${SECRET}=${VALUE};`, plain('a secret')],
    ['on the next line', `${PASSWORD}: ${STARS}\n${TOKEN}: ${VALUE}`, plain('a token', 2)],
    ['handed to a command on the same line', `KILN_${PASSWORD.toUpperCase()}=${STARS} KILN_SHELF=4 docker login -p ${VALUE}`, handed()],
  ])('stops a plain value behind it, with what the name of that value looks like: %s', (_, text, seems) => {
    expect(seemsSecret('kiln.log', text)).toEqual(seems)
  })
})

/** Two made registries and a made address, for lines that run a command more than once. */
const FIRST = 'a.registry.invalid'
const SECOND = 'b.registry.invalid'
const ADDRESS = 'http://127.0.0.1:15901/fire'

describe('a line on which a command is handed a hidden value at the first place of an option', () => {
  it.each([
    ['a second login', `docker login -u potter -p ${STARS} ${FIRST} && docker login -u potter -p ${VALUE} ${SECOND}`],
    ['the same option again inside one login', `docker login -p ${WORD} -p ${VALUE} ${FIRST}`],
    ['a second login behind its long option', `docker login --password ${STARS} ${FIRST}; docker login --password ${VALUE} ${SECOND}`],
    ['a second curl', `curl -u potter:${WORD} ${ADDRESS}; curl -u potter:${VALUE} ${ADDRESS}`],
    ['a second text of a kept secret', `aws secretsmanager put-secret-value --secret-string "${STARS}" && aws secretsmanager put-secret-value --secret-string "${VALUE}"`],
    ['a second login in quotation marks', `docker login -p "${STARS}" ${FIRST} | docker login -p "${VALUE}" ${SECOND}`],
    ['the option behind a text that holds the command', `ssh -t kiln.invalid "docker login -u potter -p ${STARS} ${FIRST}" -p ${VALUE}`],
    ['a second login in a text, the user in marks behind backslashes', `bash -c "docker login -u \\"potter\\" -p ${STARS} ${FIRST} && docker login -u \\"potter\\" -p ${VALUE} ${SECOND}"`],
    ['a second login behind an apostrophe of a comment', `# don't skip: docker login -u 'potter' -p ${STARS} ${FIRST}; docker login -u 'potter' -p ${VALUE} ${SECOND}`],
    ['a second login in a call inside a call', `x=$(docker login -u $(id -un) -p ${STARS} ${FIRST}; docker login -u $(id -un) -p ${VALUE} ${SECOND})`],
    ['a command line joined from two texts', `run("docker login -u potter -p ${STARS} ${FIRST} && docker login -u potter" + " -p ${VALUE} ${SECOND}")`],
    ['another tool behind the same letter', `docker login -u potter -p ${STARS} ${FIRST} && mongosh -u potter -p ${VALUE}`],
    ['another tool before the command, behind the same letter', `mongosh -u potter -p ${VALUE} && docker login -u potter -p ${STARS} ${FIRST}`],
    ['a password joined to its letter behind a later tool', `docker login -u potter -p ${STARS} ${FIRST} && mysql -uroot -p${VALUE}`],
    ['a password joined to its letter before the command', `mysql -uroot -p${VALUE} && docker login -u potter -p ${STARS} ${FIRST}`],
    ['a password joined to its letter inside the command', `docker login -u potter -p${VALUE} -p ${STARS} ${FIRST}`],
    ['a password joined to its letter in quotation marks', `docker login -u potter -p ${STARS} ${FIRST}; kiln "-p${VALUE}"`],
    ['a token behind the option of another tool', `docker login -u potter -p ${STARS} ${FIRST} && kiln --${TOKEN} ${VALUE}`],
    ['a token behind the option of another tool before the command', `kiln --${TOKEN} ${VALUE} && docker login -u potter -p ${STARS} ${FIRST}`],
  ])('stops a value written out elsewhere on the line: %s', (_, line) => {
    expect(seemsSecret('kiln.sh', line)).toEqual(handed())
  })

  it.each(
    [
      ['a comma', ','],
      ['a semicolon', ';'],
      ['an ampersand', '&'],
      ['a closing bracket', ')'],
      ['a quotation mark', '"'],
      ['an apostrophe', "'"],
      ['a no-break blank', String.fromCharCode(0xa0)],
      ['a tab', '\t'],
    ].flatMap(([what, joiner]) => [
      [what, 'behind stars', `docker login -u potter -p ${STARS}${joiner}${VALUE} ${FIRST}`],
      [what, 'behind the word in quotation marks', `docker login -u potter -p "${WORD}"${joiner}${VALUE} ${FIRST}`],
      [what, 'behind stars handed to curl', `curl -u potter:${STARS}${joiner}${VALUE} ${ADDRESS}`],
    ]),
  )('stops a value joined to the hidden one in the same word by %s, %s', (_, __, line) => {
    expect(seemsSecret('kiln.sh', line)).toEqual(handed())
  })

  it.each([
    ['a later port', `docker login -u potter -p ${STARS} ${FIRST} && docker run -p 8080:80 depot`],
    ['a later folder', `docker login -u potter -p ${WORD} ${FIRST}; mkdir -p out`],
    ['a later user id', `curl -u potter:${STARS} ${ADDRESS} && docker run -u 1000:1000 depot`],
    ['a second login handed a variable', `docker login -u potter -p ${STARS} ${FIRST} && docker login -u potter -p $KILN ${SECOND}`],
    ['a second login that reads its password from the input', `docker login -u potter -p ${STARS} ${FIRST} && docker login -u potter --password-stdin ${SECOND}`],
    ['an option behind the hidden value', `curl -u potter:${STARS} ${ADDRESS} -o fired.json`],
    ['an option before the word of the command', `docker --config /srv/kiln login -u potter -p ${STARS} ${FIRST}`],
    ['the option of a shell before the command', `sh -c "docker login -u potter -p ${STARS}"`],
    ['an option of the same command before the text of a kept secret', `aws secretsmanager put-secret-value --secret-id kiln --secret-string "${STARS}"`],
  ])('stays stopped, as before hidden values were read, with the option of a command outside the stretch from the command to its hidden value: %s', (_, line) => {
    expect(seemsSecret('build.log', line)).toEqual(handed())
  })

  it.each([
    ['two logins, each hidden', `docker login -u potter -p ${STARS} ${FIRST} && docker login -u potter -p ${WORD} ${SECOND}`],
    ['a login and a curl, each hidden', `docker login -p ${WORD} ${FIRST}; curl -u potter:${STARS} ${ADDRESS}`],
    ['at the end of a text', `run: "docker login -u potter -p ${STARS}"`],
    ['at the end of a call', `fired=$(curl -s -u potter:${WORD})`],
    ['in quotation marks before a semicolon', `docker login -p "${WORD}"; echo fired`],
    ['before a carriage return', `docker login -u potter -p ${STARS}\r`],
    ['with a date, a range, a number below nought and names in two parts on the line', `2026-12-24 docker login -u potter -p ${STARS} my-kiln.${FIRST} 1-5 -3 eu-north-1`],
    ['in a list of a page', `- docker login -u potter -p ${STARS} ${FIRST}`],
    ['with options of its own before the hidden value', `curl -s -H 'Accept: text/plain' --user potter:${WORD} ${ADDRESS}`],
  ])('lets the hidden value go where the line holds no option outside the stretch from the command to its hidden value: %s', (_, line) => {
    expect(seemsSecret('build.log', line)).toBeNull()
  })
})

describe('a line that holds a hidden value, read past the spelling of an option', () => {
  /** The dashes that a page writes in place of the dash of a keyboard, each by its number: an en dash, a minus sign, a hyphen that does not break, a wide hyphen. */
  const DASHES = [0x2013, 0x2212, 0x2011, 0xff0d].map((unit) => String.fromCharCode(unit))

  it.each([
    ['the option of a login in quotation marks, with a value in quotation marks', `docker login "-p" "${VALUE}" -p ${STARS}`],
    ['the option of curl in quotation marks, with a value in quotation marks', `curl "-u" "potter:${VALUE}" --user potter:${STARS} ${ADDRESS}`],
    ['stars, a blank and a text in one pair of quotation marks behind the option of curl', `curl -u "potter:${STARS} ${VALUE}" ${ADDRESS}`],
    ...DASHES.map((dash) => [`the option of a tool behind the dash numbered ${dash.charCodeAt(0)}`, `docker login -u potter -p ${STARS} ${FIRST} && mysql ${dash}p ${VALUE}`]),
    ['the long option of a tool behind two en dashes', `docker login -u potter -p ${STARS} ${FIRST} && mysql ${DASHES[0]}${DASHES[0]}${PASSWORD} ${VALUE}`],
  ])('stops %s', (_, line) => {
    expect(seemsSecret('kiln.md', line)).toEqual(handed())
  })

  it.each([
    ['a hidden value in the quotation marks of the word of curl', `curl -u "potter:${STARS}" ${ADDRESS}`],
    ['an en dash between two blanks behind a hidden login', `docker login -u potter -p ${STARS} ${FIRST} ${DASHES[0]} fired`],
  ])('lets go %s', (_, line) => {
    expect(seemsSecret('kiln.md', line)).toBeNull()
  })
})

describe('a name of a page that stands between stars as a label, with its value behind the stars that close it', () => {
  it.each([
    ['the label alone', `${STARS}Password:${STARS} ${VALUE}`, plain('a password')],
    ['in a list', `- ${STARS}API ${TOKEN}:${STARS} ${VALUE}`, plain('a token')],
    ['with an equals sign inside', `${STARS}KILN_${PASSWORD.toUpperCase()}=${STARS} ${VALUE}`, plain('a password')],
    ['in a table', `| ${STARS}client_${SECRET}:${STARS} | ${VALUE} |`, plain('a secret')],
    ['behind a word of the line', `Kiln ${STARS}${PASSWORD}:${STARS} ${VALUE}`, plain('a password')],
    ['with a hidden value behind it', `${STARS}Password:${STARS} ${STARS}`, plain('a password')],
  ])('is stopped as a value written out: %s', (_, line, seems) => {
    expect(seemsSecret('kiln.md', line)).toEqual(seems)
  })

  it.each([
    ['a bullet of one star', `* ${PASSWORD}: ${STARS}`],
    ['a line of a comment', ` * KILN_${PASSWORD.toUpperCase()}=${STARS}`],
    ['a bold word before the name', `**Note:** ${PASSWORD}: ${STARS}`],
    ['two settings of a line', `${PASSWORD.toUpperCase()}=${STARS} ${TOKEN.toUpperCase()}=${STARS}`],
    ['settings joined by semicolons', `Server=127.0.0.1;Password=${'*'.repeat(4)};Token=${WORD};User=potter`],
    ['an object on one line', `{"${PASSWORD}":"${STARS}","${TOKEN}":"${WORD}","client_${SECRET}":"${'*'.repeat(4)}"}`],
    ['a line of a build log', `Run docker login -u potter -p ${STARS} registry.invalid`],
  ])('leaves a hidden value let go where no stars open a word before the name: %s', (_, line) => {
    expect(seemsSecret('kiln.md', line)).toBeNull()
  })
})

describe('a hidden value under a name with something behind it that is no new pair', () => {
  it.each(
    [
      ['a text joined behind its closing quotation mark', `"${STARS}"${VALUE}`],
      ['a second text in quotation marks behind a blank', `"${STARS}" "${VALUE}"`],
      ['a text in quotation marks joined behind it', `${STARS}"${VALUE}"`],
      ['a text behind a blank', `${STARS} ${VALUE}`],
      ['a text behind a comma', `${STARS},${VALUE}`],
      ['a text behind a semicolon', `${WORD};${VALUE}`],
      ['a text behind an ampersand', `${STARS}&${VALUE}`],
      ['a text behind a no-break blank', `${STARS}${String.fromCharCode(0xa0)}${VALUE}`],
      ['an equals sign and a text behind an ampersand', `${'*'.repeat(64)}&=${VALUE}`],
      ['a text behind a closing bracket and a comma', `${WORD}),${VALUE}`],
    ].flatMap(([what, value]) => [
      [what, 'a setting', `${PASSWORD}=${value}`],
      [what, 'the long option of a command behind one that is handed a variable', `docker login --${PASSWORD}=$KILN ${FIRST} --${PASSWORD}=${value} ${SECOND}`],
      [what, 'a setting behind one that is set to nothing', `${TOKEN}=null ${PASSWORD}=${value}`],
    ]),
  )('is stopped as a value written out: %s, %s', (_, __, line) => {
    expect(seemsSecret('settings.txt', line)).toEqual(plain('a password'))
  })

  it.each([
    ['a name joined behind its closing quotation mark', `${PASSWORD}="${STARS}"${VALUE}=x`],
    ['a name joined behind its closing mark, with nothing behind the sign', `${PASSWORD}='${STARS}'${VALUE}:`],
    ['a name behind a blank, with a second sign behind its sign', `${PASSWORD}=${STARS} ${VALUE}==`],
    ['a name behind a comma, with nothing behind its sign', `${PASSWORD}=${STARS},${VALUE}=`],
    ['a name behind a semicolon, with nothing behind its sign', `${PASSWORD}=${WORD};${VALUE}:`],
    ['a name behind a blank, with nothing behind its colon', `${PASSWORD}: ${STARS} ${VALUE}:`],
    ['a name behind a blank, with a carriage return alone behind its sign', `${PASSWORD}=${STARS} ${VALUE}=\r`],
    ['such a name behind an earlier name that is set to nothing', `${TOKEN}=null ${PASSWORD}=${STARS} ${VALUE}=`],
    ['the name of a secret behind a blank, with nothing behind its sign', `${PASSWORD}=${STARS} ${TOKEN}=`],
    ['a name behind a comma, with a blank behind its equals sign', `${PASSWORD}=${STARS},${VALUE}= fired`],
    ['a name behind a blank, with a bracket that closes behind its colon', `${PASSWORD}=${STARS} ${VALUE}:) fired`],
    ['a name behind a blank, with a backslash that folds the line behind its colon', `${PASSWORD}: ${STARS} ${VALUE}: \\`],
    ['a name behind a blank, with a pipe behind its colon', `${PASSWORD}: ${STARS} ${VALUE}: | sort`],
    ['a name behind a comma, with a comment behind its sign', `${PASSWORD}=${STARS},${VALUE}=# fired`],
    ['a name behind a tab alone', `${PASSWORD}=${STARS}\t${VALUE}=fired`],
    ['a name behind a no-break blank alone', `${PASSWORD}=${STARS}${String.fromCharCode(0xa0)}${VALUE}:fired`],
  ])('is stopped as a value written out where what stands behind it is no pair with a name apart and a value: %s', (_, line) => {
    expect(seemsSecret('settings.txt', line)).toEqual(plain('a password'))
  })

  it.each([
    ['a comment', `${PASSWORD}: '${STARS}' # as the log wrote it`],
    ['a word behind the bracket that closes a call', `connect(user=potter, ${PASSWORD}=${WORD}) ok`],
    ['the protocol behind the last value of a query', `GET /fire?cone=6&${PASSWORD}=${STARS} HTTP/1.1`],
    ['a backslash that folds the line', `  --${PASSWORD}=${STARS} \\`],
    ['a command', `KILN_${PASSWORD.toUpperCase()}=${STARS} docker compose up`],
  ])('stays stopped, as before hidden values were read, with %s behind it', (_, line) => {
    expect(seemsSecret('kiln.log', line)).toEqual(plain('a password'))
  })

  it.each([
    ['that ends the line', `${PASSWORD}=${STARS}`],
    ['that ends the line behind a semicolon', `${PASSWORD}=${WORD};`],
    ['before a comma and a new pair', `${PASSWORD}=${STARS},user=potter`],
    ['in quotation marks before a comma and a new pair in quotation marks', `{"${PASSWORD}": "${WORD}", "user": "potter"}`],
    ['in quotation marks', `${PASSWORD}="${STARS}"`],
    ['before a blank and a new pair', `${PASSWORD}=${STARS} shelf=4`],
    ['before an ampersand and a new pair, with the protocol behind that', `GET /fire?${PASSWORD}=${STARS}&cone=6 HTTP/1.1`],
    ['before a carriage return', `${PASSWORD}: ${WORD}\r`],
    ['in an object of JSON, before the bracket that closes it, a comma and a new pair', `{"kiln":{"${PASSWORD}":"${STARS}"},"user":"potter"}`],
    ['before a comma and a new pair with a blank behind its colon', `${PASSWORD}: ${STARS}, user: potter`],
    ['before a tab, a blank and a new pair', `${PASSWORD}=${STARS}\t shelf=4`],
  ])('lets a hidden value go %s', (_, line) => {
    expect(seemsSecret('settings.txt', line)).toBeNull()
  })
})

describe('a line on which a name is set to a hidden value', () => {
  it.each([
    ['a curl handed a value written out at the second place of its option', `KILN_${PASSWORD.toUpperCase()}=${WORD} KILN_SHELF=4 curl -u potter:$KILN ${ADDRESS} -u potter:${VALUE} ${ADDRESS}`],
    ['a value in two kinds of quotation marks behind the long option of a later login', `docker login --${PASSWORD}=$KILN ${FIRST}; docker login --${PASSWORD}="${WORD}" --${PASSWORD}="'${STARS}'${VALUE}" ${SECOND}`],
    ['a password joined to its letter', `KILN_${PASSWORD.toUpperCase()}=${STARS} KILN_SHELF=4 mysql -uroot -p${VALUE}`],
    ['a token behind the option of a tool', `${PASSWORD}=${STARS} shelf=4 kiln --fire ${VALUE}`],
  ])('stops what a command of the line is handed: %s', (_, line) => {
    expect(seemsSecret('kiln.log', line)).toEqual(handed())
  })

  it('stays stopped, as before hidden values were read, where the hidden value stands in a query behind the options of a command', () => {
    expect(seemsSecret('kiln.log', `curl -s -H 'Accept: text/plain' "${ADDRESS}?${KEY}=${STARS}&cone=6"`)).toEqual(handed())
  })

  it.each([
    ['settings with a date and a name in two parts', `Server=127.0.0.1;${PASSWORD}=${STARS};User=potter 2026-12-24 kiln-1`],
    ['an item of a list', `- ${PASSWORD}: ${STARS}`],
    ['a query', `GET /fire?${KEY}=${WORD}&cone=6`],
  ])('lets the hidden value go on a line with no option of a command: %s', (_, line) => {
    expect(seemsSecret('kiln.log', line)).toBeNull()
  })
})

/** A pair of a trace on one line: the text under the name of a secret, and the command line of a process. */
const pairOf = (text: string): string => `{"key":"kiln.${PASSWORD}","value":{"stringValue":"${text}"}}`
const commandOf = (line: string): string => `{"key":"process.command_line","value":{"stringValue":"${line}"}}`

/** A Terraform file that runs one line of a script, on its fourth line. */
const script = (line: string): string => ['resource "null_resource" "kiln" {', '  provisioner "local-exec" {', '    command = <<EOT', line, 'EOT', '  }', '}', ''].join('\n')

/** A Terraform file whose second line sets an environment. */
const environment = (pairs: string): string => `resource "kiln" "one" {\n  environment = { ${pairs} }\n}\n`

describe('a line on which a value was hidden, wherever the check read that value', () => {
  it.each([
    ['the text of a pair of a trace, with a tool and its option behind it', 'trace.jsonl', `${pairOf(WORD)},${commandOf(`mongosh -u potter -p ${VALUE}`)}`, 1],
    ['the text of a pair, with the tool before it', 'trace.jsonl', `${commandOf(`mongosh -u potter -p ${VALUE}`)},${pairOf(WORD)}`, 1],
    ['the text of a pair, with a second place of the option of curl', 'trace.jsonl', `${pairOf(STARS)},${commandOf(`curl -u potter:$KILN ${ADDRESS} -u glazer:${VALUE}`)}`, 1],
    ['the text of a pair, with an option and its value joined', 'trace.jsonl', `${pairOf(WORD)},${commandOf(`kiln -K${VALUE}`)}`, 1],
    ['the text of a pair on the line under its name, with a tool behind it', 'trace.json', `{"key":"kiln.${PASSWORD}",\n"value":{"stringValue":"${WORD}"}},${commandOf(`mongosh -u potter -p ${VALUE}`)}`, 2],
    ['a value on the line under its name, with a tool behind it', 'kiln.yaml', `kiln_${PASSWORD}:\n  value: ${STARS}, cmd: mongosh -u potter -p ${VALUE}\n`, 2],
    ['a short name on a line of a script of a Terraform file', 'main.tf', script(`mongosh -u potter -p ${VALUE}; export KILN_PASS=${STARS}`), 4],
    ['a short name on such a line, with a second place of the option of curl', 'main.tf', script(`curl -u potter:$KILN ${ADDRESS} -u glazer:${VALUE}; export KILN_PW=${WORD}`), 4],
    ['a short name in an environment of a Terraform file, on the line of a tool', 'main.tf', environment(`CMD = "mongosh -u potter -p ${VALUE}", KILN_PASS = "${STARS}"`), 2],
  ])('is asked whole for what a command is handed: %s', (_, name, text, line) => {
    expect(seemsSecret(name, text)).toEqual(handed(line))
  })

  it.each([
    ['the text of a pair of a trace beside a login with its hidden value', 'trace.jsonl', `${pairOf(WORD)},${commandOf(`docker login -u potter -p ${STARS} ${FIRST}`)}`],
    ['the text of a pair on the line under its name', 'trace.json', `{"key":"kiln.${PASSWORD}",\n"value":{"stringValue":"${WORD}"}},{"key":"kiln.shelf","value":{"stringValue":"north"}}`],
    ['a value on the line under its name', 'kiln.yaml', `kiln_${PASSWORD}:\n  value: ${STARS}, shelf: 4\n`],
    ['a short name on a line of a script of a Terraform file', 'main.tf', script(`export KILN_PASS=${STARS}`)],
    ['a short name in an environment of a Terraform file', 'main.tf', environment(`MODE = "slow", KILN_PASS = "${STARS}"`)],
  ])('is let go where nothing but hidden values and honest words stand on it: %s', (_, name, text) => {
    expect(seemsSecret(name, text)).toBeNull()
  })
})

describe('the name of a secret beside a hidden value, with its own value in quotation marks', () => {
  const UPPER = PASSWORD.toUpperCase()
  it.each([
    ['the other mark and a text inside the marks', 'settings.txt', `${PASSWORD}=${WORD} ${TOKEN}="'${VALUE}'"`],
    ['stars between the other marks and a text behind them', 'settings.txt', `${PASSWORD}=${WORD} ${TOKEN}="'${STARS}'${VALUE}"`],
    ['the marks in the other order', 'settings.txt', `${PASSWORD}=${WORD} ${TOKEN}='"${VALUE}"'`],
    ['a line of a script', 'run.sh', `export DB_${UPPER}=${STARS} API_${TOKEN.toUpperCase()}='"${VALUE}"'`],
    ['a map of YAML on one line', 'kiln.yaml', `auth: {${PASSWORD}: "${STARS}", ${TOKEN}: "'${VALUE}'"}`],
    ['JSON on one line', 'kiln.json', `{"${PASSWORD}":"${STARS}","${TOKEN}":"'${VALUE}'"}`],
    ['a comma and a text inside the marks', 'settings.txt', `${PASSWORD}=${STARS} ${TOKEN}=",${VALUE}"`],
    ['an ampersand and a text inside the marks', 'settings.txt', `${PASSWORD}=${STARS} ${TOKEN}="&${VALUE}"`],
    ['a semicolon and a text inside the marks', 'kiln.json', `{"${PASSWORD}":"${STARS}","${TOKEN}":";${VALUE}"}`],
    ['a blank behind the opening mark', 'settings.txt', `${PASSWORD}=${STARS} ${TOKEN}=" '${VALUE}'"`],
    ['a blank and a comma behind the opening mark', 'kiln.json', `{"${PASSWORD}":"${STARS}","${TOKEN}":" ,${VALUE}"}`],
    ['a tab and a semicolon behind the opening mark', 'settings.txt', `${PASSWORD}=${STARS} ${TOKEN}="\t;${VALUE}"`],
    ['two marks with a text joined behind them', 'run.sh', `export DB_${UPPER}=${STARS} API_${TOKEN.toUpperCase()}=""${VALUE}`],
    ['the hidden value last on the line', 'settings.txt', `user=$KILN ${TOKEN}="'${VALUE}'" ${PASSWORD}=${STARS}`],
    ['a variable first and the hidden value last', 'settings.txt', `${PASSWORD}=$KILN ${TOKEN}="'${VALUE}'" ${KEY}=${STARS}`],
    ['the hidden value as the text of a pair of a trace', 'trace.jsonl', `{"${KEY}":null,"attributes":[${pairOf(WORD)}],"${TOKEN}":"'${VALUE}'"}`],
  ])('is held as a value written out: %s', (_, name, line) => {
    expect(seemsSecret(name, line)).toEqual(plain('a token'))
  })

  it('is held on a line of a script of a Terraform file, under a short name too', () => {
    expect(seemsSecret('main.tf', script(`export KILN_PASS=${STARS} KILN_PW="'${VALUE}'"`))).toEqual(under('a password', 4))
  })

  it.each([
    ['hidden as well', `${PASSWORD}=${STARS} ${TOKEN}="${WORD}"`],
    ['two marks and a new pair', `${PASSWORD}=${STARS} ${TOKEN}="" shelf=4`],
    ['two marks at the end of an object', `{"${PASSWORD}":"${STARS}","${TOKEN}":""}`],
    ['two marks before a comma', `{"${PASSWORD}":"${STARS}","${TOKEN}":'',"shelf":4}`],
    ['a variable in marks', `${PASSWORD}=${STARS} ${TOKEN}="$KILN"`],
    ['nothing before the comma that ends its pair', `${PASSWORD}=${STARS} ${TOKEN}=,shelf=4`],
  ])('is let go where that value is %s', (_, line) => {
    expect(seemsSecret('settings.txt', line)).toBeNull()
  })
})

describe('a value that only begins or ends as a hidden one is held as a value written out', () => {
  it.each(
    [
      ['the word with letters joined behind it', `${WORD}x9`],
      ['the word with a hyphen and a text behind it', `${WORD}-${VALUE}`],
      ['the word with a point behind it', `${WORD}.`],
      ['the word in small letters', WORD.toLowerCase()],
      ['the word with one capital', `R${WORD.slice(1).toLowerCase()}`],
      ['stars with a text behind them', `${STARS}${VALUE}`],
      ['a text with stars behind it', `${VALUE}${STARS}`],
      ['stars around the word', `${STARS}${WORD}${STARS}`],
      ['two stars', '*'.repeat(2)],
      ['more stars than a mask has', '*'.repeat(65)],
      ['the word with a bracket that closes and a text behind it', `${WORD})${VALUE}`],
    ].flatMap(([what, value]) => [
      [what, 'on its line', `${PASSWORD}: ${value}`, plain('a password')],
      [what, 'in quotation marks', `{"${PASSWORD}": "${value}"}`, plain('a password')],
      [what, 'behind a name that is set to nothing', `${TOKEN}=null ${PASSWORD}=${value} user=potter`, plain('a password')],
      [what, 'under its name', `- name: KILN_${PASSWORD.toUpperCase()}\n  value: ${value}`, under('a password', 2)],
      [what, 'handed to a command', `docker login -u potter -p ${value} registry.invalid`, handed()],
      [what, 'in a trace', madeTrace([says(NAMES[0], value)], 'one line'), under('a password', 1)],
    ] as const),
  )('%s, %s', (_, __, text, seems) => {
    expect(seemsSecret('kiln.log', text)).toEqual(seems)
  })

  it.each([
    ['stars and a text behind a blank, in one pair of quotation marks', `${PASSWORD}: "${STARS} ${VALUE}"`, plain('a password')],
    ['the word and a text behind a blank, in one pair of quotation marks, behind an earlier name', `${TOKEN}=null ${PASSWORD}="${WORD} ${VALUE}"`, plain('a password')],
    ['stars and a text behind a blank, in the text of a pair of a trace', madeTrace([says(NAMES[0], `${STARS} ${VALUE}`)], 'one line'), under('a password', 1)],
    ['stars as far as a value under a name is read, and a text behind them', `- name: KILN_${PASSWORD.toUpperCase()}\n  value: ${'*'.repeat(393)}${VALUE}`, under('a password', 2)],
    ['stars as far as the word of a command is read, behind blanks, and a text behind them', `docker login -p ${' '.repeat(136)}${'*'.repeat(64)}${VALUE}`, handed()],
    ['stars as far as the text of a pair is read, and a text behind them', madeTrace([says(NAMES[0], `${'*'.repeat(400)}${VALUE}`)], 'one line'), under('a password', 1)],
  ])('%s', (_, text, seems) => {
    expect(seemsSecret('kiln.log', text)).toEqual(seems)
  })

  it.each([
    ['stars and a text behind a blank', `${STARS} ${VALUE}`],
    ['stars with a text behind them', `${STARS}${VALUE}`],
    ['the word in small letters', WORD.toLowerCase()],
    ['stars as far as a text is kept, and a text behind them', `${'*'.repeat(400)}${VALUE}`],
    ['as many stars as a mask has at the most, and a text behind them', `${'*'.repeat(64)}${VALUE}`],
  ])('the default of a variable of a Terraform file: %s', (_, text) => {
    expect(seemsSecret('kiln.tf', variable(text))).toEqual(under('a password', 3))
  })

  it.each(WRITINGS)('the id of a session, a page token and the token of a header in a trace, each with its way on: %s', (writing) => {
    for (const [name, text, part] of [
      [`session.${TOKEN}`, `${'sess'}${'-0042-'}${'made'}`, '-0042-'],
      [`rpc.request.next_page_${TOKEN}`, `${'CgwI'}${'0042'}${'made'}`, 'I0042'],
      [`http.request.header.x-csrf-${TOKEN}`, `${'c5rf'}${'-0042-'}${'made'}`, '-0042-'],
    ] as const) {
      const trace = madeTrace([says('kiln.shelf', 'north'), says(name, text)], writing)
      expect(seemsSecret('trace.json', trace)).toEqual(under('a token', lineOf(trace, part)))
    }
  })
})

describe('the work of reading hidden values, counted in the units its patterns are asked of and in the steps of its walk', () => {
  const work = (line: string, most: number): { asked: number; steps: number; seems: Seems | null } => {
    const walked = { steps: 0 }
    namedOn(line, undefined, undefined, walked)
    let seems: Seems | null = null
    const asked = unitsAsked(() => {
      seems = seemsSecret('', line, true, most)
    })
    return { asked, steps: walked.steps, seems }
  }

  it.each([
    // The seven marks and the names are asked of every unit once, the first name of what follows it, and each later name of its own value: of its two quotes, and whether it is a reference, which a hidden value is not to its last unit. Behind a hidden value the walk reads on to the end of the next pair's name.
    ['the word and a blank', `${TOKEN}=${WORD} `, [126, 15]],
    ['three stars and a comma', `${TOKEN}:${STARS},`, [119, 12]],
    ['the word in quotation marks and a comma', `"${TOKEN}":"${WORD}",`, [109, 13]],
    ['as many stars as a mask has at the most, and a blank', `${TOKEN}=${'*'.repeat(64)} `, [137, 19]],
  ] as const)(
    'a line made again and again of a name set to %s is let go, asks its patterns of each unit fourteen times at the most and walks each unit twice at the most, at 60,000 units and at 2 MB alike',
    { timeout: 120_000 },
    (_, unit, tenths) => {
      for (const most of [HANDED_MOST, CHECKED_MOST]) {
        const line = unit.repeat(Math.floor(most / unit.length))
        const { asked, steps, seems } = work(line, most)
        expect(seems).toBeNull()
        expect([Math.round((10 * asked) / line.length), Math.round((10 * steps) / line.length)]).toEqual(tenths)
        expect(asked).toBeLessThanOrEqual(14 * line.length)
        expect(steps).toBeLessThanOrEqual(2 * line.length)
      }
    },
  )

  it.each([
    // Behind a hidden value at the first place of an option the line is searched once for the word of each of the five options and for its command, and once for a dash; the word behind each place is read once, and asked whether it is a reference.
    ['a login', `docker login -p ${STARS}`, ` -p ${STARS}`, [93, 139]],
    ['a login with the word for its hidden values', `docker login -p ${WORD}`, ` -p ${WORD}`, [100, 143]],
    ['a login with as many stars as a mask has at the most', `docker login -p ${STARS}`, ` -p ${'*'.repeat(64)}`, [108, 149]],
    ['a login with 190 commas behind the stars', `docker login -p ${STARS}`, ` -p ${STARS}${','.repeat(190)}`, [109, 150]],
    ['a curl', `curl -u a:${STARS}`, ` -u a:${STARS}`, [90, 129]],
    ['the text of a kept secret', `--secret-string ${STARS}`, ` --secret-string "${STARS}"`, [86, 124]],
  ] as const)(
    'a line of %s handed a hidden value, and then its option again and again, is let go, asks its patterns of each unit eleven times at the most and walks each unit fifteen times at the most, at 60,000 units and at 2 MB alike',
    { timeout: 120_000 },
    (_, head, unit, tenths) => {
      for (const most of [HANDED_MOST, CHECKED_MOST]) {
        const line = head + unit.repeat(Math.floor((most - head.length) / unit.length))
        const walked = { steps: 0 }
        expect(handsPassword(line, walked)).toBe(false)
        const asked = unitsAsked(() => expect(seemsSecret('', line, true, most)).toBeNull())
        expect([Math.round((10 * asked) / line.length), Math.round((10 * walked.steps) / line.length)]).toEqual(tenths)
        expect(asked).toBeLessThanOrEqual(11 * line.length)
        expect(walked.steps).toBeLessThanOrEqual(15 * line.length)
      }
    },
  )

  it('a line with no hidden value at the first place of an option is searched once for each option, however often the option stands on it', () => {
    const line = `docker login -p $KILN${' -p $KILN'.repeat(6000)}`
    const walked = { steps: 0 }
    expect(handsPassword(line, walked)).toBe(false)
    // Three options are searched from the command's word: one is found behind that word and its own word read, two are not on the line.
    expect(walked.steps).toBe(2 * (line.length - 'docker '.length) + 'login'.length + '$KILN'.length)
  })

  it('a name set to 60,000 stars is held as a value written out, after the stars of one mask and one more were read', () => {
    const line = `${TOKEN}=${'*'.repeat(HANDED_MOST)}`
    const { asked, steps, seems } = work(line, HANDED_MOST + 6)
    expect(seems).toEqual(plain('a token'))
    expect(steps).toBe(65)
    expect(asked).toBeLessThanOrEqual(12 * line.length)
  })
})
