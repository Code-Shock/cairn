# Quickstart

Mark the path. Catch the drift. Run a user journey in Chromium and inspect each step in a local dashboard. No Cairn account or AI key is required for this example.

Using 0.1.1? [Upgrade from hosted Cairn](upgrade.md) before changing your existing installation.

## 1. Install Cairn from npm

Use Node.js 22.13 or newer. Run these commands in your app directory while online. Pin the local CLI to version 0.2.0 and commit your lockfile so teammates use the same release.

```bash
npm install -D @cairntools/cli@0.2.0
npx playwright install chromium
npx cairn --version
```

Expect `0.2.0`. [View the npm package](https://www.npmjs.com/package/@cairntools/cli) or [browse the Apache-2.0 source on GitHub](https://github.com/Code-Shock/cairn).

## 2. Initialize your app

Start your app and replace the example URL here and in the flow below with its local address. Leave the dashboard running.

```bash
npx cairn init --dev-url http://localhost:3000
npx cairn dashboard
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

Open another terminal in the app directory.

```bash
npx cairn validate
npx cairn run home
npx cairn history
```

Run history stays on this machine. Change a selector, scan the app and review drift in the dashboard before accepting an edit.

## Optional voice walkthroughs

Provision local OpenAI-compatible services before disconnecting. Use a speech server with POST /v1/audio/transcriptions on port 8080 and a chat server with POST /v1/chat/completions on port 11434. Override CAIRN_SPEECH_PORT, CAIRN_MODEL_PORT, CAIRN_SPEECH_MODEL (whisper-1) and CAIRN_MODEL (llama3.2) to match your installation.

```bash
npx cairn record login --audio walkthrough.wav
npx cairn record checkout --text "On the cart screen I see a Checkout button."
```

Review generated selectors and environment URLs before running. Press Control-C to cancel. Failed generations leave existing flows untouched.

## What's next

- [What is graph-driven testing?](https://codeshock.dev/research/cairn/docs/graph-driven-testing) — the model behind everything
- [Voice walkthrough tips](https://codeshock.dev/research/cairn/docs/voice-tips) — how to talk so the LLM gets your flow right the first time
- [Schema reference](schema-reference.md) — every field you can write
- [CLI reference](cli-reference.md) — every command + flag
