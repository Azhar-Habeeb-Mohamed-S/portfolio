# Portfolio

A one-page personal portfolio — a hand-built static clone of
<https://powerful-herring-025226.framer.app/> for Azhar Habeeb Mohamed S.

Vercel is the primary deployment. The
[GitHub Pages site](https://azhar-habeeb-mohamed-s.github.io/portfolio/) is a
limited secondary version.

---

## Overview

The **published site is fully static**: plain HTML, CSS and JavaScript, with no
framework, no build step and no runtime dependencies. Local tooling (lint,
format, tests) uses npm packages, but none of it ships to the browser.

| File                           | Purpose                                                                        |
| ------------------------------ | ------------------------------------------------------------------------------ |
| `index.html`                   | All page content, one commented section per page section.                      |
| `styles.css`                   | All styling, responsive rules and reduced-motion support. No remote `@import`. |
| `script.js`                    | Clock, Hong Kong weather, scroll-drawn rules, and the like button.             |
| `fonts.css` / `fonts/`         | Local Inter font subsets (42 `.woff2` files).                                  |
| `images/`                      | Project cover poster and favicons.                                             |
| `supabase-config.js`           | Generated browser config with public Supabase defaults.                        |
| `SUPABASE.md`                  | Supabase setup, SQL, security notes and the read-only audit query.             |
| `HANDOVER.md`                  | Full design/implementation reference.                                          |
| `tests/`                       | Unit tests for the clock, rules, like button and ElevenLabs visibility.        |
| `scripts/verify.py`            | Structural sanity checks (HTML, CSS, local assets).                            |
| `scripts/generate-config.js`   | Generates `supabase-config.js` from env vars / `.env`.                         |
| `.github/workflows/ci.yml`     | Lint, tests, structure checks and browser tests on push/PR.                    |
| `.github/workflows/codeql.yml` | Code scanning for JavaScript and Python.                                       |

All asset paths are relative, so the page works from disk, from any static
server, and from the GitHub Pages site root.

The weather display fetches current Hong Kong conditions from Open-Meteo every
15 minutes and is hidden when data is unavailable. The free API is for
non-commercial use; check Open-Meteo's terms before commercial deployment.
Weather data is adapted from [Open-Meteo](https://open-meteo.com/) under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

---

## Local development

```powershell
npm ci                 # install dev tooling once
npm run config         # generate supabase-config.js from .env or public defaults

python -m http.server 8123 --bind 0.0.0.0
# then open http://127.0.0.1:8123/index.html
```

Opening `index.html` directly from disk also works, but a local server is
recommended so network behaviour matches production.

### Scripts

| Command                    | What it does                                                            |
| -------------------------- | ----------------------------------------------------------------------- |
| `npm run lint`             | ESLint (JS), Stylelint (CSS), html-validate (HTML).                     |
| `npm run format`           | Prettier — apply formatting.                                            |
| `npm run format:check`     | Prettier — verify formatting.                                           |
| `npm test`                 | Run Node and Python standard-library tests.                             |
| `npm run test:browser`     | Run Playwright tests in Chromium and WebKit (requires browser engines). |
| `npm run config`           | Write `supabase-config.js` from `.env` / environment.                   |
| `python scripts/verify.py` | HTML structure, CSS braces, local assets, no inline styles/remote CSS.  |
| `npm run check`            | lint + format:check + test.                                             |

CI runs the non-browser checks and Chromium and WebKit browser tests on push
and pull request. Install Playwright browser engines before running the browser
suite locally. CodeQL scans JavaScript and Python on push, pull request and a
weekly schedule.

The JavaScript tests boot the real scripts in a `vm` context with small DOM/fetch
stubs. They cover the clock (including the no-`Intl` fallback), scroll rules, the like
button (success, unlike, exact rollback, zero clamp, local-only, corrupt
storage), pagehide/pageshow lifecycle, the audience cohorts, analytics events
and ElevenLabs widget visibility. Python tests check the info-section list structure.

---

## Analytics

`elevenlabs-loader.js` assigns each page load an `audience_cohort`
(`hk_desktop_1199_plus`: Hong Kong and a browser window at least 1199px wide, otherwise
`mobile_or_non_hk`). Only the first cohort gets the ElevenLabs widget.

Amplitude runs with default autocapture and Session Replay (`sampleRate: 1`).
Custom events: `portfolio_viewed`, `email_clicked` (`method`: `mailto`),
`widget_opened` and `meeting_booked`.

- Set `NEXT_PUBLIC_AMPLITUDE_API_KEY` in the Vercel project settings, and in
  `.env.local` for `vercel dev`. The eligibility API passes it to the browser,
  including on GitHub Pages. Without it, nothing is tracked.
- `meeting_booked` requires a client tool named `meeting_booked` on the
  ElevenLabs agent, with instructions to call it only after a booking succeeds.
  It runs only in a conversation started from the website widget, so test on the
  live site, not from the ElevenLabs dashboard.
  The browser console logs when the tool is registered and runs, and whether
  Amplitude accepted the event.

---

## Supabase likes

The generated configuration has public defaults for the existing shared
counter; the publishable key is not a secret. The browser remembers its own
liked state. If configured Supabase cannot be reached, likes are disabled with
a retry message; an intentionally unconfigured site uses a local counter.

The owner reported running the idempotent-likes migration in the live Supabase
SQL Editor and later confirmed that a Like saved successfully. An earlier save
failure's cause was not confirmed. See [`SUPABASE.md`](SUPABASE.md) for setup,
rollback and security checks. Never put a service-role key in the site.

---

## Deployment

Vercel builds and serves the primary site, including the ElevenLabs eligibility
API. GitHub Pages publishes the tracked `main` branch directly; it does not
generate configuration from Actions secrets or serve the API itself. The
frontend requests the API from the Vercel URL in the repository
homepage metadata; the API permits requests from the Pages origin. Verify that
the Vercel URL is publicly reachable and update `elevenlabs-loader.js` if it
changes. The owner confirmed that the widget worked on GitHub Pages; verify it
again after changes to the integration. Pushing to `main` can publish both
versions.

> GitHub Pages and browsers cache HTML/CSS for a few minutes. Hard-reload
> (`Ctrl+F5`) when verifying a deployment.

---

## Design and accessibility notes

The layout is flexbox throughout, mirroring the original Framer export. The
`.rt--*` classes use fractional `flex-grow` values (with `width: 1px`) to divide
columns exactly as the original does. Breakpoints are desktop ≥ 1200px,
tablet 600–1199.98px, mobile ≤ 599.98px.

- Images have descriptive `alt` text; the clock face is a labelled `role="img"`.
- The digital clock uses `role="timer" aria-live="off"` so assistive tech can
  read it on demand **without** announcing the time every second.
- The hairline rules skip their transition under `prefers-reduced-motion`.
- Timers and listeners are suspended on `pagehide` and restored on `pageshow`
  (so browser back/forward-cache restoration still works).
- Some visible `xxx` copy placeholders remain intentionally. Media includes
  local assets and externally hosted images; see [`HANDOVER.md`](HANDOVER.md).
