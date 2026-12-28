import { BunRuntime, BunServices } from "@effect/platform-bun";
import { run } from "@optique/run";
import { Console, Effect, Layer } from "effect";

import { cliOptions, makeCli } from "./cli.ts";
import type { Gh } from "./services/gh.ts";
import { ghLayer } from "./services/gh.ts";

const program = Effect.gen(function* () {
  const context = yield* Effect.context<Gh>();
  const cli = makeCli(context);
  const matched = yield* Effect.promise(() => run(cli, cliOptions));
  yield* matched;
}).pipe(
  Effect.tapErrorTag("GhError", (error) => Console.error(`Error: ${error.message}`)),
  Effect.provide(ghLayer.pipe(Layer.provide(BunServices.layer))),
);

BunRuntime.runMain(program);
