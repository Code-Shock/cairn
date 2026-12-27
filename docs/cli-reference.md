# CLI reference

Auto-generated from `@cairntools/cli`. Every command + flag the binary accepts is listed below.

> This page is regenerated on every build. Add or change a command in `cli/src/index.js`, not this file.

## `cairn`

Cairn CLI — graph-driven testing for your app.

Version: `0.2.0-rc.1`

## `cairn init`

Initialize Cairn in this repo (writes .graphs/.config.yaml).

```bash
cairn init [options]
```

**Options:**

- `-p, --project-id <id>` — cairn_proj_<id> from the dashboard
- `-t, --team-id <id>` — team_<id> from the dashboard
- `-d, --dev-url <url>` — dev environment URL
- `--force` — overwrite an existing .graphs/.config.yaml

## `cairn validate`

Schema-check all .graphs/*.yaml.

```bash
cairn validate [options]
```

## `cairn providers`

Show or select local, assemblyai (audio) or openrouter (transcript) and review usage

```bash
cairn providers [options]
```

**Options:**

- `--speech <provider>` — 
- `--inference <provider>` — 

## `cairn record`

Import a recorded walkthrough or text using local providers

```bash
cairn record [options] <flow>
```

**Options:**

- `--audio <file>` — Recorded voice walkthrough
- `--text <transcript>` — Written walkthrough
- `--allow-remote` — Send audio to selected AssemblyAI or transcript to selected OpenRouter
- `--force` — Replace an existing flow

## `cairn history`

Print saved local run events as JSON

```bash
cairn history [options]
```

## `cairn run`

Execute a flow.

```bash
cairn run [options] <flow>
```

**Options:**

- `-e, --env <env>` — environment name (matches flow.spec.envs) *(default: `dev`)*
- `-r, --reporter <kind>` — console | json *(default: `console`)*

## `cairn compile`

Emit framework test code from a flow YAML.

```bash
cairn compile [options] <flow>
```

**Options:**

- `-t, --target <framework>` — playwright (V1); cypress/webdriverio V1.5+ *(default: `playwright`)*
- `-o, --out-dir <dir>` — output directory (default: tests/generated)
- `-e, --env <env>` — environment name (matches flow.spec.envs) *(default: `dev`)*

## `cairn reject`

Discard suggested edits without modifying YAML

```bash
cairn reject [options] <flow>
```

## `cairn scan`

Detect drift between .graphs/*.yaml and your code.

```bash
cairn scan [options]
```

**Options:**

- `--json` — Emit a CI drift report

## `cairn accept`

Apply suggested drift patches from .graphs/.cache/suggestions/.

```bash
cairn accept [options] <flow>
```

**Options:**

- `--all-high` — apply every patch with confidence ≥ 0.9
- `--force` — apply every patch regardless of confidence

## `cairn edit`

Open the flow YAML in $EDITOR; auto-validates on exit.

```bash
cairn edit [options] <flow>
```

## `cairn diff`

Structural diff between two flow YAMLs (paths or git-ref:path).

```bash
cairn diff [options] <a> <b>
```

## `cairn dashboard`

Open a private local workspace

```bash
cairn dashboard [options]
```

**Options:**

- `--no-open` — Only print URL

## `cairn export`

Filter an authorized offline snapshot to one owner and project

```bash
cairn export [options] <input> <output>
```

**Options:**

- `--owner <uid>` — 
- `--team <id>` — 
- `--project <id>` — 

## `cairn restore`

Restore a verified project export into the current workspace

```bash
cairn restore [options] <file>
```
