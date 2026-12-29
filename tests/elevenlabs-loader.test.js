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

async function boot({ width = 1440, eligible = true, origin = "https://portfolio.example" } = {}) {
  const footerLink = element();
  const invite = element();
  const emailLink = element({ attributes: { href: "mailto:me@example.com" } });
  const copyButton = element();
  const scripts = [];
  const widgets = [];
  const requests = [];
  const copied = [];
  const events = [];
  const identified = {};
  const initArgs = [];
  const plugins = [];
  let replayOptions;

  const amplitude = {
    add: (plugin) => plugins.push(plugin),
    init: (...args) => initArgs.push(args),
    Identify: class {
      set(key, value) {
        this[key] = value;
        return this;
      }
    },
    identify: (identify) => Object.assign(identified, identify),
    track: (name, properties) => events.push([name, properties]),
  };
  const selectors = {
    "#elevenlabs-footer-link": footerLink,
    "#email-link": emailLink,
    "#email-copy": copyButton,
    "#email-invite": invite,
  };
  let observe;
  const panel = { open: false };

  vm.runInNewContext(LOADER, {
    window: {
      innerWidth: width,
      location: { origin },
      amplitude,
      sessionReplay: { plugin: (options) => ((replayOptions = options), { name: "replay" }) },
      navigator: { clipboard: { writeText: async (text) => copied.push(text) } },
      MutationObserver: class {
        constructor(callback) {
          observe = callback;
        }
        observe() {}
      },
    },
    document: {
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
    setTimeout: () => {},
    fetch: async (url) => {
      requests.push(url);
      return { ok: true, json: async () => ({ eligible, amplitudeApiKey: "test-key" }) };
    },
  });
  await flush();

  return {
    footerLink,
    invite,
    emailLink,
    copyButton,
    scripts,
    widgets,
    requests,
    copied,
    events,
    identified,
    initArgs,
    plugins,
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

test("HK windows of 1199px or wider get the widget and no invitation", async () => {
  const app = await boot({ width: 1199 });
  assert.equal(app.widgets.length, 1);
  assert.equal(app.footerLink.hidden, false);
  assert.equal(app.invite.hidden, true);
  assert.equal(app.identified.audience_cohort, "hk_desktop_1199_plus");
});

test("narrow or non-HK visitors get the invitation and no widget", async () => {
  for (const visitor of [{ width: 1198 }, { eligible: false }]) {
    const app = await boot(visitor);
    assert.equal(widgetLoaded(app), false);
    assert.equal(app.footerLink.hidden, true);
    assert.equal(app.invite.hidden, false);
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

test("tracks page views and both email methods", async () => {
  const app = await boot();
  app.emailLink.listeners.click();
  await app.copyButton.listeners.click();
  await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(app.events)), [
    ["portfolio_viewed", null],
    ["email_clicked", { method: "mailto" }],
    ["email_clicked", { method: "copy" }],
  ]);
  assert.deepEqual(app.copied, ["me@example.com"]);
});

test("tracks each widget opening once and completed bookings", async () => {
  const app = await boot();
  const widget = app.widgets[0];
  const names = () => app.events.map(([name]) => name).slice(1);

  widget.listeners.pointerdown();
  app.setPanel(true);
  app.setPanel(true);
  const config = {};
  widget.listeners["elevenlabs-convai:call"]({ detail: { config } });
  await flush();
  assert.deepEqual(names(), ["widget_opened"]);

  config.clientTools.meeting_booked();
  app.setPanel(false);
  app.setPanel(true);
  await flush();
  assert.deepEqual(names(), ["widget_opened", "meeting_booked", "widget_opened"]);
});
