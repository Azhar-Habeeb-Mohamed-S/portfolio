# Client setup guide

The frontend is on `main`, and the owner reported running the Supabase
migration in the live SQL Editor and subsequently saving a Like successfully.
The cause of an earlier failure remains unconfirmed. See
[`SUPABASE.md`](SUPABASE.md) for setup and security checks.

Do them in order.

---

## 1. Review the Supabase configuration

The tracked configuration contains a public publishable key for the existing
shared counter. A publishable key is intended for browser use; its presence in
the repository alone is not a reason to rotate it. Never use a secret or
service-role key in the browser.

1. Open <https://supabase.com/dashboard> and select the project.
2. Go to **Project Settings → API**.
3. Check that the project and publishable key match the intended deployment.
   Rotate credentials if they are compromised, and coordinate updates to the
   generated configuration and deployment settings.

---

## 2. Run the read-only security audit

This checks the database configuration without changing it. The public counter
uses best-effort rate limiting, not per-account authentication.

1. In Supabase, open **SQL Editor → New query**.
2. Paste the query from [`SUPABASE.md`](SUPABASE.md#security-notes) (section
   "Security notes") and click **Run**.
3. Check the results:
   - `rls_enabled` = **true**
   - exactly one policy called `Anyone can read the like count`, with `cmd` =
     `SELECT`
   - `anon` and `authenticated` have **SELECT only** — no INSERT, UPDATE,
     DELETE or ALL
   - both RPCs show `security_definer` = **true** and grant execution to the
     intended roles

Separately check that `like_rate` and `like_operations` have RLS enabled and
no direct public, anonymous or authenticated access; the audit query does not
check those tables.

If anything differs, investigate and correct it before deploying.

---

## 3. Configure Vercel if needed

Vercel uses the public defaults unless environment overrides are configured.
To use a different Supabase project, set these values in the Vercel project:

| Name                | Value               |
| ------------------- | ------------------- |
| `SUPABASE_URL`      | The project URL     |
| `SUPABASE_ANON_KEY` | The publishable key |

---

## 4. Check GitHub Pages

Pages publishes the tracked `main` branch directly and does not generate
configuration from Actions secrets. The frontend requests the ElevenLabs
eligibility API from Vercel; verify the configured Vercel URL is publicly
reachable. The owner confirmed that the widget worked on GitHub Pages; check
it again after changes to the integration.

---

## 5. Publish future changes

Review and validate intended changes before pushing. Pushing `main` may
publish both Vercel and Pages. From the project folder:

```powershell
git status
```

Do not push a partial or unvalidated state.

---

## 6. Verify the deployment

1. Open the repository's **Actions** tab and check the CI status. Runs marked
   `action_required` may need investigation by a repository owner.
2. Check the Vercel deployment and the branch-based Pages deployment.
3. Open <https://azhar-habeeb-mohamed-s.github.io/portfolio/> and hard-reload
   with `Ctrl+F5` (GitHub Pages caches for a few minutes).
4. Check on the live site:
   - the name, bio and `©2027` appear near the top;
   - the intentionally retained `xxx` placeholders appear as expected;
   - the two hairlines animate in when you scroll;
   - the clock shows the current Hong Kong time and the hands move;
   - the heart button loads the shared count, toggles, and survives a reload;
   - an unavailable shared counter displays an error instead of silently
     switching to a local count.

---

## 7. Optional: run the site locally

```powershell
npm ci
npm run config                   # uses public defaults unless overridden
python -m http.server 8123
```

Open <http://127.0.0.1:8123/index.html>. The `.env` file is gitignored.

Useful commands:

```powershell
npm run check        # lint + format check + tests + structure checks
npm run check:likes  # required like-button health check
npm run test:browser # Chromium and WebKit, when installed
npm run format       # auto-format all source files
```

---

## Quick reference — what changed

- The site uses public browser configuration; database RLS and RPC permissions
  are the security boundary.
- Vercel is primary; Pages is a limited static secondary deployment.
- Monitor the Like button and investigate if the reported failure recurs.
