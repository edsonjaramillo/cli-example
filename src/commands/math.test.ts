import { expect, it } from "@effect/vitest";
import { parseArgsSync } from "@optique/testing/parser";
import { Effect } from "effect";
import { TestConsole } from "effect/testing";

import { mathCommand } from "./math.ts";

it.effect.each([
  { args: ["add", "1.5", "2"], expected: 3.5 },
  { args: ["subtract", "5", "3"], expected: 2 },
])("math $args prints $expected", ({ args, expected }) =>
  Effect.gen(function* () {
    const result = parseArgsSync(mathCommand, ["math", ...args]);
    if (!result.success) {
      return expect.unreachable("expected arguments to parse");
    }

    yield* result.value;
    const lines = yield* TestConsole.logLines;
    expect(lines).toEqual([expected]);
  }),
);

it.each([[["add", "x", "2"]], [["add", "1"]], [[]]])("rejects math %j", (args) => {
  expect(parseArgsSync(mathCommand, ["math", ...args]).success).toBe(false);
});
