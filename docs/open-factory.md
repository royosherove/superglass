# Factory folders in the Open Factory Spec

Superglass looks at a software factory written in the
[Open Factory Spec](https://github.com/warpdotdev/open-factory-spec), version 0.1, and says what its folder
holds. No file is opened and nothing in the folder is run.

A factory folder is the folder that holds `factory.yaml`.

```bash
$ superglass new --from-open-factory ./ticket-line --dry-run
A factory folder: 11 files, 4,708 bytes.
factory.yaml; 3 workers: coder, foreman, reviewer; 2 automations; 1 runner; 1 webhook; 1 skill; 1 scorer.
Not read: README.md (not part of the spec).
Nothing was made: a factory folder cannot be drawn yet.
```

With `--json` the answer is `{ folder, files, bytes, holds, notRead, made }`. `files` has each file's path
and size, and `program: true` where the file may be run. `holds` names every worker, automation, runner,
webhook, scorer and benchmark by its folder or file, and every skill by the path of its folder. `notRead`
has, for each reason, a count and the first five paths.

A factory folder cannot be drawn yet: without `--dry-run` the command says so and makes nothing.

## What is looked at

Names, sizes and whether a file may be run. No file is opened, so the answer does not say whether the
factory is valid.

- `factory.yaml` at the top of the folder
- `workers/<name>/worker.md`
- `automations/<name>/automation.md`
- `runners/<name>.yaml` and `webhooks/<name>.yaml`
- `scorers/<name>/scorer.md`
- `benchmarks/<name>/suite.yaml` and `benchmarks/<name>/tasks/<task>.yaml`
- every file under `stages`, under `skills/<skill>` and under `workers/<name>/skills/<skill>`

The command lists the top of the folder and each folder on the way to these files, and no other folder.
Every name that it lists is counted. A name that begins with a dot is only counted.

## What is not read

The answer counts each of these and says so:

- any other file or folder, such as `README.md`
- a symbolic link: no link is followed
- a name that begins with a dot, such as `.git` or `.env`
- a file that you name with `--leave-out <path>`, such as `--leave-out skills/ticket-reply/scripts/draft-reply`
- a file of more than 262,144 bytes
- what comes after 400 files, or after 4,194,304 bytes in all
- a folder more than 8 folders deep, and a path of more than 200 characters
- what is neither a file nor a folder, a name that cannot be looked at and a folder that cannot be listed

The names after the first 10,000 are not looked at: the answer says so and does not count them.

## Exit codes

| Exit code | Means |
| --- | --- |
| 0 | the folder was looked at |
| 1 | failed: the folder that the command runs in cannot be entered by its own path, or was moved or replaced meanwhile |
| 2 | the options do not go together |
| 3 | there is no such folder |
| 4 | refused: `--dry-run` was not given; `<folder>` is a link, is not a folder, cannot be looked at or listed, or changed while it was looked at; `factory.yaml` is missing, is a link, is not a file, cannot be looked at or has more than 262,144 bytes; or a path after `--leave-out` names no file that is read |
