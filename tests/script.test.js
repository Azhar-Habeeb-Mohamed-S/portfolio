/* Dependency-free unit tests for script.js.
 *
 * The site has no framework and no npm dependencies, so the tests load the
 * real script into a vm context with a small stub of the DOM/fetch surface it
 * uses. Run with: node --test tests/
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SCRIPT = fs.readFileSync(path.join(__dirname, "..", "script.js"), "utf8");

/** Let microtasks (fetch .then chains, etc.) settle before asserting. */
const flush = () => new Promise((resolve) => setImmediate(resolve));

/** Minimal element stub: text, classes, attributes, listeners, children. */
function makeElement(options = {}) {
  const classes = new Set();
  const styles = {};
  const attrs = {};
  const listeners = {};

  return {
    textContent: options.textContent ?? "",
    hidden: options.hidden ?? false,
    styles,
    classes,
    attrs,
    listeners,
    style: {
      setProperty(name, value) {
        styles[name] = value;
      },
    },
    classList: {
      toggle(name, force) {
        const add = force === undefined ? !classes.has(name) : force;
        if (add) classes.add(name);
        else classes.delete(name);
        return add;
      },
      contains: (name) => classes.has(name),
    },
    setAttribute(name, value) {
      attrs[name] = value;
    },
    getAttribute(name) {
      return attrs[name] ?? null;
    },
    addEventListener(type, fn) {
      (listeners[type] ??= []).push(fn);
    },
    removeEventListener(type, fn) {
      const arr = listeners[type] ?? [];
      const index = arr.indexOf(fn);
      if (index !== -1) arr.splice(index, 1);
    },
    async dispatch(type) {
      for (const fn of listeners[type] ?? []) await fn();
    },
    getBoundingClientRect() {
      return options.rect ?? { top: 0, bottom: 0 };
    },
    querySelector(selector) {
      return options.children?.[selector] ?? null;
    },
  };
}

/** An Intl stub that returns fixed strings, so clock output is deterministic. */
const stubIntl = {
  DateTimeFormat: class {
    constructor(locale, options) {
      this.options = options;
    }
    format() {
      return this.options.month ? "STUB DATE" : "STUB TIME";
    }
  },
};

const throwingIntl = {
  DateTimeFormat: class {
    constructor() {
      throw new Error("Intl unavailable");
    }
  },
};

const SUPABASE_CONFIG = {
  url: "https://demo.supabase.co",
  anonKey: "eyJ" + "x".repeat(48),
};

/**
 * Boots script.js against stubs and returns handles for assertions.
 * Options: config, storedLike, readRows, readOk, rpcValue, rpcOk, intl, date,
 *          rules (array of rect objects), weather and weather response options.
 */
function boot(options = {}) {
  const {
    config = {},
    storedLike,
    readRows = [{ count: 5 }],
    readOk = true,
    rpcValue = 6,
    rpcOk = true,
    rpcStatus = "applied",
    fetchOverride,
    sharedStore,
    intl = undefined, // undefined disables Intl, exercising the fallback path
    date = "2026-11-18T08:03:05Z",
    rules: ruleRects = [],
    weather = false,
    weatherData = { current: { temperature_2m: 23.6, weather_code: 3, is_day: 1 } },
    weatherOk = true,
    weatherError = false,
  } = options;

  const clockTime = makeElement();
  const clockDate = makeElement();
  const weatherElement = weather ? makeElement({ hidden: true }) : null;
  const weatherTemperature = weather ? makeElement() : null;
  const weatherCondition = weather ? makeElement() : null;
  const hands = {
    ".clock__hand--hour": makeElement(),
    ".clock__hand--minute": makeElement(),
    ".clock__hand--second": makeElement(),
  };
  const clock = makeElement({ children: hands });
  const likeCount = makeElement({ textContent: "0" });
  const likeButton = makeElement({ children: { ".like-count": likeCount } });
  const likeStatus = makeElement({ hidden: true });
  const likeRetry = makeElement({ hidden: true });
  const rules = ruleRects.map((rect) => makeElement({ rect }));

  const fetchCalls = [];
  let currentRows = readRows;
  const fetchStub = async (url, init) => {
    fetchCalls.push({ url, init });
    if (fetchOverride) return fetchOverride(url, init);
    if (new URL(url).hostname === "api.open-meteo.com") {
      if (weatherError) throw new Error("Network unavailable");
      if (!weatherOk) return { ok: false, status: 503 };
      return { ok: true, status: 200, json: async () => weatherData };
    }
    if (url.includes("/rest/v1/site_likes?")) {
      if (!readOk) return { ok: false, status: 500 };
      return { ok: true, status: 200, json: async () => currentRows };
    }
    if (!rpcOk) return { ok: false, status: 500 };
    if (rpcStatus === "applied") currentRows = [{ count: rpcValue }];
    return { ok: true, status: 200, json: async () => ({ status: rpcStatus, count: rpcValue }) };
  };

  const store = sharedStore ?? new Map();
  if (storedLike !== undefined) store.set("azhar-site-like", storedLike);
  const localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, value),
  };

  const intervals = [];
  const frames = [];
  const windowListeners = {};

  const sandbox = {
    document: {
      getElementById: (id) =>
        ({
          "clock-time": clockTime,
          "clock-date": clockDate,
          weather: weatherElement,
          "weather-temperature": weatherTemperature,
          "weather-condition": weatherCondition,
        })[id] ?? null,
      querySelector: (selector) =>
        ({
          ".clock": clock,
          ".like-button": likeButton,
          ".like-status": likeStatus,
          ".like-retry": likeRetry,
        })[selector] ?? null,
      querySelectorAll: (selector) => (selector === ".rule" ? rules : []),
    },
    window: {
      innerHeight: 1000,
      AZHAR_SUPABASE: config,
      addEventListener: (type, fn) => {
        (windowListeners[type] ??= []).push(fn);
      },
      removeEventListener: (type, fn) => {
        const arr = windowListeners[type] ?? [];
        const index = arr.indexOf(fn);
        if (index !== -1) arr.splice(index, 1);
      },
    },
    localStorage,
    fetch: fetchStub,
    crypto: { randomUUID: () => "b7ffea48-0752-4c36-aad0-15a130e38712" },
    AbortController,
    setTimeout,
    clearTimeout,
    Intl: intl,
    Date: class FakeDate extends Date {
      static now() {
        return Date.parse(date);
      }
    },
    setInterval: (fn, ms) => {
      const entry = { fn, ms, active: true };
      intervals.push(entry);
      return entry;
    },
    clearInterval: (entry) => {
      if (entry) entry.active = false;
    },
    requestAnimationFrame: (fn) => {
      frames.push(fn);
      return frames.length;
    },
  };

  vm.runInNewContext(SCRIPT, sandbox);

  return {
    clockTime,
    clockDate,
    hands,
    likeButton,
    likeCount,
    likeStatus,
    likeRetry,
    rules,
    ruleRects,
    fetchCalls,
    store,
    intervals,
    frames,
    windowListeners,
    weatherElement,
    weatherTemperature,
    weatherCondition,
  };
}

/* ------------------------------------------------------------------ */
/* Clock                                                               */
/* ------------------------------------------------------------------ */

test("clock uses Intl formatters when available", () => {
  const { clockTime, clockDate } = boot({ intl: stubIntl });
  assert.equal(clockTime.textContent, "STUB TIME");
  assert.equal(clockDate.textContent, "STUB DATE");
});

test("clock falls back to Date methods when Intl is missing", () => {
  const { clockTime, clockDate, hands } = boot({ intl: undefined });
  assert.equal(clockTime.textContent, "4:03 PM");
  assert.equal(clockDate.textContent, "Nov 18, 2026");
  // 16:03:05 -> hour 4.05 * 30 = 121.5, minute 3.0833 * 6 = 18.5, second 5 * 6 = 30
  assert.equal(hands[".clock__hand--hour"].styles["--angle"], "121.5deg");
  assert.equal(hands[".clock__hand--minute"].styles["--angle"], "18.5deg");
  assert.equal(hands[".clock__hand--second"].styles["--angle"], "30deg");
});

test("clock falls back when the Intl constructor throws", () => {
  const { clockTime, clockDate } = boot({ intl: throwingIntl });
  assert.equal(clockTime.textContent, "4:03 PM");
  assert.equal(clockDate.textContent, "Nov 18, 2026");
});

test("clock shows Hong Kong date and time across UTC midnight", () => {
  for (const intl of [Intl, undefined, throwingIntl]) {
    const { clockTime, clockDate, hands } = boot({ intl, date: "2026-12-31T16:30:45Z" });
    assert.equal(clockTime.textContent, "12:30 AM");
    assert.equal(clockDate.textContent, "Jan 1, 2027");
    assert.equal(hands[".clock__hand--hour"].styles["--angle"], "15deg");
    assert.equal(hands[".clock__hand--minute"].styles["--angle"], "184.5deg");
    assert.equal(hands[".clock__hand--second"].styles["--angle"], "270deg");
  }
});

test("clock tick is registered once a second", () => {
  const { intervals } = boot();
  assert.equal(intervals.length, 1);
  assert.equal(intervals[0].ms, 1000);
});

test("timers and listeners are suspended on pagehide and resumed on pageshow", () => {
  const b = boot({ rules: [{ top: 100, bottom: 120 }] });
  assert.equal(b.intervals[0].active, true);
  assert.equal(b.windowListeners.scroll.length, 1);

  for (const fn of b.windowListeners.pagehide) fn();
  assert.equal(b.intervals[0].active, false, "clock interval is cleared");
  assert.equal(b.windowListeners.scroll.length, 0, "scroll listener is removed");

  for (const fn of b.windowListeners.pageshow) fn();
  assert.equal(b.intervals.length, 2, "a fresh interval starts on bfcache restore");
  assert.equal(b.intervals[1].active, true);
  assert.equal(b.windowListeners.scroll.length, 1, "scroll listener is re-added");
});

/* ------------------------------------------------------------------ */
/* Hong Kong weather                                                   */
/* ------------------------------------------------------------------ */

test("weather shows rounded Celsius and a readable current condition", async () => {
  const b = boot({ weather: true });
  await flush();

  assert.equal(b.weatherElement.hidden, false);
  assert.equal(b.weatherTemperature.textContent, "24°C");
  assert.equal(b.weatherCondition.textContent, "Cloudy");
  assert.match(b.fetchCalls[0].url, /latitude=22\.3193&longitude=114\.1694/);
  assert.match(b.fetchCalls[0].url, /timezone=Asia%2FHong_Kong/);
});

test("clear daytime conditions are shown as sunny", async () => {
  const b = boot({
    weather: true,
    weatherData: { current: { temperature_2m: 21, weather_code: 0, is_day: 1 } },
  });
  await flush();

  assert.equal(b.weatherCondition.textContent, "Sunny");
});

test("weather stays hidden when the request fails or data is invalid", async (t) => {
  for (const options of [
    { weatherOk: false },
    { weatherError: true },
    { weatherData: { current: { temperature_2m: "warm", weather_code: 0 } } },
  ]) {
    await t.test(JSON.stringify(options), async () => {
      const b = boot({ weather: true, ...options });
      await flush();
      assert.equal(b.weatherElement.hidden, true);
    });
  }
});

test("weather refreshes every 15 minutes", async () => {
  const b = boot({ weather: true });
  await flush();
  const weatherTimer = b.intervals.find((interval) => interval.ms === 15 * 60 * 1000);
  assert.ok(weatherTimer);

  weatherTimer.fn();
  await flush();

  assert.equal(
    b.fetchCalls.filter((call) => new URL(call.url).hostname === "api.open-meteo.com").length,
    2,
  );
});

/* ------------------------------------------------------------------ */
/* Rules                                                               */
/* ------------------------------------------------------------------ */

test("rules reveal inside the viewport band and reset when scrolled away", () => {
  const near = { top: 500, bottom: 520 };
  const far = { top: 2000, bottom: 2020 };
  const { rules, windowListeners, frames } = boot({ rules: [near, far] });

  assert.ok(rules[0].classes.has("is-visible"));
  assert.ok(!rules[1].classes.has("is-visible"));

  near.top = -100;
  near.bottom = -80;
  far.top = 700;
  far.bottom = 720;
  for (const fn of windowListeners.scroll ?? []) fn();
  assert.equal(frames.length, 1, "scroll work is batched into one frame");
  frames.pop()();

  assert.ok(!rules[0].classes.has("is-visible"), "rule above the viewport resets");
  assert.ok(rules[1].classes.has("is-visible"), "rule scrolled into the band draws in");
});

/* ------------------------------------------------------------------ */
/* Like button                                                         */
/* ------------------------------------------------------------------ */

test("like uses the server value as authoritative on success", async () => {
  const b = boot({ config: SUPABASE_CONFIG, readRows: [{ count: 5 }], rpcValue: 7 });
  await flush();
  assert.equal(b.likeCount.textContent, "5", "shared count is read on load");

  await b.likeButton.dispatch("click");
  assert.equal(b.likeCount.textContent, "7");
  assert.equal(b.likeButton.attrs["aria-pressed"], "true");
  assert.equal(b.likeButton.attrs["aria-label"], "Unlike this site");
  assert.equal(JSON.parse(b.store.get("azhar-site-like")).count, 7);
  assert.equal(b.fetchCalls.length, 2);
});

test("unlike decrements and restores the label", async () => {
  const b = boot({
    config: SUPABASE_CONFIG,
    storedLike: JSON.stringify({ liked: true, count: 7 }),
    readRows: [{ count: 7 }],
    rpcValue: 6,
  });
  await flush();
  await b.likeButton.dispatch("click");

  assert.equal(b.likeCount.textContent, "6");
  assert.equal(b.likeButton.attrs["aria-pressed"], "false");
  assert.equal(b.likeButton.attrs["aria-label"], "Like this site");
});

test("rejected RPC preserves the previous state and reports the failure", async () => {
  const b = boot({ config: SUPABASE_CONFIG, readRows: [{ count: 5 }], rpcStatus: "rejected" });
  await flush();
  await b.likeButton.dispatch("click");

  assert.equal(b.likeCount.textContent, "5", "optimistic +1 is undone exactly");
  assert.equal(JSON.parse(b.store.get("azhar-site-like")).count, 5);
  assert.equal(b.likeButton.attrs["aria-pressed"], "false");
  assert.match(b.likeStatus.textContent, /not saved/);
});

test("rollback is correct when an optimistic decrement would be clamped at zero", async () => {
  // Regression: the old arithmetic undo did `0 - (-1) === 1`, inventing a like.
  const b = boot({
    config: SUPABASE_CONFIG,
    storedLike: JSON.stringify({ liked: true, count: 0 }),
    readRows: [{ count: 0 }],
    rpcStatus: "rejected",
  });
  await flush();
  await b.likeButton.dispatch("click");

  assert.equal(b.likeCount.textContent, "0");
  assert.equal(JSON.parse(b.store.get("azhar-site-like")).count, 0);
});

test("ambiguous response retries the same operation after refresh", async () => {
  let attempts = 0;
  const operations = [];
  const store = new Map();
  const fetchOverride = async (url, init) => {
    if (url.includes("/rpc/")) {
      operations.push(JSON.parse(init.body));
      if (++attempts === 1) throw new Error("Response lost");
      return { ok: true, json: async () => ({ status: "applied", count: 6 }) };
    }
    return { ok: true, json: async () => [{ count: attempts ? 6 : 5 }] };
  };
  const b = boot({ config: SUPABASE_CONFIG, fetchOverride, sharedStore: store });
  await flush();
  await b.likeButton.dispatch("click");
  assert.equal(b.likeCount.textContent, "5");
  assert.equal(b.likeButton.attrs["aria-pressed"], "false");
  assert.equal(b.likeButton.disabled, true);
  assert.match(b.likeStatus.textContent, /may have been saved/);

  const reloaded = boot({ config: SUPABASE_CONFIG, fetchOverride, sharedStore: store });
  await flush();
  assert.deepEqual(operations[0], operations[1]);
  assert.equal(reloaded.likeCount.textContent, "6");
  assert.equal(reloaded.likeButton.attrs["aria-pressed"], "true");
  assert.equal(JSON.parse(store.get("azhar-site-like")).pending, null);
});

test("reconciling a rejected operation preserves the previous state", async () => {
  const operations = [];
  const fetchOverride = async (url, init) => {
    if (!url.includes("/rpc/")) return { ok: true, json: async () => [{ count: 5 }] };
    operations.push(JSON.parse(init.body));
    if (operations.length === 1) throw new Error("Response lost");
    return { ok: true, json: async () => ({ status: "rejected", count: 5 }) };
  };
  const b = boot({ config: SUPABASE_CONFIG, fetchOverride });
  await flush();
  await b.likeButton.dispatch("click");
  await b.likeRetry.dispatch("click");
  assert.deepEqual(operations[0], operations[1]);
  assert.equal(b.likeCount.textContent, "5");
  assert.equal(b.likeButton.attrs["aria-pressed"], "false");
  assert.equal(b.likeButton.disabled, false);
  assert.match(b.likeStatus.textContent, /not saved/);
  assert.equal(JSON.parse(b.store.get("azhar-site-like")).pending, null);
});

test("initial read prevents clicks until it completes", async () => {
  let resolveRead;
  const b = boot({
    config: SUPABASE_CONFIG,
    fetchOverride: () =>
      new Promise((resolve) => {
        resolveRead = resolve;
      }),
  });
  assert.equal(b.likeButton.disabled, true);
  assert.equal(b.likeStatus.hidden, true);
  await b.likeButton.dispatch("click");
  assert.equal(b.fetchCalls.length, 1);
  resolveRead({ ok: true, json: async () => [{ count: 5 }] });
  await flush();
  assert.equal(b.likeButton.disabled, false);
  assert.equal(b.likeCount.textContent, "5");
});

test("a new like saves without a progress message or a second count read", async () => {
  let resolveWrite;
  const b = boot({
    config: SUPABASE_CONFIG,
    fetchOverride: (url) => {
      if (!url.includes("/rpc/")) {
        return Promise.resolve({ ok: true, json: async () => [{ count: 5 }] });
      }
      return new Promise((resolve) => {
        resolveWrite = resolve;
      });
    },
  });
  await flush();
  const click = b.likeButton.dispatch("click");
  assert.equal(b.likeStatus.hidden, true);
  assert.equal(b.likeButton.disabled, true);
  resolveWrite({ ok: true, json: async () => ({ status: "applied", count: 6 }) });
  await click;
  assert.equal(b.fetchCalls.length, 2);
  assert.equal(b.likeCount.textContent, "6");
  assert.equal(b.likeButton.attrs["aria-pressed"], "true");
  assert.equal(b.likeButton.disabled, false);
  assert.equal(JSON.parse(b.store.get("azhar-site-like")).pending, null);
});

test("recovered operations refresh a potentially stale recorded count", async () => {
  const pending = { id: "b7ffea48-0752-4c36-aad0-15a130e38712", delta: 1 };
  const b = boot({
    config: SUPABASE_CONFIG,
    storedLike: JSON.stringify({ liked: false, count: 5, pending }),
    fetchOverride: async (url) =>
      url.includes("/rpc/")
        ? { ok: true, json: async () => ({ status: "applied", count: 6 }) }
        : { ok: true, json: async () => [{ count: 9 }] },
  });
  await flush();
  assert.equal(b.fetchCalls.length, 2);
  assert.equal(b.likeCount.textContent, "9");
  assert.equal(b.likeButton.attrs["aria-pressed"], "true");
});

test("failed count read disables shared likes and exposes retry", async () => {
  const b = boot({ config: SUPABASE_CONFIG, readOk: false });
  await flush();
  assert.equal(b.likeButton.disabled, true);
  assert.equal(b.likeRetry.hidden, false);
  assert.match(b.likeStatus.textContent, /unavailable/);
  await b.likeButton.dispatch("click");
  assert.equal(b.fetchCalls.length, 1);
});

test("retry recovers after a failed count read", async () => {
  let attempts = 0;
  const b = boot({
    config: SUPABASE_CONFIG,
    fetchOverride: async () => {
      if (++attempts === 1) throw new Error("Network unavailable");
      return { ok: true, json: async () => [{ count: 8 }] };
    },
  });
  await flush();
  assert.equal(b.likeButton.disabled, true);
  await b.likeRetry.dispatch("click");
  assert.equal(b.likeButton.disabled, false);
  assert.equal(b.likeCount.textContent, "8");
  assert.equal(b.likeStatus.hidden, true);
});

test("without config the button uses the local count and makes no requests", async () => {
  const b = boot({ config: {}, storedLike: JSON.stringify({ liked: false, count: 3 }) });
  await flush();
  await b.likeButton.dispatch("click");

  assert.equal(b.likeCount.textContent, "4");
  assert.equal(b.fetchCalls.length, 0);
});

test("missing shared configuration does not overwrite an unresolved operation", async () => {
  const pending = { id: "b7ffea48-0752-4c36-aad0-15a130e38712", delta: 1 };
  const storedLike = JSON.stringify({ liked: false, count: 5, pending });
  const b = boot({ storedLike });
  assert.equal(b.likeButton.disabled, true);
  assert.match(b.likeStatus.textContent, /Restore the shared configuration/);
  await b.likeButton.dispatch("click");
  assert.equal(b.store.get("azhar-site-like"), storedLike);
  assert.equal(b.fetchCalls.length, 0);
});

test("corrupt localStorage cannot break the button", async () => {
  const b = boot({ storedLike: "{not json" });
  await flush();
  assert.equal(b.likeCount.textContent, "0");
  await b.likeButton.dispatch("click");
  assert.equal(b.likeCount.textContent, "1");
});
