"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const eligibility = require("../api/elevenlabs-eligibility");

function invoke(country) {
  let body;
  const response = {
    setHeader(name, value) {
      assert.equal(name, "Cache-Control");
      assert.equal(value, "private, no-store");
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

  eligibility({ headers: country ? { "x-vercel-ip-country": country } : {} }, response);
  return body;
}

test("allows only the Hong Kong country code", () => {
  assert.deepEqual(invoke("HK"), { eligible: true });
  assert.deepEqual(invoke("hk"), { eligible: true });
  assert.deepEqual(invoke("SG"), { eligible: false });
  assert.deepEqual(invoke(), { eligible: false });
});
