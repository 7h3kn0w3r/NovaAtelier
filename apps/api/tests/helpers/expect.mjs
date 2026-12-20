/**
 * Assertion shim exposing the expect()-style chain used across the test
 * suite on top of node:assert. Lets the same test bodies run under
 * Node's built-in test runner (the sandbox's vitest worker pool hangs —
 * see DEVELOPMENT_STATUS.md; vitest.config.js remains for standard envs).
 */
import assert from 'node:assert/strict';

function makeMatchers(actual) {
  return {
    toBe(expected) {
      assert.strictEqual(actual, expected);
    },
    toEqual(expected) {
      assert.deepStrictEqual(actual, expected);
    },
    toBeCloseTo(expected, precision = 2) {
      const tolerance = Math.pow(10, -precision) / 2;
      assert.ok(
        Math.abs(actual - expected) <= tolerance,
        `expected ${actual} ≈ ${expected} (±${tolerance})`,
      );
    },
    toBeNull() {
      assert.strictEqual(actual, null);
    },
    toBeUndefined() {
      assert.strictEqual(actual, undefined);
    },
    toBeDefined() {
      assert.notStrictEqual(actual, undefined);
    },
    toBeTruthy() {
      assert.ok(actual);
    },
    toBeFalsy() {
      assert.ok(!actual);
    },
    toBeGreaterThan(expected) {
      assert.ok(actual > expected, `expected ${actual} > ${expected}`);
    },
    toBeGreaterThanOrEqual(expected) {
      assert.ok(actual >= expected, `expected ${actual} >= ${expected}`);
    },
    toBeLessThan(expected) {
      assert.ok(actual < expected, `expected ${actual} < ${expected}`);
    },
    toBeLessThanOrEqual(expected) {
      assert.ok(actual <= expected, `expected ${actual} <= ${expected}`);
    },
    toContain(expected) {
      if (typeof actual === 'string') {
        assert.ok(actual.includes(expected), `expected "${actual}" to contain "${expected}"`);
      } else {
        assert.ok(actual.includes(expected), `expected array to contain ${expected}`);
      }
    },
    toMatch(pattern) {
      if (typeof pattern === 'string') {
        assert.ok(actual.includes(pattern), `expected "${actual}" to include "${pattern}"`);
      } else {
        assert.ok(pattern.test(actual), `expected "${actual}" to match ${pattern}`);
      }
    },
    toHaveLength(expected) {
      assert.strictEqual(actual.length, expected);
    },
    toThrow(expectedMessage) {
      assert.throws(actual, expectedMessage ? (err) => String(err).includes(expectedMessage) : undefined);
    },
  };
}

function makeNegated(actual) {
  const negated = {};
  for (const name of Object.keys(makeMatchers(actual))) {
    negated[name] = (...args) => {
      assert.throws(
        () => makeMatchers(actual)[name](...args),
        undefined,
        `expected the assertion ${name} NOT to pass, but it did`,
      );
    };
  }
  return negated;
}

export function expect(actual) {
  const matchers = makeMatchers(actual);
  Object.defineProperty(matchers, 'not', {
    get: () => makeNegated(actual),
  });
  return matchers;
}
