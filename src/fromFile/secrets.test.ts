import { describe, expect, it } from 'vitest'
import { FILE_LIMITS } from '../files/limits'
import { CHECKED_MOST, cutAtBound, HANDED_MOST, plainLines } from './bounds'
import { fixtureText } from './fixtures/read'
import { keyFurtherOn, neverSent, seemsSecret, stateFurtherOn } from './secrets'
import type { Seems } from './secrets'
import { timesAsked, unitsAsked } from './testing/asked'
import { HARMLESS, WITH_A_SECRET } from './testing/madeFiles'
import type { MadeFile } from './testing/madeFiles'
import { seemsSecretSays } from './words'

describe('a value under the name of a secret on a line above', () => {
  const NAMES_ABOVE_LABELS = 'secrets:\n  - JUDGE_API_TOKEN\nlabels:\n  - value: pass\n'

  it('counts, unless the caller asks without it', () => {
    expect(seemsSecret('scorer.md', NAMES_ABOVE_LABELS)).toMatchObject({ line: 4, looks: 'a token set to a plain value under its name' })
    expect(seemsSecret('scorer.md', NAMES_ABOVE_LABELS, false)).toBeNull()
    expect(seemsSecret('scorer.md', 'token: hunter2', false)).toMatchObject({ line: 1 })
  })
})

/** The second line of a text of two lines. */
const second = (line: string) => seemsSecret('a.yml', `name: x\n${line}`)

/** A find on a line of the text, for which the way on may be offered. */
const onLine = (line: number, looks: string): Seems => ({ line, looks, mayBeSent: true })

// Put together here from two halves, as every key below is: no file of the repository holds a key of a provider's true shape.
const KEY_LINE = `${'-----BEGIN RSA PRIVATE'} ${'KEY-----'}`
const STATE = 'a Terraform state, which holds every secret of what it built'

describe('a file that seems to hold a secret', () => {
  it.each([
    [`aws_access_key_id = ${'AKIA'}${'ABCDEFGHIJKLMNOP'}`, 'an access key'],
    [`GH: ${'ghp_'}${'a1B2c3D4e5F6g7H8i9J0k1L2'}`, 'a GitHub token'],
    [`hook: ${'xoxb-'}${'1234567890-abcdefghij'}`, 'a Slack token'],
    [`key: ${'sk-'}${'ant-abcdefghijklmnopqrstuv'}`, "a model provider's key"],
    ['  POSTGRES_PASSWORD: postgres', 'a password set to a plain value'],
    ['client_secret = "hunter2"', 'a secret set to a plain value'],
    ['  "auth_token": "abc123",', 'a token set to a plain value'],
    ['//registry.example.com/:_authToken=abc123', 'a token set to a plain value'],
    ['api_key: abc123', 'a key set to a plain value'],
    ["SECRET_KEY = 'abc123'", 'a secret set to a plain value'],
    ['      client-key-data: TUFERS1VUA==', 'a key set to a plain value'],
    ['  DATABASE_URL: postgres://app:hunter2@db.example.com:5432/app', 'a password inside an address'],
    [`  - run: curl -H "Authorization: Bearer ${'abcdefghij'.repeat(2)}" https://ci.example.com/done`, 'a token sent with a request'],
    ['  - run: docker login -u ci -p hunter2 registry.example.com', 'a password handed to a command'],
    ['curl --user admin:hunter2 https://ci.example.com/job/build', 'a password handed to a command'],
  ])('takes %s as a secret and names its line', (line, looks) => {
    expect(second(line)).toEqual(onLine(2, looks))
  })

  it.each([
    ['  password: ${{ secrets.DB_PASSWORD }}'],
    ['  password = var.db_password'],
    ['  MasterUserPassword: !Ref DbPassword'],
    ['  token: $GITHUB_TOKEN'],
    ['  secrets: inherit'],
    ['  password:'],
    ['  id-token: write'],
    ['  api_key = data.vault.key'],
    ['  DATABASE_URL: postgres://app:${DB_PASSWORD}@db.example.com/app'],
    ['  - run: docker login -u ci -p "$REGISTRY_PASSWORD" registry.example.com'],
    ['  - run: docker login -u ci --password-stdin registry.example.com'],
    ['  - run: curl -s -u "$USER:$PW" https://api.example.com/token'],
  ])('lets %s through: it points at where the secret is kept', (line) => {
    expect(second(line)).toBeNull()
  })

  it.each([
    ['            secretName: tls-cert'],
    ['          tokenUrl: https://auth.example.com/token'],
    ['          token_format: access_token'],
    ['      MasterUsername: "{{resolve:secretsmanager:db:SecretString:username}}"'],
    ['docs: https://docs.example.com:8443/start'],
    ['clone: ssh://git@git.example.com:22/shop/shop.git'],
    ['      description: "Send Authorization: Bearer <your token>"'],
    ['  - run: mkdir -p build/login'],
  ])('lets %s through: a word inside a name names something else, and no password stands in the address or after the option', (line) => {
    expect(second(line)).toBeNull()
  })

  it.each([['password_hash: 5f4dcc3b5aa7'], ['secret_key_base: abc123'], ['secret_string = "abc123"'], ['SMTP_PASS=abc123'], ['mysql -u root -pabc123 shop']])(
    'misses %s: a word counts only where a name ends in it, and a password joined to its option is not looked for',
    (line) => {
      expect(second(line)).toBeNull()
    },
  )

  it('finds a plain value on a line of its own, within three lines under the name of what it is', () => {
    expect(seemsSecret('variables.tf', ['variable "db_password" {', '  type    = string', '  default = "hunter2"', '}'].join('\n'))).toEqual(onLine(3, 'a password set to a plain value under its name'))
    expect(seemsSecret('deployment.yaml', ['- name: API_TOKEN', '  value: abc123'].join('\n'))).toEqual(onLine(2, 'a token set to a plain value under its name'))
  })

  it('lets a value under a name through where it is a reference, is not named "default" or "value", or stands more than three lines under it', () => {
    expect(seemsSecret('variables.tf', ['variable "db_password" {', '  default = var.other', '}'].join('\n'))).toBeNull()
    expect(seemsSecret('deployment.yaml', ['- name: API_TOKEN', '  valueFrom:', '    secretKeyRef:', '      name: api'].join('\n'))).toBeNull()
    expect(seemsSecret('a.yml', ['api_token:', 'a: 1', 'b: 2', 'c: 3', 'default: abc123'].join('\n'))).toBeNull()
  })

  it('takes the usual workflow with a test database, and a clean one not', () => {
    expect(seemsSecret('ci-db.yml', fixtureText('ci-db.yml'))).toEqual(onLine(13, 'a password set to a plain value'))
    expect(seemsSecret('ci.yml', fixtureText('ci.yml'))).toBeNull()
    expect(seemsSecret('orders.yml', fixtureText('orders.yml'))).toBeNull()
  })

  it.each(['dev.tfvars', '.env', 'prod.env', '.env.local', 'server.pem', 'deploy.key', 'id_rsa', 'aws-credentials.txt', '.npmrc', 'kubeconfig.yaml'])('takes %s by its name, and keeps the way on', (name) => {
    expect(seemsSecret(name, 'x: 1')).toMatchObject({ line: null, mayBeSent: true })
  })

  it("offers no way on for a Terraform state, by its name or by its form, and for a private key's file, by its first line", () => {
    expect(seemsSecret('prod.tfstate', fixtureText('prod.tfstate'))).toEqual({ line: 14, looks: 'a secret set to a plain value', mayBeSent: false })
    expect(seemsSecret('prod.tfstate', '{}')).toEqual({ line: null, looks: STATE, mayBeSent: false })
    expect(seemsSecret('state.json', '{\n  "version": 4,\n  "terraform_version": "1.9.0"\n}')).toEqual({ line: 3, looks: STATE, mayBeSent: false })
    expect(seemsSecret('deploy', `${KEY_LINE}\nTUFERS1VUA==`)).toEqual({ line: 1, looks: 'a private key', mayBeSent: false })
  })

  // The first line of a PGP key's block and of a PuTTY key file, each put together from two halves as KEY_LINE is.
  const PGP_LINE = `${'-----BEGIN PGP PRIVATE'} ${'KEY BLOCK-----'}`
  const PUTTY_LINE = `${'PuTTY-User-Key'}-${'File-3: ssh-ed25519'}`
  // The first line of a key as ssh.com and puttygen write it, and of one whose kind is named with a digit.
  const SSH_COM_LINE = `${'---- BEGIN SSH2 ENCRYPTED PRIVATE'} ${'KEY ----'}`
  const DIGIT_LINE = `${'-----BEGIN ED25519 PRIVATE'} ${'KEY-----'}`
  /** A private key on a line of the text: the line is said, and no way on is offered. */
  const keyOn = (line: number): Seems => ({ line, looks: 'a private key', mayBeSent: false })

  it.each<[string, string, string, number]>([
    ['an empty line before the key', 'deploy', `\n${KEY_LINE}\nTUFERS1VUA==`, 2],
    ['a remark before it', 'deploy', `# the key of the build machine\n${KEY_LINE}\nTUFERS1VUA==`, 2],
    ['a password above the key', 'notes.yml', `password: hunter2\nname: x\n\nkey: |\n  ${KEY_LINE}\n  TUFERS1VUA==`, 5],
    [
      'the JSON of a service account with its key on line 5',
      'account.json',
      ['{', '  "type": "service_account",', '  "project_id": "made-up",', '  "private_key_id": "0123abcd",', `  "private_key": "${KEY_LINE}\\nTUFERS1VUA==\\n",`, '  "client_id": "1"', '}'].join('\n'),
      5,
    ],
    ['the block of a PGP private key', 'backup.asc', `${PGP_LINE}\n\nTUFERS1VUA==`, 1],
    ['a PGP block under a remark', 'backup.txt', `kept since May\n\n${PGP_LINE}\n\nTUFERS1VUA==`, 3],
    ['a PuTTY key file', 'deploy.ppk', `${PUTTY_LINE}\nEncryption: none\nComment: made up\nPrivate-Lines: 1\nTUFERS1VUA==`, 1],
    ['a key as ssh.com writes it', 'deploy', `${SSH_COM_LINE}\nComment: "made up"\nTUFERS1VUA==`, 1],
    ['a key as ssh.com writes it, inside a YAML block', 'notes.yml', `key: |\n  ${SSH_COM_LINE}\n  TUFERS1VUA==`, 2],
    ['a key whose kind is named with a digit', 'deploy', `# made up\n${DIGIT_LINE}\nTUFERS1VUA==`, 2],
  ])('offers no way on for a private key on any line that is read, and says the line of the key: %s', (_, name, text, line) => {
    expect(seemsSecret(name, text)).toEqual(keyOn(line))
  })

  it('offers no way on for a text that only names the first line of a key either: a workflow step that searches for it', () => {
    expect(seemsSecret('scan.yml', `steps:\n  - run: grep -rl -- "${KEY_LINE}" . && exit 1`)).toEqual(keyOn(2))
  })

  it('lets the first line of a public key through, in the form of ssh.com as in any other', () => {
    expect(seemsSecret('deploy.pub', '---- BEGIN SSH2 PUBLIC KEY ----\nComment: "made up"\nTUFERS1VUA==')).toBeNull()
    expect(seemsSecret('deploy.pub', '-----BEGIN PUBLIC KEY-----\nTUFERS1VUA==')).toBeNull()
  })

  it('keeps the way on for a text that names a PuTTY key file inside a line: the mark is the first words of a line', () => {
    expect(seemsSecret('notes.md', `The file begins "${PUTTY_LINE}".`)).toBeNull()
  })

  const STATE_ON_ONE_LINE = '{"version":4,"terraform_version":"1.9.0","resources":[{"instances":[{"attributes":{"login":"MADE-UP"}}]}]}'

  it.each<[string, string, Seems]>([
    ['on one line with a name of the list', STATE_ON_ONE_LINE.replace('"login"', '"password"'), { line: 1, looks: 'a password set to a plain value', mayBeSent: false }],
    ['on one line with none', STATE_ON_ONE_LINE, { line: 1, looks: STATE, mayBeSent: false }],
    ['on one line behind blanks and a byte order mark, a blank before the colon', `\ufeff \n ${STATE_ON_ONE_LINE.replace('"terraform_version":', '"terraform_version" :')}`, { line: 2, looks: STATE, mayBeSent: false }],
    ['one key a line, with Windows line ends', '{\r\n  "version": 4,\r\n  "terraform_version": "1.9.0"\r\n}', { line: 3, looks: STATE, mayBeSent: false }],
    ['a plan written as JSON', '{"format_version":"1.2","terraform_version":"1.9.0","planned_values":{"root_module":{}}}', { line: 1, looks: STATE, mayBeSent: false }],
  ])('offers no way on for a Terraform state by its form under another name, a text that begins as a JSON object and holds the word of its version: %s', (_, text, seems) => {
    expect(seemsSecret('layout.json', text)).toEqual(seems)
  })

  it.each([
    ['a step that reads the word from a file', `      - run: jq -r '."terraform_version"' version.json`],
    ['a step that is handed it in braces', '      - uses: made-up/setup@v1\n        with: {"terraform_version": "1.5.0"}'],
  ])('lets a workflow through that names the word of a state in quotes: %s', (_, step) => {
    expect(seemsSecret('ci.yml', `name: check\njobs:\n  version:\n    runs-on: ubuntu-latest\n    steps:\n${step}\n`)).toBeNull()
  })

  /** A file as a caller holds it whole: its bytes, what is read of them as it is screened, and how it was cut. */
  function inHand(text: string) {
    const bytes = Buffer.from(text)
    const handed = cutAtBound(bytes, bytes.length)
    return { bytes, read: plainLines(handed.text), cut: handed.cut }
  }

  /** A state that such a caller knows by what stands after what is read. */
  function stateAfterRead(text: string): Seems | null {
    const { bytes, read, cut } = inHand(text)
    return stateFurtherOn(bytes, read, cut)
  }

  /** What such a caller is told of a file named layout.json: what stands after what is read, else what the rule says of what is read. */
  function toldOfWhole(text: string): Seems | null {
    const { bytes, read, cut } = inHand(text)
    return keyFurtherOn(bytes, cut) ?? stateFurtherOn(bytes, read, cut) ?? seemsSecret('layout.json', read)
  }

  it('knows a state by the bytes of the whole file where the word of its version stands after what is read, and only in a text that begins as a JSON object', () => {
    const far = `{\n${'  "a": 1,\n'.repeat(7000)}  "terraform_version": "1.9.0"\n}`
    expect(stateAfterRead(far)).toEqual({ line: 7002, looks: STATE, mayBeSent: false })
    expect(stateAfterRead(far.slice(1))).toBeNull()
    // Within what is read the word is the rule's own to find.
    expect(stateAfterRead('{\n  "terraform_version": "1.9.0"\n}')).toBeNull()
  })

  const WORD_SET = '  "terraform_version": "'

  /** A state with one key a line, longer than what is read: the line of the word begins at byte `at` and has `long` bytes with its end. */
  function stateWithWordAt(at: number, long: number): string {
    const tens = Math.floor((at - 2) / 10) - 1
    const upTo = `  "b": ${'1'.repeat(at - 2 - 10 * tens - 9)},\n`
    return `{\n${'  "a": 1,\n'.repeat(tens)}${upTo}${WORD_SET}${'1'.repeat(long - WORD_SET.length - 3)}",\n  "version": 4\n}\n`
  }

  it.each([
    ['one key a line, as Terraform writes it', 32, 59_930],
    ['a line of 300 bytes', 300, 59_660],
  ])('knows a state wherever the line of its word begins around the end of what is read, at each byte: %s', (_, long, first) => {
    const notKnown: number[] = []
    for (let at = first; at <= HANDED_MOST + 20; at++) {
      const state = stateWithWordAt(at, long)
      expect(Buffer.from(state).indexOf(WORD_SET)).toBe(at)
      const line = state.slice(0, at).split('\n').length
      if (JSON.stringify(toldOfWhole(state)) !== JSON.stringify({ line, looks: STATE, mayBeSent: false })) notKnown.push(at)
    }
    expect(notKnown).toEqual([])
  })

  it('knows a state on one line wherever its word stands around the end of what is read, and one whose first line is two bytes long', () => {
    const notKnown: number[] = []
    for (let at = HANDED_MOST - 40; at <= HANDED_MOST + 5; at++) {
      const state = `{"a":"${'1'.repeat(at - 8)}","terraform_version":"1.9.0","version":4}`
      expect(Buffer.from(state).indexOf('"terraform_version"')).toBe(at)
      if (JSON.stringify(toldOfWhole(state)) !== JSON.stringify({ line: 1, looks: STATE, mayBeSent: false })) notKnown.push(at)
    }
    expect(notKnown).toEqual([])
    expect(toldOfWhole(`{\n"terraform_version":"1.9.0","a":"${'1'.repeat(70_000)}"}`)).toEqual({ line: 2, looks: STATE, mayBeSent: false })
  })

  /** A key that such a caller knows by what stands after what is read. */
  function keyAfterRead(text: string): Seems | null {
    const { bytes, cut } = inHand(text)
    return keyFurtherOn(bytes, cut)
  }

  /** 8,000 lines of a workflow, 64,000 bytes: more than is read. */
  const LONG_WORKFLOW = 'name: x\n'.repeat(8000)

  it.each<[string, string, number]>([
    ['a key under 8,000 lines', `${LONG_WORKFLOW}${KEY_LINE}\nTUFERS1VUA==\n`, 8001],
    ['a key inside a YAML block, with Windows line ends', `${LONG_WORKFLOW}key: |\r\n  ${KEY_LINE}\r\n  TUFERS1VUA==\r\n`, 8002],
    ['a key inside a JSON string on one line', `${LONG_WORKFLOW}{"private_key": "${KEY_LINE}\\nTUFERS1VUA==\\n"}`, 8001],
    ['the block of a PGP private key', `${LONG_WORKFLOW}\n${PGP_LINE}\n\nTUFERS1VUA==`, 8002],
    ['a PuTTY key file', `${LONG_WORKFLOW}${PUTTY_LINE}\nEncryption: none`, 8001],
    ['a key as ssh.com writes it', `${LONG_WORKFLOW}${SSH_COM_LINE}\nTUFERS1VUA==`, 8001],
    ['a key whose kind is named with a digit', `${LONG_WORKFLOW}${DIGIT_LINE}\nTUFERS1VUA==`, 8001],
  ])('knows a private key by the bytes of the whole file where its first line stands after what is read, and says its line: %s', (_, text, line) => {
    expect(keyAfterRead(text)).toEqual(keyOn(line))
    expect(toldOfWhole(text)).toEqual(keyOn(line))
  })

  it('finds no key after what is read in a text that only speaks of one, names a PuTTY key file inside a line, or was read whole', () => {
    expect(keyAfterRead(`${LONG_WORKFLOW}# change the PRIVATE KEY of the build machine every month\n`)).toBeNull()
    expect(keyAfterRead(`${LONG_WORKFLOW}The file begins "${PUTTY_LINE}".\n`)).toBeNull()
    expect(keyAfterRead(`name: x\n${KEY_LINE}\n`)).toBeNull()
  })

  it('knows a private key whose first line the end of what is read splits, wherever on one long line it begins, at each byte', () => {
    const notKnown: number[] = []
    for (let at = HANDED_MOST - 60; at <= HANDED_MOST + 5; at++) {
      const text = `key: "${'x'.repeat(at - 6)}${KEY_LINE}\\nTUFERS1VUA==${'x'.repeat(10_000)}"`
      expect(Buffer.from(text).indexOf(KEY_LINE)).toBe(at)
      if (JSON.stringify(toldOfWhole(text)) !== JSON.stringify(keyOn(1))) notKnown.push(at)
    }
    expect(notKnown).toEqual([])
  })

  it('makes no text of a file that does not hold the words of a key after what is read, and of one that holds them a text of 128 bytes around each place', () => {
    const none = inHand('a'.repeat(32 * 1024 * 1024))
    expect([unitsAsked(() => keyFurtherOn(none.bytes, none.cut)), timesAsked(() => keyFurtherOn(none.bytes, none.cut))]).toEqual([0, 0])
    // Each place: 64 bytes before it and 64 from it on are screened, and the line they make is asked for the mark of a key.
    const places = 100_000
    const words = inHand(`${'a'.repeat(HANDED_MOST + 64)}${'PRIVATE KEY'.repeat(places)}${'a'.repeat(64)}`)
    expect(keyFurtherOn(words.bytes, words.cut)).toBeNull()
    expect(unitsAsked(() => keyFurtherOn(words.bytes, words.cut))).toBe(places * 2 * 128)
  })

  it('says the line and what it looks like, never the value, and of the two kinds with no way on that there is none', () => {
    const said = seemsSecretSays('ci-db.yml', seemsSecret('ci-db.yml', fixtureText('ci-db.yml'))!, 'Claude Code')
    expect(said).toBe('"ci-db.yml" seems to hold a secret (line 13: a password set to a plain value). Nothing was sent to Claude Code.')
    expect(seemsSecretSays('prod.env', seemsSecret('prod.env', 'x: 1')!, 'Kiro')).toBe('"prod.env" seems to hold a secret (its name: a file of settings for a program). Nothing was sent to Kiro.')
    expect(seemsSecretSays('prod.tfstate', seemsSecret('prod.tfstate', '{}')!, 'Kiro')).toBe(
      `"prod.tfstate" seems to hold a secret (its name: ${STATE}). Nothing was sent to Kiro. A Terraform state and a private key's file are never handed to an agent: there is no way to send this one.`,
    )
  })

  it('reads a file with Windows line ends like any other: the carriage return is white space', () => {
    expect(seemsSecret('a.yml', 'name: x\r\n  POSTGRES_PASSWORD: postgres\r\n')).toEqual(onLine(2, 'a password set to a plain value'))
    expect(seemsSecret('a.yml', 'name: x\r\n  password: ${{ secrets.DB_PASSWORD }}\r\n  password:\r\n')).toBeNull()
  })
})

/** A file's verdict as the two tables below name it: where and what, or that it passes. */
describe('the address of a kept secret says where it is kept, and is no value', () => {
  // Made up and put together here, as every value below is: an address as a file names a kept secret, and a value that no file of the repository holds whole.
  const address = (...parts: string[]): string => ['arn', 'aws', 'secretsmanager', ...parts].join(':')
  const ADDRESS = address('eu-north-1', '111122223333', 'secret', 'depot/sorter-AbCdEf')
  const MADE = ['Made4Up', 'ledger', '7731'].join('-')
  const text = (lines: readonly string[]): string => `${lines.join('\n')}\n`

  /** What names the address, the file's name, its lines, and the line of the address. */
  const FORMS: readonly [string, string, readonly string[], number][] = [
    ['the secrets of a task in a Terraform file', 'depot.tf', ['resource "depot_task" "sorter" {', '  definitions = jsonencode([{', `    secrets = [{ name = "SORTER_PASSWORD", valueFrom = "${ADDRESS}" }]`, '  }])', '}'], 3],
    ['one key of a kept secret in a Terraform file', 'depot.tf', ['resource "depot_task" "sorter" {', '  definitions = jsonencode([{', `    secrets = [{ name = "SORTER_PASSWORD", valueFrom = "${ADDRESS}:password::" }]`, '  }])', '}'], 3],
    ['a policy in a Terraform file', 'depot.tf', ['data "depot_policy" "sorter" {', '  statement {', `    resources = ["${address('*', '*', 'secret', 'depot/*')}"]`, '  }', '}'], 3],
    ['a policy in a template', 'stack.yml', ['Resources:', '  SorterPolicy:', '    Properties:', `      Resource: !Sub ${address('${AWS::Region}', '${AWS::AccountId}', 'secret', 'depot/*')}`], 4],
    ['the secrets of a task in a template', 'stack.yml', ['Resources:', '  SorterTask:', '    Properties:', '      Secrets:', '        - Name: SORTER_PASSWORD', `          ValueFrom: ${ADDRESS}`], 6],
    ['a step of a workflow that fetches kept secrets', 'deploy.yml', ['with:', '  secret-ids: |', `    SORTER, ${ADDRESS}`], 3],
  ]

  it.each(FORMS)('%s is let through', (_, name, lines) => {
    expect(seemsSecret(name, text(lines))).toBeNull()
  })

  it.each(FORMS)('%s: a password set after the address on its line is a find there, and is in no answer', (_, name, lines, at) => {
    const seems = seemsSecret(name, text(lines.map((line, i) => (i === at - 1 ? `${line} password: ${MADE}` : line))))
    expect(seems).toEqual(onLine(at, 'a password set to a plain value'))
    expect(JSON.stringify(seems)).not.toContain(MADE)
    expect(seemsSecretSays(name, seems!, 'any agent')).not.toContain(MADE)
  })

  it.each<[string, string, string]>([
    ['a name that a colon begins', `:password: ${MADE}`, 'a password'],
    ['a name between two colons that stands in no address', `sorter:password:${MADE}`, 'a password'],
    ['a name behind a word that only begins as an address does', `arn:password:${MADE}`, 'a password'],
    ['a name behind an address that a blank has ended', `${ADDRESS} :token:${MADE}`, 'a token'],
    ['a token behind a colon and set by an equals sign', `//registry.example.com/:_authToken=${MADE}`, 'a token'],
    ['a map on one line', `depot: {user:sorter,password:${MADE}}`, 'a password'],
    ['a token in what a web address asks', `in: https://depot.example.com/in?user=sorter&token=${MADE}`, 'a token'],
  ])('%s stays a find', (_, line, looks) => {
    expect(second(line)).toEqual(onLine(2, `${looks} set to a plain value`))
  })

  describe('the text that a command is handed to keep there is a value', () => {
    const PUT = 'aws secretsmanager put-secret-value'
    /** The command on one line: the secret by its address or by a name, and what the option is handed. */
    const put = (handed: string, secret = ADDRESS): string => `${PUT} --secret-id ${secret} --secret-string ${handed}`
    const VARIABLE = '"$SORTER_KEPT"'

    it.each<[string, string, readonly string[], number]>([
      ['on one line, the secret by its address', 'deploy.sh', [put(MADE)], 1],
      ['on one line, the secret by its name', 'deploy.sh', [put(MADE, 'depot/sorter')], 1],
      ['in quotation marks', 'deploy.sh', [put(`"${MADE}"`)], 1],
      ['joined to the option by an equals sign', 'deploy.sh', [`${PUT} --secret-id ${ADDRESS} --secret-string=${MADE}`], 1],
      ['folded over three lines, the secret by its address', 'deploy.sh', [`${PUT} \\`, `  --secret-id ${ADDRESS} \\`, `  --secret-string ${MADE}`], 3],
      ['folded over three lines, the secret by its name', 'deploy.sh', [`${PUT} \\`, '  --secret-id depot/sorter \\', `  --secret-string ${MADE}`], 3],
      ['folded, the option first on its line', 'deploy.sh', [`${PUT} --secret-id ${ADDRESS} \\`, `--secret-string ${MADE}`], 2],
      ['a step of a workflow', 'deploy.yml', [`      - run: ${put(MADE)}`], 1],
      ['a folded step of a workflow', 'deploy.yml', ['      - run: >-', `          ${PUT} --secret-id ${ADDRESS}`, `          --secret-string ${MADE}`], 3],
    ])('%s: a find on the line of the option, and the value is in no answer', (_, name, lines, at) => {
      const seems = seemsSecret(name, text(lines))
      expect(seems).toEqual(onLine(at, 'a password handed to a command'))
      expect(JSON.stringify(seems)).not.toContain(MADE)
      expect(seemsSecretSays(name, seems!, 'any agent')).not.toContain(MADE)
    })

    it.each<[string, readonly string[]]>([
      ['a pointer at a file', [put('file:///srv/depot/kept.json')]],
      ['a pointer at a file of bytes, in quotation marks', [put('"fileb:///srv/depot/kept.bin"')]],
      ['a variable of the shell', [put(VARIABLE)]],
      ['a variable in braces', [put('"${SORTER_KEPT}"')]],
      ['what another command prints', [put('"$(cat /srv/depot/kept.txt)"')]],
      ['an expression of a workflow', [`          --secret-string ${'${{ secrets.SORTER }}'}`]],
      ['a folded command with a variable', [`${PUT} \\`, `  --secret-id ${ADDRESS} \\`, `  --secret-string ${VARIABLE}`]],
      ['a command that reads the secret', [`aws secretsmanager get-secret-value --secret-id ${ADDRESS} --query SecretString --output text`]],
    ])('%s is let through', (_, lines) => {
      expect(seemsSecret('deploy.sh', text(lines))).toBeNull()
    })
  })
})

function verdict({ name, text }: MadeFile): string {
  const seems = seemsSecret(name, text)
  if (seems === null) return `${name}: passes`
  return `${name}: ${seems.line === null ? 'its name' : `line ${seems.line}`}, ${seems.looks}${seems.mayBeSent ? '' : ', no way on'}`
}

describe('the rule for a secret on thirty-eight made-up files, as people write them', () => {
  it('stops each of the twenty that hold a secret', () => {
    expect(WITH_A_SECRET.map(verdict)).toEqual([
      'deploy.yml: line 11, a key set to a plain value',
      'ci.yml: line 9, a token sent with a request',
      'test.yml: line 8, a password inside an address',
      'release.yml: line 11, a password handed to a command',
      'docker-compose.yml: line 7, a password set to a plain value',
      'docker-compose.yml: line 8, a password set to a plain value',
      'compose.yaml: line 6, a password inside an address',
      'main.tf: line 6, a password set to a plain value',
      'variables.tf: line 8, a password set to a plain value under its name',
      'terraform.tfstate: line 7, a password set to a plain value, no way on',
      'template.yaml: line 8, a password set to a plain value',
      'template.json: line 6, a password set to a plain value under its name',
      '.env: its name, a file of settings for a program',
      '.env.production: its name, a file of settings for a program',
      'config: line 11, a key set to a plain value',
      'kubeconfig: line 7, a token set to a plain value',
      '.npmrc: line 3, a token set to a plain value',
      '.npmrc: its name, a file that holds the token of a package registry',
      'notify.sh: line 4, a password handed to a command',
      'backup.sh: line 4, a password set to a plain value',
    ])
  })

  it('stops five of the eighteen that hold none, and says which: a test password, a placeholder, a prompt and two names', () => {
    expect(HARMLESS.map(verdict)).toEqual([
      'ci.yml: passes',
      'ci-db.yml: line 13, a password set to a plain value',
      'orders.yml: passes',
      'notes.txt: passes',
      'release.yml: passes',
      'test.yml: line 10, a password inside an address',
      'auth.yml: passes',
      'docker-compose.yml: passes',
      'main.tf: passes',
      'db.tf: passes',
      'template.yaml: passes',
      'deployment.yaml: passes',
      'openapi.yaml: passes',
      'login.sh: line 3, a password set to a plain value',
      '.npmrc: its name, a file that holds the token of a package registry',
      '.env.example: its name, a file of settings for a program',
      'README.md: passes',
      'Jenkinsfile: passes',
    ])
  })
})

describe('the work of the rule for a secret, counted in the units of text its patterns are asked of', () => {
  const N = HANDED_MOST
  /** A text of the bound: `block` again and again, cut at the bound. */
  const fill = (block: string): string => block.repeat(Math.ceil(N / block.length)).slice(0, N)
  /** A secret's name, and three lines of 400 blanks under it: each is read for a value, as far as a line is read for one. */
  const UNDER_A_NAME = `token\n${`${' '.repeat(400)}\n`.repeat(3)}`

  it.each([
    // The seven marks and the names: each is asked of every unit once.
    ['one name of 60,000 letters', 'a'.repeat(N), 8 * N],
    ['one name that holds "token" 12,000 times and is not set', 'token'.repeat(N / 5), 8 * N],
    ['10,000 names that end in "token" and are not set', 'token '.repeat(N / 6), 8 * N],
    ['30,000 lines of one letter', 'a\n'.repeat(N / 2), 8 * (N / 2)],
    ['the first words of a private key and 59,989 capitals after them', `-----BEGIN ${'A'.repeat(N - 11)}`, 8 * N],
    ['an address begun 20,000 times', '://'.repeat(N / 3), 8 * N],
    ['an address with a name of 64 units, a password of 128 and no "@", again and again', fill(`://${'a'.repeat(64)}:${'b'.repeat(128)}`), 8 * N],
    ['"Bearer " and 19 letters, one short of a token, again and again', fill(`Bearer ${'a'.repeat(19)} `), 8 * N],
    // The value is asked three times: of its two quotes, and whether it is a reference.
    ['a password set to 59,990 quotes', `password: ${'"'.repeat(N - 10)}`, 9 * N - 14],
    ['a password set to 59,990 letters', `password: ${'a'.repeat(N - 10)}`, 10 * N - 22],
    // Under a name a line is asked once more, for its first name: nine times for each of its 400 units.
    ['49 names of a secret, each with three lines of 400 blanks under it', UNDER_A_NAME.repeat(49), 49 * (8 * 5 + 3 * 9 * 400)],
    // What a command is handed is read for 200 units: here a reference of 198, asked of its two quotes and found one at its second unit.
    ['a command handed a reference of 198 units, again and again', fill(`curl -u a:\${${'a'.repeat(196)} `), 8 * N + 2 * 198 + 2],
    // The same word after the option of a kept secret is asked of its two quotes twice: whether it points at a file, and whether it is a reference.
    ['the text of a kept secret handed as a reference of 198 units, again and again', fill(`--secret-string \${${'a'.repeat(196)} `), 8 * N + 4 * 198 + 2],
  ])('asks its patterns of each unit ten times at the most, for these texts of the bound: %s', (_, text, units) => {
    expect(text.length).toBeLessThanOrEqual(N)
    expect(unitsAsked(() => seemsSecret('', text))).toBe(units)
  })

  it('asks 60,001 empty lines of no unit, eight times each: the slowest text of the bound is held by the count of its asks', () => {
    const text = '\n'.repeat(N)
    expect(unitsAsked(() => seemsSecret('', text))).toBe(0)
    expect(timesAsked(() => seemsSecret('', text))).toBe(8 * (N + 1) + 8)
  })

  it.each([
    ['a password set to a value of letters and dots', `password = ${'made.'.repeat(N / 5)}`.slice(0, N), 599_982, 12],
    ['one line that opens a heredoc again and again', '<<EOT '.repeat(N / 6), 480_056, 10_016],
    ['60,001 empty lines', '\n'.repeat(N), 56, 8 * (N + 1) + 8],
  ])('under the name of a Terraform file, for these texts of the bound: %s', (_, text, units, asks) => {
    expect(text.length).toBeLessThanOrEqual(N)
    expect(unitsAsked(() => seemsSecret('main.tf', text))).toBe(units)
    expect(timesAsked(() => seemsSecret('main.tf', text))).toBe(asks)
  })

  it('reads no more of a text than an agent is handed: a line past the bound is not looked at', () => {
    const text = `${'a'.repeat(N)}\npassword: hunter2`
    expect(seemsSecret('', text)).toBeNull()
    expect(unitsAsked(() => seemsSecret('', text))).toBe(8 * N)
  })

  it('reads the first 240 and the last 240 units of a name at the most, by eight patterns: what stands between them is not seen', () => {
    const long = 'x'.repeat(100_000)
    expect(unitsAsked(() => seemsSecret(long, ''))).toBe(8 * 2 * (2 * FILE_LIMITS.name))
    expect(unitsAsked(() => seemsSecret(`${' '.repeat(100_000)}${'.'.repeat(100_000)}`, ''))).toBe(0)
    expect(seemsSecret(`${long}.tfstate`, '')).toEqual({ line: null, looks: STATE, mayBeSent: false })
    expect(seemsSecret(`${long}.tfstate${long}`, '')).toBeNull()
  })
})

describe('a name of the table under another spelling', () => {
  /** A mark that nobody sees, by its number. */
  const mark = (number: number): string => String.fromCharCode(number)
  const ENDINGS = ['.pem', '.env', '.tfstate']
  const LONG = [241, 255].flatMap((units) => ENDINGS.map((ending) => `${'x'.repeat(units - ending.length)}${ending}`))

  it.each([
    ['a blank at its end', '.env '],
    ['a blank at its end', 'server.pem '],
    ['a dot at its end', 'server.pem.'],
    ['a dot at its end', 'server.key.'],
    ['a blank in front', ' id_rsa'],
    ['a joiner (U+200C) inside', `id_${mark(0x200c)}rsa`],
    ['a joiner (U+200D) at its end', `.env${mark(0x200d)}`],
    ['a mark of no width (U+200B) and a dot at its end', `deploy.pem${mark(0x200b)}.`],
    ['one more ending', 'key.pem.txt'],
    ['one more ending', 'server.key.bak'],
    ['one more ending', 'prod.tfvars.old'],
    ['one more ending', 'store.p12.bak'],
    ...LONG.map((name): [string, string] => [`${name.length} units`, name]),
  ])('is stopped by its name with %s: %j', (_, name) => {
    expect(seemsSecret(name, '')).toMatchObject({ line: null })
  })

  it('offers no way on for a Terraform state by its name, under each of these spellings', () => {
    const states = ['prod.tfstate ', 'prod.tfstate.', ' prod.tfstate', `prod.tfstate${mark(0x200d)}`, 'prod.tfstate.bak', 'terraform.tfstate.backup.old', `${'x'.repeat(247)}.tfstate`]
    expect(states.map((name) => seemsSecret(name, ''))).toEqual(states.map(() => ({ line: null, looks: STATE, mayBeSent: false })))
  })

  it.each(['server.key.pub', 'cert.pem.sha256', 'talk.key.pdf', 'x.pfx.zip', 'plan.tfvars.md', 'terraform.tfstate.md', 'terraform.tfstate.d'])(
    'lets %s through: one more ending stops a name only where it is the ending of a copy',
    (name) => {
      expect(seemsSecret(name, '')).toBeNull()
    },
  )

  it('stops a copy under each ending of a copy, in any capitals: bak, backup, old, orig, save, copy, tmp, txt', () => {
    const copies = ['bak', 'backup', 'old', 'orig', 'save', 'copy', 'tmp', 'txt'].flatMap((ending) => [`server.key.${ending}`, `prod.tfvars.${ending.toUpperCase()}`, `prod.tfstate.${ending}`])
    expect(copies.map((name) => seemsSecret(name, '')?.line)).toEqual(copies.map(() => null))
  })

  const KEY_FILE: Seems = { line: null, looks: 'a key file', mayBeSent: true }
  const VARIABLES: Seems = { line: null, looks: 'a file of Terraform variables', mayBeSent: true }
  const A_STATE: Seems = { line: null, looks: STATE, mayBeSent: false }

  it.each<[string, Seems]>([
    ...['server.key.1', 'server.key.2', 'server.key.bak~', 'server.key.bak2', 'server.key.backup1', 'server.key.bkp', 'server.key.new', 'server.key.prev', 'key.pem.swp'].map((name): [string, Seems] => [name, KEY_FILE]),
    ...['store.p12.1', 'store.pfx.bak2'].map((name): [string, Seems] => [name, KEY_FILE]),
    ['prod.tfvars.1', VARIABLES],
    ...['terraform.tfstate.1', 'terraform.tfstate.backup.1', 'prod.tfstate.bak2'].map((name): [string, Seems] => [name, A_STATE]),
  ])('stops %s, a numbered or renamed copy, as the file it is a copy of: the same sentence and the same way on', (name, seems) => {
    expect(seemsSecret(name, '')).toEqual(seems)
  })

  it('stops a copy under a tilde, a date of eight digits and the other words of a copy, in any capitals', () => {
    const keys = ['server.key~', 'key.pem~', 'server.key.20261214', 'server.key.sav', 'server.key.temp', 'server.key.bk', 'server.key.back', 'server.key.cpy', 'SERVER.KEY.BKP', 'Store.P12.New', 'server.key.old3~']
    expect(keys.map((name) => seemsSecret(name, ''))).toEqual(keys.map(() => KEY_FILE))
    expect(['prod.tfvars.json.2', 'prod.tfvars~'].map((name) => seemsSecret(name, ''))).toEqual([VARIABLES, VARIABLES])
    const states = ['terraform.tfstate~', 'terraform.tfstate.backup~', 'prod.tfstate.1700000000', 'prod.tfstate.new']
    expect(states.map((name) => seemsSecret(name, ''))).toEqual(states.map(() => A_STATE))
  })

  it('lets a name through whose one more ending is no copy by its form: a date with dashes, an archive, a longer word, more digits than a copy has', () => {
    const passing = ['server.key.2024-12-01', 'server.key.gz', 'server.key.zip', 'terraform.tfstate.gz', 'server.key.newer', 'server.key.bak12345', 'server.key.12345678901']
    expect(passing.map((name) => seemsSecret(name, ''))).toEqual(passing.map(() => null))
  })

  it('trusts no word of a name: public.key.txt is stopped as key.pem.txt is', () => {
    expect(['public.key.txt', 'key.pem.txt'].map((name) => seemsSecret(name, ''))).toEqual([1, 2].map(() => ({ line: null, looks: 'a key file', mayBeSent: true })))
  })

  it('lets a name through that only holds an ending of the table: a second ending after the one more, a longer word, a harmless neighbour', () => {
    const passing = ['key.pem.txt.md', 'keynote.pemx', 'server.key.backup-of-may', 'notes.md', 'index.html', 'report.pdf ']
    expect(passing.map((name) => seemsSecret(name, ''))).toEqual(passing.map(() => null))
  })
})

describe('what is never sent with a message of a chat', () => {
  const never = (line: number | null, looks: string): Seems => ({ line, looks, mayBeSent: false })
  const SOFTER = 'password: made-up-not-real'

  it('answers for a name of a private key, of a key file and of a Terraform state, and for no other name of the table', () => {
    expect(neverSent('id_rsa')).toEqual(never(null, 'a private key'))
    expect(neverSent('server.pem')).toEqual(never(null, 'a key file'))
    expect(neverSent('prod.tfstate.backup')).toEqual(never(null, STATE))
    const others = ['.env', 'prod.tfvars', 'credentials.json', '.npmrc', 'kubeconfig', 'notes.md']
    expect(others.map((name) => neverSent(name))).toEqual(others.map(() => null))
  })

  it('answers the private key of a name that the rule answers as a file of settings', () => {
    expect(seemsSecret('id_rsa.env', '')).toEqual({ line: null, looks: 'a file of settings for a program', mayBeSent: true })
    expect(neverSent('id_rsa.env')).toEqual(never(null, 'a private key'))
  })

  it('reads a name by the spellings of the rule: its last units, and without a mark of no width', () => {
    expect(neverSent(`${'n'.repeat(251)}.pem`)).toEqual(never(null, 'a key file'))
    expect(neverSent(`prod.tfstate${String.fromCodePoint(0x200b)}`)).toEqual(never(null, STATE))
  })

  it('answers the line of a private key and the line of a Terraform state by its form, whatever an earlier line holds', () => {
    expect(neverSent('notes.md', [SOFTER, 'made up', KEY_LINE].join('\n'))).toEqual(never(3, 'a private key'))
    const state = ['{', '  "password": "made-up",', '  "terraform_version": "1.9.0"', '}'].join('\n')
    expect(seemsSecret('layout.json', state)).toEqual({ line: 2, looks: 'a password set to a plain value', mayBeSent: false })
    expect(neverSent('layout.json', state)).toEqual(never(3, STATE))
    expect(neverSent('prod.tfstate', [KEY_LINE, state].join('\n'))).toEqual(never(1, 'a private key'))
  })

  it('answers null for a text with a password alone', () => {
    expect(neverSent('notes.md', `${SOFTER}\n`)).toBeNull()
  })

  it('asks its one pattern of each unit of the text once, and reads no more than the bound', () => {
    expect(unitsAsked(() => neverSent('', 'a'.repeat(HANDED_MOST)))).toBe(HANDED_MOST)
    expect(unitsAsked(() => neverSent('', `${'a'.repeat(HANDED_MOST)}\n${KEY_LINE}`))).toBe(HANDED_MOST)
    expect(neverSent('', `${'a'.repeat(HANDED_MOST)}\n${KEY_LINE}`)).toBeNull()
  })
})

describe('the rule reads a text as far as its caller says, in units of the text', () => {
  const FAR = 3 * HANDED_MOST
  /** 4,000 lines of a workflow with no find: 72,000 units, so the line after them stands behind what an agent is handed. */
  const ABOVE = 'run: echo made up\n'.repeat(4_000)
  const PASSWORD = `${ABOVE}password: hunter2\n`
  const KEY = `${ABOVE}${KEY_LINE}\n`
  /** A Terraform state whose word of its version is the last of 4,000 keys. */
  const SORTED_STATE = `{\n${'"a": "made up",\n'.repeat(4_000)}"terraform_version": "1.9.0"\n}`
  const never = (line: number, looks: string): Seems => ({ line, looks, mayBeSent: false })

  it('with the figure of a caller, a password, a private key and the word of a Terraform state on line 4,001 and after are answered with their lines', () => {
    expect(ABOVE.length).toBeGreaterThan(HANDED_MOST)
    expect(seemsSecret('notes.yml', PASSWORD, true, FAR)).toEqual(onLine(4_001, 'a password set to a plain value'))
    expect(seemsSecret('notes.md', KEY, true, FAR)).toEqual(never(4_001, 'a private key'))
    expect(neverSent('notes.md', KEY, FAR)).toEqual(never(4_001, 'a private key'))
    expect(seemsSecret('layout.json', SORTED_STATE, true, FAR)).toEqual(never(4_002, STATE))
    expect(neverSent('layout.json', SORTED_STATE, FAR)).toEqual(never(4_002, STATE))
  })

  it('with no figure, the same texts are read as far as an agent is handed', () => {
    expect([seemsSecret('notes.yml', PASSWORD), seemsSecret('notes.md', KEY), neverSent('notes.md', KEY), seemsSecret('layout.json', SORTED_STATE), neverSent('layout.json', SORTED_STATE)]).toEqual([null, null, null, null, null])
    expect(unitsAsked(() => seemsSecret('', PASSWORD))).toBe(unitsAsked(() => seemsSecret('', PASSWORD.slice(0, HANDED_MOST))))
  })

  it('a line behind the figure of the caller is not looked at', () => {
    const text = `${'a'.repeat(FAR)}\npassword: hunter2`
    expect(seemsSecret('', text, true, FAR)).toBeNull()
    expect(neverSent('', `${'a'.repeat(FAR)}\n${KEY_LINE}`, FAR)).toBeNull()
    expect(unitsAsked(() => seemsSecret('', text, true, FAR))).toBe(8 * FAR)
  })
})

describe('the work of the rule at the bound of a file of a chat message, each text judged once', () => {
  const M = CHECKED_MOST
  const units = (text: string): number => unitsAsked(() => seemsSecret('', text, true, M))

  it('the bound is 2 MB, counted in bytes of a file: a text made of them has no more units', () => {
    expect(M).toBe(2 * 1024 * 1024)
    expect(new TextDecoder().decode(new TextEncoder().encode(String.fromCodePoint(0x1f511, 0xe9, 0x61))).length).toBeLessThanOrEqual(7)
  })

  it('asks its patterns of each unit eight times for one name of 2 MB, and ten times at the most for a password set to 2 MB of letters', () => {
    expect(units('a'.repeat(M))).toBe(8 * M)
    expect(units(`password: ${'a'.repeat(M - 10)}`)).toBe(10 * M - 22)
  })

  it('asks its patterns of each unit ten times at the most for a Terraform state by its form of 2 MB, and one pattern once more for the line that says why', () => {
    const state = `{"terraform_version": "1.9.0", "password": "${'a'.repeat(M - 60)}"}`
    expect(seemsSecret('', state, true, M)).toMatchObject({ line: 1, mayBeSent: false })
    expect(neverSent('', state, M)).toEqual({ line: 1, looks: STATE, mayBeSent: false })
    expect(units(state)).toBeLessThanOrEqual(10 * M)
    expect(unitsAsked(() => neverSent('', state, M))).toBe(state.length)
  })

  it('asks 2,097,153 empty lines of no unit, eight times each', { timeout: 120_000 }, () => {
    const asks = timesAsked(() => seemsSecret('', '\n'.repeat(M), true, M))
    expect(asks).toBe(8 * (M + 1) + 8)
  })
})
