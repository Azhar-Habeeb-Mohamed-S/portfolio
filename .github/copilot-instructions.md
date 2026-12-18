# Instructions for Copilot

This is a plain static site. The footer like button shares one count between all
visitors through Supabase. Do not break it.

Unless the user explicitly asks to change the like button:

- Do not edit `supabase-config.js`, `scripts/generate-config.js`,
  `scripts/check-likes.js`, `scripts/build-vercel.js`, `vercel.json` or
  `.github/workflows/`.
- In `index.html`, keep the `<button class="like-button">` with its
  `<span class="like-count">`. It may be moved or restyled, but keep both class
  names.
- In `index.html`, keep `supabase-config.js` loading before `script.js`.
- In `script.js`, do not change, rename or remove the like button section.

The Supabase publishable key in this repository is meant to be public. Do not
remove it or replace it with a placeholder. Never add a secret or `service_role`
key.

After any change, run `npm run config` and then `npm run check:likes`. If the
check fails, fix the change. Never weaken, skip or delete the check: Vercel runs
it on every build and does not publish a version that fails.
