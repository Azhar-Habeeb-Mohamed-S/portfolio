"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const eligibility = require("../api/elevenlabs-eligibility");

function invoke(country, origin) {
  let body;
  const headers = {};
  const response = {
    setHeader(name, value) {
      headers[name] = value;
    },
    status(code) {
      assert.equal(code, 200);
      return this;
    },
    json(value) {
      body = value;
      return this;
    },
  };

  eligibility({ headers: { "x-vercel-ip-country": country, origin } }, response);
  return { body, headers };
}

test("allows only the Hong Kong country code", () => {
  assert.deepEqual(invoke("HK").body, { eligible: true });
  assert.deepEqual(invoke("hk").body, { eligible: true });
  assert.deepEqual(invoke("SG").body, { eligible: false });
  assert.deepEqual(invoke().body, { eligible: false });
});

test("allows the Pages origin without allowing arbitrary origins", () => {
  const pages = invoke("HK", "https://azhar-habeeb-mohamed-s.github.io");
  assert.equal(pages.headers["Cache-Control"], "private, no-store");
  assert.equal(pages.headers.Vary, "Origin");
  assert.equal(
    pages.headers["Access-Control-Allow-Origin"],
    "https://azhar-habeeb-mohamed-s.github.io",
  );
  assert.equal(
    invoke("HK", "https://example.com").headers["Access-Control-Allow-Origin"],
    undefined,
  );
});
