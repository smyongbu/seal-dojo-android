const SIGNS = new Set([
  "rat", "ox", "tiger", "hare", "dragon", "snake",
  "horse", "ram", "monkey", "bird", "dog", "boar",
]);

const HOLD_MS = 220;
const RELEASE_MS = 140;
const MAX_SAMPLE_GAP_MS = 500;

// Timestamps belong to captured frames. Slow requests and rendering must not
// extend the time a hand sign has actually been observed.
export class PracticeRound {
  #candidate;
  #candidateSince;
  #lastSample;
  #latched;

  constructor(targets = ["rat"]) {
    this.start(targets);
  }

  start(targets = this.targets) {
    if (!Array.isArray(targets) || !targets.length ||
        !targets.every((sign) => SIGNS.has(sign))) {
      throw new RangeError("A round needs a nonempty array of supported hand signs.");
    }
    this.targets = Object.freeze([...targets]);
    this.index = 0;
    this.#latched = null;
    this.#lastSample = -Infinity;
    this.clearDetection();
  }

  get complete() {
    return this.index === this.targets.length;
  }

  get expected() {
    return this.targets[this.index] ?? null;
  }

  clearDetection() {
    this.#candidate = undefined;
    this.holdProgress = 0;
    // Keep the committed sign latched through model switches and camera gaps.
    // A second occurrence of that sign needs an observed release or change.
  }

  observe(sign, timestampMs) {
    if (this.complete || !Number.isFinite(timestampMs) || timestampMs <= this.#lastSample) {
      return null;
    }
    if (timestampMs - this.#lastSample > MAX_SAMPLE_GAP_MS) this.clearDetection();
    this.#lastSample = timestampMs;
    const seen = SIGNS.has(sign) ? sign : null;

    if (seen !== this.#candidate) {
      this.#candidate = seen;
      this.#candidateSince = timestampMs;
      this.holdProgress = 0;
    }
    const elapsed = timestampMs - this.#candidateSince;
    if (seen === null) {
      if (elapsed >= RELEASE_MS) this.#latched = null;
      return null;
    }
    if (seen === this.#latched) return null;
    this.holdProgress = Math.min(1, elapsed / HOLD_MS);
    if (elapsed < HOLD_MS) return null;

    this.#latched = seen;
    if (seen !== this.expected) return { type: "wrong", sign: seen };
    this.index += 1;
    return { type: this.complete ? "complete" : "correct", sign: seen };
  }
}
