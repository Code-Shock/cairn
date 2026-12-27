# Quickstart

Mark the path. Catch the drift. These instructions cover the local-first development build. The published 0.1.1 CLI uses the older hosted workflow.

Using 0.1.1? [Upgrade from hosted Cairn](upgrade.md) before changing your existing installation.

## 1. Build the CLI

Use Node 22.13+ and pnpm 10.34.4 from the Cairn workspace. Install dependencies and a browser while online.

```bash
pnpm install --frozen-lockfile
pnpm --filter @cairntools/cli exec playwright install chromium
cd cli
pnpm pack
npm install -g ./cairntools-cli-*.tgz
```

## 2. Initialize your app

Start your app, then run these commands in its repository. No account is required.

```bash
cairn init --dev-url http://localhost:3000
cairn dashboard
```

## 3. Save a flow

Choose New flow and name it home. Replace Welcome with the heading on your home page. Save the YAML below and commit the flow alongside your app.

```yaml
apiVersion: cairntools.com/v1alpha1
kind: Flow
metadata: {name: home}
spec:
  entry: landing
  envs: {dev: {url: http://localhost:3000}}
  nodes:
    landing:
      route: /
      asserts: [{role: heading, name: Welcome}]
```

## 4. Run and review

```bash
cairn validate
cairn run home
cairn history
```

Run history stays on this machine. Change a selector, scan the app and review drift in the dashboard before accepting an edit.

## Optional voice walkthroughs

Provision local OpenAI-compatible services before disconnecting. Use a speech server with POST /v1/audio/transcriptions on port 8080 and a chat server with POST /v1/chat/completions on port 11434. Override CAIRN_SPEECH_PORT, CAIRN_MODEL_PORT, CAIRN_SPEECH_MODEL (whisper-1) and CAIRN_MODEL (llama3.2) to match your installation.

```bash
cairn record login --audio walkthrough.wav
cairn record checkout --text "On the cart screen I see a Checkout button."
```

Review generated selectors and environment URLs before running. Press Control-C to cancel. Failed generations leave existing flows untouched.

## What's next

- [What is graph-driven testing?](https://codeshock.dev/research/cairn/docs/graph-driven-testing) — the model behind everything
- [Voice walkthrough tips](https://codeshock.dev/research/cairn/docs/voice-tips) — how to talk so the LLM gets your flow right the first time
- [Schema reference](schema-reference.md) — every field you can write
- [CLI reference](cli-reference.md) — every command + flag
