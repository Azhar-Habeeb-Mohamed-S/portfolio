#!/usr/bin/env node
"use strict";

/**
 * Like button safety check. Exits with code 1 when the button is broken.
 *
 *   node scripts/check-likes.js dist         a built folder (runs on every Vercel build)
 *   node scripts/check-likes.js https://...  the live site, plus Supabase (runs monthly)
 *
 * It loads the real script.js against a stubbed page, clicks the heart and
 * checks the requests it makes. It never changes the real like count.
 */

const fs = require("node:fs/promises");
const path = require("node:path");
const vm = require("node:vm");

const SUPABASE_URL = "https://hrqdxruhxygaqjwidbun.supabase.co";
const target = process.argv[2] || ".";
const isLive = /^https?:\/\//.test(target);

const ensure = (condition, message) => {
  if (!condition) throw new Error(message);
};
const settle = () => new Promise((resolve) => setImmediate(resolve));

async function request(url, options = {}) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(url, { ...options, signal: AbortSignal.timeout(20000) });
      ensure(response.ok, `${url} answered ${response.status}`);
      return response;
    } catch (error) {
      if (attempt === 3) throw new Error(`${url} failed: ${error.message}`, { cause: error });
      await new Promise((resolve) => setTimeout(resolve, attempt * 5000));
    }
  }
}

async function load(file) {
  if (!isLive) return fs.readFile(path.join(target, file), "utf8");
  const response = await request(`${target.replace(/\/$/, "")}/${file}?check=${Date.now()}`);
  return response.text();
}

/** Stands in for any browser feature the like button does not depend on. */
const anything = new Proxy(function () {}, {
  get(_, key) {
    if (key === "then") return undefined;
    if (key === Symbol.toPrimitive) return () => 0;
    if (key === Symbol.iterator) return () => [][Symbol.iterator]();
    return anything;
  },
  set: () => true,
  apply: () => anything,
  construct: () => anything,
});
const withFallback = (known) =>
  new Proxy(known, { get: (object, key) => (key in object ? object[key] : anything) });

function checkPage(html) {
  const page = html.replace(/<!--[\s\S]*?-->/g, " ");
  const button = page.match(
    /<button\b[^>]*class="[^"]*\blike-button(?![\w-])[^"]*"[^>]*>([\s\S]*?)<\/button>/i,
  );
  ensure(button, "index.html has no <button> with the class like-button");
  ensure(
    /class="[^"]*\blike-count(?![\w-])/.test(button[1]),
    "the like button has no element with the class like-count",
  );
  const position = (file) =>
    page.search(new RegExp(`<script\\b[^>]*src="(?:\\./|/)?${file}(?:\\?[^"]*)?"`, "i"));
  const config = position("supabase-config\\.js");
  const script = position("script\\.js");
  ensure(config !== -1, "index.html does not load supabase-config.js");
  ensure(script !== -1, "index.html does not load script.js");
  ensure(config < script, "supabase-config.js must load before script.js");
}

function readConfig(source) {
  const window = {};
  vm.runInNewContext(source, { window });
  const config = window.AZHAR_SUPABASE || {};
  ensure(config.url === SUPABASE_URL, `supabase-config.js must use ${SUPABASE_URL}`);
  ensure(
    /^(sb_publishable_|eyJ)/.test(config.anonKey || ""),
    "supabase-config.js has no publishable key",
  );
  return config;
}

async function checkBehaviour(source, config) {
  const clicks = [];
  const ready = [];
  const calls = [];
  const count = withFallback({ textContent: "0" });
  const button = withFallback({
    querySelector: () => count,
    addEventListener: (type, listener) => type === "click" && clicks.push(listener),
  });
  const onReady = (type, listener) =>
    ["DOMContentLoaded", "load"].includes(type) && ready.push(listener);
  const find = (selector) => {
    if (String(selector).includes("like-count")) return count;
    return String(selector).includes("like-button") ? button : anything;
  };
  const fetchStub = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    const isLike = String(url).includes("/rpc/adjust_site_likes");
    const count = calls.some((call) => call.url.includes("/rpc/adjust_site_likes")) ? 42 : 41;
    return {
      ok: true,
      status: 200,
      json: async () => (isLike ? { status: "applied", count } : [{ count }]),
    };
  };
  const localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  const document = withFallback({ querySelector: find, addEventListener: onReady });
  const sandbox = {
    document,
    localStorage,
    fetch: fetchStub,
    crypto: { randomUUID: () => "b7ffea48-0752-4c36-aad0-15a130e38712" },
    window: withFallback({
      AZHAR_SUPABASE: config,
      document,
      localStorage,
      fetch: fetchStub,
      addEventListener: onReady,
    }),
    console: { log() {}, info() {}, warn() {}, error() {} },
  };
  for (const name of [
    "navigator location history screen performance sessionStorage matchMedia getComputedStyle",
    "addEventListener removeEventListener setTimeout clearTimeout setInterval clearInterval",
    "requestAnimationFrame cancelAnimationFrame requestIdleCallback IntersectionObserver",
    "ResizeObserver MutationObserver CustomEvent Event Image Audio URL URLSearchParams",
    "AbortController HTMLElement Element customElements",
  ].flatMap((line) => line.split(" "))) {
    sandbox[name] = anything;
  }

  vm.runInNewContext(source, sandbox, { filename: "script.js", timeout: 5000 });
  for (const listener of ready) await listener({});
  await settle();
  ensure(String(count.textContent) === "41", "script.js does not show the shared like count");

  ensure(clicks.length > 0, "script.js does not react to clicks on the like button");
  for (const listener of clicks) await listener(anything);
  await settle();
  const like = calls.find(
    (call) => call.url === `${SUPABASE_URL}/rest/v1/rpc/adjust_site_likes_once`,
  );
  ensure(like, "clicking the like button does not save to Supabase");
  ensure(
    like.init.method === "POST" &&
      JSON.parse(like.init.body).p_delta === 1 &&
      JSON.parse(like.init.body).p_operation_id === "b7ffea48-0752-4c36-aad0-15a130e38712",
    "clicking the like button sends the wrong request",
  );
  ensure(like.init.headers?.apikey === config.anonKey, "the like request is missing the key");
  ensure(String(count.textContent) === "42", "script.js does not show the saved like count");
}

async function checkSupabase(config) {
  const headers = { apikey: config.anonKey, "Content-Type": "application/json" };
  const read = await request(`${SUPABASE_URL}/rest/v1/site_likes?id=eq.1&select=count`, {
    headers,
  });
  const rows = await read.json();
  ensure(Number.isInteger(rows[0]?.count), "Supabase has no like counter row");
  // A delta of 0 makes the function return the count without changing it.
  const call = await request(`${SUPABASE_URL}/rest/v1/rpc/adjust_site_likes_once`, {
    method: "POST",
    headers,
    body: JSON.stringify({ p_operation_id: null, p_delta: 0 }),
  });
  const result = await call.json();
  ensure(
    result?.status === "read" && Number.isInteger(result.count),
    "the Supabase like function is broken",
  );
}

async function main() {
  const [html, configSource, script] = await Promise.all(
    ["index.html", "supabase-config.js", "script.js"].map(load),
  );
  checkPage(html);
  const config = readConfig(configSource);
  await checkBehaviour(script, config);
  if (isLive) await checkSupabase(config);
  console.log(`Like button check passed for ${target}`);
}

main().catch((error) => {
  console.error(`LIKE BUTTON CHECK FAILED: ${error.message}`);
  console.error("See .github/copilot-instructions.md for what the like button needs.");
  process.exitCode = 1;
});
