import { expect, it } from "@effect/vitest";
import { parseArgsSync } from "@optique/testing/parser";
import { Effect } from "effect";
import { TestConsole } from "effect/testing";

import { messageCommand } from "./message.ts";

it.effect.each(["hi", "friend"])("greets %s", (text) =>
  Effect.gen(function* () {
    const result = parseArgsSync(messageCommand, ["message", text]);
    if (!result.success) {
      return expect.unreachable("expected arguments to parse");
    }

    yield* result.value;
    const lines = yield* TestConsole.logLines;
    expect(lines).toEqual([`hello, ${text}`]);
  }),
);

it.each(["a", "toolong"])("rejects %s because of its length", (text) => {
  expect(parseArgsSync(messageCommand, ["message", text]).success).toBe(false);
});
