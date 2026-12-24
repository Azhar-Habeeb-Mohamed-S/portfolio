"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const LOADER = fs.readFileSync(path.join(__dirname, "..", "elevenlabs-loader.js"), "utf8");

const flush = () => new Promise((resolve) => setImmediate(resolve));

function boot({ width, eligible = false, origin = "https://portfolio.example" }) {
  const footerLink = { hidden: true };
  const scripts = [];
  const widgets = [];
  const requests = [];
  let onBreakpointChange;

  const media = {
    matches: width >= 1200,
    addEventListener(_type, listener) {
      onBreakpointChange = listener;
    },
  };
  const document = {
    querySelector(selector) {
      return selector === "#elevenlabs-footer-link" ? footerLink : null;
    },
    createElement(tagName) {
      const listeners = {};
      return {
        tagName,
        attributes: {},
        addEventListener(type, listener) {
          listeners[type] = listener;
        },
        setAttribute(name, value) {
          this.attributes[name] = value;
        },
        remove() {
          this.removed = true;
        },
        listeners,
      };
    },
    head: {
      appendChild(script) {
        scripts.push(script);
        setImmediate(() => script.listeners.load());
      },
    },
    body: {
      appendChild(widget) {
        widgets.push(widget);
      },
    },
  };

  vm.runInNewContext(LOADER, {
    window: { matchMedia: () => media, location: { origin } },
    document,
    fetch: async (url) => {
      requests.push(url);
      return { ok: true, json: async () => ({ eligible }) };
    },
  });

  return {
    footerLink,
    media,
    scripts,
    widgets,
    requests,
    changeBreakpoint: () => onBreakpointChange(),
  };
}

test("Pages uses the Vercel eligibility endpoint", async () => {
  const pages = boot({
    width: 1440,
    eligible: true,
    origin: "https://azhar-habeeb-mohamed-s.github.io",
  });
  const primary = boot({ width: 1440, eligible: true });
  await flush();
  assert.deepEqual(pages.requests, [
    "https://portfolio-mu-five-g7pjgnktnh.vercel.app/api/elevenlabs-eligibility",
  ]);
  assert.deepEqual(primary.requests, ["/api/elevenlabs-eligibility"]);
});

test("shows the footer link and widget on eligible desktop visitors", async () => {
  const desktop = boot({ width: 1200, eligible: true });
  const mobile = boot({ width: 1199, eligible: true });
  await flush();
  await flush();

  assert.equal(desktop.footerLink.hidden, false);
  assert.equal(desktop.widgets.length, 1);
  assert.equal(desktop.scripts.length, 1);

  assert.equal(mobile.footerLink.hidden, true);
  assert.equal(mobile.widgets.length, 0);
  assert.equal(mobile.scripts.length, 0);
});

test("hides the footer link and widget outside Hong Kong", async () => {
  const app = boot({ width: 1440, eligible: false });
  await flush();
  await flush();

  assert.equal(app.footerLink.hidden, true);
  assert.equal(app.widgets.length, 0);
  assert.equal(app.scripts.length, 0);
});

test("hides the footer link and removes the widget when the viewport becomes mobile", async () => {
  const app = boot({ width: 1440, eligible: true });
  await flush();
  await flush();

  assert.equal(app.footerLink.hidden, false);
  assert.equal(app.widgets.length, 1);

  app.media.matches = false;
  app.changeBreakpoint();

  assert.equal(app.footerLink.hidden, true);
  assert.equal(app.widgets[0].removed, true);

  app.media.matches = true;
  app.changeBreakpoint();
  await flush();

  assert.equal(app.footerLink.hidden, false);
  assert.equal(app.widgets.length, 2);
  assert.equal(app.scripts.length, 1);
});
