import assert from "node:assert/strict";
import test from "node:test";
import { PracticeRound } from "../static/engine.js";

test("a single sign needs a sustained hold; restart clears a completed round", () => {
  const round = new PracticeRound(["tiger"]);
  assert.equal(round.observe("tiger", 0), null);
  assert.equal(round.observe("tiger", 100), null);
  assert.ok(round.holdProgress > 0 && round.holdProgress < 1);
  assert.deepEqual(round.observe("tiger", 230), { type: "complete", sign: "tiger" });
  assert.equal(round.observe("tiger", 500), null);
  round.start();
  assert.equal(round.expected, "tiger");
  assert.equal(round.complete, false);
});

test("only sustained mistakes emit feedback and the next expected sign can follow", () => {
  const round = new PracticeRound(["rat", "ox"]);
  round.observe("rat", 0);
  assert.equal(round.observe("rat", 250).type, "correct");
  round.observe("horse", 300);
  assert.equal(round.observe("horse", 560).type, "wrong");
  assert.equal(round.observe("horse", 600), null);
  assert.equal(round.expected, "ox");
  round.observe("ox", 700);
  assert.equal(round.observe("ox", 950).type, "complete");
});

test("model changes and long gaps discard a partial hold; late frames are ignored", () => {
  const round = new PracticeRound(["snake"]);
  round.observe("snake", 0);
  round.clearDetection();
  assert.equal(round.observe("snake", 240), null);
  assert.equal(round.observe("snake", 1100), null);
  assert.equal(round.observe("ox", 300), null);
  assert.equal(round.observe("snake", 1330).type, "complete");
});

test("repeated targets require an observed release; switching or a brief dropout is insufficient", () => {
  const round = new PracticeRound(["ram", "ram"]);
  round.observe("ram", 0);
  round.observe("ram", 250);
  round.clearDetection();
  round.observe("ram", 500);
  assert.equal(round.observe("ram", 800), null);
  round.observe(null, 810);
  round.observe("ram", 850);
  assert.equal(round.observe("ram", 1100), null);
  round.observe(null, 1200);
  round.observe(null, 1400);
  round.observe("ram", 1450);
  assert.equal(round.observe("ram", 1700).type, "complete");
});
