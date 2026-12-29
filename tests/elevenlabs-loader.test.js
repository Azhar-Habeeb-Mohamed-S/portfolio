"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const LOADER = fs.readFileSync(path.join(__dirname, "..", "elevenlabs-loader.js"), "utf8");

const flush = async () => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
};

function element(extra = {}) {
  const listeners = {};
  return {
    hidden: true,
    attributes: {},
    listeners,
    addEventListener(type, listener) {
      listeners[type] = listener;
    },
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
    getAttribute(name) {
      return this.attributes[name];
    },
    ...extra,
  };
}

async function boot({
  width = 1440,
  eligible = true,
  origin = "https://portfolio.example",
  apiKey = "test-key",
  trackResult = { code: 200 },
} = {}) {
  const footerLink = element();
  const emailLink = element();
  const scripts = [];
  const widgets = [];
  const requests = [];
  const events = [];
  const identified = {};
  const initArgs = [];
  const plugins = [];
  const logs = [];
  const flushes = [];
  let replayOptions;

  const amplitude = {
    add: (plugin) => plugins.push(plugin),
    init: (...args) => {
      initArgs.push(args);
      return { promise: Promise.resolve() };
    },
    Identify: class {
      set(key, value) {
        this[key] = value;
        return this;
      }
    },
    identify: (identify) => Object.assign(identified, identify),
    flush: () => flushes.push(events.length),
    track: (name, properties) => {
      events.push([name, properties]);
      return { promise: Promise.resolve(trackResult) };
    },
  };
  const selectors = {
    "#elevenlabs-footer-link": footerLink,
    "#email-link": emailLink,
  };
  let observe;
  const documentListeners = {};
  const panel = { open: false };

  vm.runInNewContext(LOADER, {
    window: {
      innerWidth: width,
      location: { origin },
      amplitude,
      sessionReplay: { plugin: (options) => ((replayOptions = options), { name: "replay" }) },
      MutationObserver: class {
        constructor(callback) {
          observe = callback;
        }
        observe() {}
      },
    },
    document: {
      addEventListener: (type, listener, capture) => {
        documentListeners[type] = { listener, capture };
      },
      querySelector: (selector) => selectors[selector] ?? null,
      createElement: (tagName) =>
        element({ tagName, shadowRoot: { querySelector: () => (panel.open ? {} : null) } }),
      head: {
        appendChild(script) {
          scripts.push(script.src);
          setImmediate(() => script.listeners.load());
        },
      },
      body: { appendChild: (widget) => widgets.push(widget) },
    },
    console: {
      info: (...args) => logs.push(["info", ...args]),
      warn: (...args) => logs.push(["warn", ...args]),
      error: (...args) => logs.push(["error", ...args]),
    },
    fetch: async (url) => {
      requests.push(url);
      return { ok: true, json: async () => ({ eligible, amplitudeApiKey: apiKey }) };
    },
  });
  await flush();

  return {
    footerLink,
    emailLink,
    scripts,
    widgets,
    requests,
    events,
    identified,
    initArgs,
    plugins,
    logs,
    flushes,
    documentListeners,
    // The widget's event passes the document (capture) before reaching the widget.
    startCall: (config) => {
      const event = { detail: { config } };
      documentListeners["elevenlabs-convai:call"].listener(event);
      widgets[0]?.listeners["elevenlabs-convai:call"](event);
    },
    replayOptions: () => replayOptions,
    setPanel: (open) => {
      panel.open = open;
      observe();
    },
  };
}

const widgetLoaded = (app) => app.scripts.some((src) => src.includes("elevenlabs"));

test("Pages uses the Vercel eligibility endpoint", async () => {
  const pages = await boot({ origin: "https://azhar-habeeb-mohamed-s.github.io" });
  const primary = await boot();
  assert.deepEqual(pages.requests, [
    "https://portfolio-mu-five-g7pjgnktnh.vercel.app/api/elevenlabs-eligibility",
  ]);
  assert.deepEqual(primary.requests, ["/api/elevenlabs-eligibility"]);
});

test("HK windows of 1199px or wider get the widget", async () => {
  const app = await boot({ width: 1199 });
  assert.equal(app.widgets.length, 1);
  assert.equal(app.footerLink.hidden, false);
  assert.equal(app.identified.audience_cohort, "hk_desktop_1199_plus");
});

test("narrow or non-HK visitors get no widget", async () => {
  for (const visitor of [{ width: 1198 }, { eligible: false }]) {
    const app = await boot(visitor);
    assert.equal(widgetLoaded(app), false);
    assert.equal(app.footerLink.hidden, true);
    assert.equal(app.identified.audience_cohort, "mobile_or_non_hk");
  }
});

test("initialises Amplitude with replay, default autocapture and the cohort", async () => {
  const app = await boot({ eligible: false });
  assert.deepEqual(app.initArgs, [["test-key"]]);
  assert.equal(app.replayOptions().sampleRate, 1);
  const event = await app.plugins[0].execute({ event_type: "session_start" });
  assert.equal(event.event_properties.audience_cohort, "mobile_or_non_hk");
});

test("tracks page views and email clicks", async () => {
  const app = await boot();
  app.emailLink.listeners.click();
  await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(app.events)), [
    ["portfolio_viewed", null],
    ["email_clicked", { method: "mailto" }],
  ]);
});

test("tracks each widget opening once and completed bookings", async () => {
  const app = await boot();
  const widget = app.widgets[0];
  const names = () => app.events.map(([name]) => name).slice(1);

  widget.listeners.pointerdown();
  app.setPanel(true);
  app.setPanel(true);
  const config = {};
  app.startCall(config);
  await flush();
  assert.deepEqual(names(), ["widget_opened"]);

  assert.equal(await config.clientTools.meeting_booked(), "ok");
  await flush();
  assert.equal(app.flushes.length, 1);
  app.setPanel(false);
  app.setPanel(true);
  await flush();
  assert.deepEqual(names(), ["widget_opened", "meeting_booked", "widget_opened"]);
  const booking = app.events.find(([name]) => name === "meeting_booked");
  assert.equal(booking[1].audience_cohort, "hk_desktop_1199_plus");
  assert.ok(app.logs.some(([level, message]) => level === "info" && message.includes("fired")));
});

test("warns when Amplitude is unavailable at booking", async () => {
  const app = await boot({ apiKey: "" });
  const config = {};
  app.startCall(config);
  config.clientTools.meeting_booked();
  await flush();
  assert.ok(app.logs.some(([level, message]) => level === "warn" && message.includes("API key")));
  assert.ok(
    app.logs.some(([level, message]) => level === "warn" && message.includes("meeting_booked")),
  );
});

test("warns when Amplitude rejects the booking event", async () => {
  const app = await boot({ trackResult: { code: 400, message: "Invalid event" } });
  const config = { clientTools: { another_tool: () => "ok" } };
  assert.equal(app.documentListeners["elevenlabs-convai:call"].capture, true);
  app.startCall(config);
  assert.equal(config.clientTools.another_tool(), "ok");
  config.clientTools.meeting_booked();
  await flush();
  assert.ok(app.logs.some(([level, message]) => level === "warn" && message.includes("rejected")));
});
