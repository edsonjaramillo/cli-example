import { Config, Context, Layer } from "effect";

// Every environment variable the app reads is declared here.
const config = Config.all({
  logLevel: Config.LogLevel("LOG_LEVEL").pipe(Config.withDefault("Info")),
});

export class Env extends Context.Service<Env, Config.Success<typeof config>>()("cli-example/env") {}

/** Reads and validates the environment once, at startup. */
export const EnvLayer = Layer.effect(Env, config);

/** Fixed values for tests, no process.env needed. */
export const makeTestEnvLayer = (env: Env["Service"]) => Layer.succeed(Env, env);
