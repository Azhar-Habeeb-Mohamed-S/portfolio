"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const LOADER = fs.readFileSync(path.join(__dirname, "..", "elevenlabs-loader.js"), "utf8");

const flush = () => new Promise((resolve) => setImmediate(resolve));

function boot({ country, width, countryRequestFails = false }) {
  const footerLink = { hidden: true };
  const scripts = [];
  const widgets = [];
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
    window: { matchMedia: () => media },
    document,
    fetch: async () => {
      if (countryRequestFails) throw new Error("Country lookup failed");
      return { ok: true, json: async () => ({ country }) };
    },
  });

  return { footerLink, media, scripts, widgets, changeBreakpoint: () => onBreakpointChange() };
}

test("shows the footer link and widget only for Hong Kong desktop visitors", async () => {
  const hongKongDesktop = boot({ country: "HK", width: 1440 });
  const otherCountry = boot({ country: "US", width: 1440 });
  const hongKongMobile = boot({ country: "HK", width: 390 });
  await flush();
  await flush();

  assert.equal(hongKongDesktop.footerLink.hidden, false);
  assert.equal(hongKongDesktop.widgets.length, 1);
  assert.equal(hongKongDesktop.scripts.length, 1);

  assert.equal(otherCountry.footerLink.hidden, true);
  assert.equal(otherCountry.widgets.length, 0);
  assert.equal(otherCountry.scripts.length, 0);

  assert.equal(hongKongMobile.footerLink.hidden, true);
  assert.equal(hongKongMobile.widgets.length, 0);
  assert.equal(hongKongMobile.scripts.length, 0);
});

test("hides the footer link and removes the widget when the viewport becomes mobile", async () => {
  const app = boot({ country: "HK", width: 1440 });
  await flush();
  await flush();

  assert.equal(app.footerLink.hidden, false);
  assert.equal(app.widgets.length, 1);

  app.media.matches = false;
  app.changeBreakpoint();

  assert.equal(app.footerLink.hidden, true);
  assert.equal(app.widgets[0].removed, true);
});

test("keeps the footer link hidden when country lookup fails", async () => {
  const app = boot({ country: "HK", width: 1440, countryRequestFails: true });
  await flush();

  assert.equal(app.footerLink.hidden, true);
  assert.equal(app.widgets.length, 0);
  assert.equal(app.scripts.length, 0);
});
