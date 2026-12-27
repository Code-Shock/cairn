# Cairn

Keep a user journey in YAML. Run it in Chromium, review the steps locally
and compare selectors with your source when the interface changes.

Use Node.js 22.13 or newer. Install Cairn in your project,
then install Chromium with the matching Playwright version.

```sh
npm install -D @cairntools/cli@0.2.0
npx playwright install chromium
npx cairn init --dev-url http://localhost:3000
npx cairn dashboard
```

Create and save a flow named home.
Run `npx cairn validate`, `npx cairn run home` and `npx cairn history`.
The dashboard opens on loopback. Keep .graphs/.local private. Review flow
URLs and actions before running untrusted files.

Voice file and text import require provisioned local models or explicitly
selected providers. Remote use requires --allow-remote and your own keys.
Never put credentials in project files.

[Upgrade from 0.1.1](https://codeshock.dev/research/cairn/docs/upgrade) · [Guides](https://codeshock.dev/research/cairn/docs) · [GitHub](https://github.com/Code-Shock/cairn) · [Contribute](https://github.com/Code-Shock/cairn/blob/main/CONTRIBUTING.md)

Licensed under Apache-2.0. See LICENSE and NOTICE.
