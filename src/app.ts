import { BunRuntime } from "@effect/platform-bun";
import { Effect, Layer, References } from "effect";

import { Env, EnvLayer } from "./env.ts";

const LoggingLayer = Layer.effect(
  References.MinimumLogLevel,
  Env.pipe(Effect.map((env) => env.logLevel)),
);

// Add new service layers to the mergeAll; they can all depend on Env.
export const AppLayer = Layer.mergeAll(LoggingLayer).pipe(Layer.provideMerge(EnvLayer));

export type AppServices = Layer.Success<typeof AppLayer>;

/** Builds every service, runs the program, then releases the services. */
export const launch = <A, E>(program: Effect.Effect<A, E, AppServices>): void =>
  BunRuntime.runMain(program.pipe(Effect.provide(AppLayer)));
