# MITSI

MITSI is a browser-based tool for assessing the carbon footprint of an IT service.
It combines the assessment scope, hardware inventory, and energy consumption to
estimate embodied and operational emissions.

## Local development

Use Node.js 24, npm, and Make. No backend or environment file is required.

```sh
git clone git@github.com:EPFL-ENAC/vps-mitsi.git
cd vps-mitsi
make install
make run-frontend
```

Open the URL printed by Quasar, normally <http://localhost:9000>.

Assessment edits are saved automatically in this browser's local storage. **Save**
writes the current draft immediately. The app also supports versioned JSON import
and export for backups and transfers.

## Checks and builds

Run these commands from `frontend/`:

```sh
npm run check
npm run build
```

`npm run check` checks source formatting, source lint, types, and tests. Use
`npm run format` to format source files. Individual commands
are documented in the frontend README. From the repository root, use `make check`,
`make lint`, `make typecheck`, `make test`, `make format-check`, `make format`, or
`make build`.

The production SPA is written to `frontend/dist/spa/`. See the
[frontend README](frontend/README.md) for formatting and deployment details.

## End-to-End Testing (Playwright)

The journey runs against the built SPA, served by `vite preview`, in Chromium,
Edge, Firefox, WebKit, and the Pixel 7 / iPhone 14 profiles.

```sh
make install-e2e   # one-time: npx playwright install (add "msedge" for Edge)
make test-e2e      # headless run across every project
```

`make test-e2e-ui` opens Playwright's UI mode to run or debug a single step, and
`make test-e2e-demo` replays the journey headed and slowed down.

## Deployment

- **Kubernetes:** `.github/workflows/deploy.yml` uses the EPFL ENAC reusable
  deployment workflow on pushes to `dev` and version tags matching `v*.*.*`. It
  builds the `frontend/` Docker context (unprivileged nginx on port 8080, health
  check on `/healthz`).
- **GitHub Pages:** `.github/workflows/pages.yml` builds on pushes to `main` or
  manual dispatch, with `PUBLIC_PATH=/`, and publishes `frontend/dist/spa/`.
