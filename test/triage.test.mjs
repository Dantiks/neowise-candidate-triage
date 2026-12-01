import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server.mjs";

let server;
let baseUrl;

before(async () => {
  server = createApp(); // real mock-ai.mjs, real 300 ms limit
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

async function post(body, raw = false) {
  const response = await fetch(`${baseUrl}/api/triage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: raw ? body : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

const MANUAL = { status: "manual_review", topic: null, draft: null };

test("valid request returns topic and draft", async () => {
  const { status, body } = await post({ text: "Когда будет доставка заказа?" });
  assert.equal(status, 200);
  assert.equal(body.status, "ready");
  assert.equal(body.topic, "delivery");
  assert.ok(body.draft.trim().length > 0);
});

test("pricing topic is recognised", async () => {
  const { body } = await post({ text: "Какая стоимость подписки?" });
  assert.equal(body.topic, "pricing");
});

for (const [name, payload, raw] of [
  ["empty string", { text: "" }],
  ["whitespace only", { text: "   \n " }],
  ["missing text", {}],
  ["non-string text", { text: 42 }],
  ["null body", null],
  ["array body", ["text"]],
  ["broken JSON", "{not json", true],
]) {
  test(`invalid input: ${name} -> 400`, async () => {
    const { status, body } = await post(payload, raw);
    assert.equal(status, 400);
    assert.deepEqual(body, { status: "invalid_input" });
  });
}

for (const marker of ["[error]", "[bad-json]", "[bad-topic]", "[empty-draft]"]) {
  test(`model failure ${marker} -> manual_review`, async () => {
    const { status, body } = await post({ text: `Вопрос по доставке ${marker}` });
    assert.equal(status, 200);
    assert.deepEqual(body, MANUAL);
  });
}

test("model timeout -> manual_review within the 300 ms budget", async () => {
  const started = Date.now();
  const { status, body } = await post({ text: "Где мой заказ? [timeout]" });
  const elapsed = Date.now() - started;
  assert.equal(status, 200);
  assert.deepEqual(body, MANUAL);
  assert.ok(elapsed < 800, `answered in ${elapsed} ms, expected well under the 1200 ms mock delay`);
});
