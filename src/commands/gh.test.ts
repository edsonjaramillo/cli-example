import { expect, it } from "@effect/vitest";
import { parseArgs } from "@optique/testing/parser";
import { captureRun } from "@optique/testing/run";
import { Effect, Layer, Sink, Stream } from "effect";
import { ChildProcessSpawner } from "effect/process";
import { TestConsole } from "effect/testing";

import { cliOptions, makeCli } from "../cli.ts";
import type { Gh } from "../services/gh.ts";
import { ghLayer } from "../services/gh.ts";

interface Reply {
  readonly stdout?: string;
  readonly stderr?: string;
  readonly exitCode?: number;
}

/** The real `Gh` service on top of a fake process, so no test runs `gh`. */
const ghWith = (reply: (args: ReadonlyArray<string>) => Reply) =>
  ghLayer.pipe(
    Layer.provide(
      Layer.succeed(
        ChildProcessSpawner.ChildProcessSpawner,
        ChildProcessSpawner.make((process) => {
          const {
            stdout = "",
            stderr = "",
            exitCode = 0,
          } = process._tag === "StandardCommand" ? reply(process.args.map(String)) : {};
          const code = ChildProcessSpawner.ExitCode(exitCode);
          return Effect.succeed(
            ChildProcessSpawner.makeHandle({
              pid: ChildProcessSpawner.ProcessId(1),
              exitCode: Effect.succeed(code),
              exitStatus: Effect.die("not used"),
              isRunning: Effect.succeed(false),
              kill: () => Effect.void,
              stdin: Sink.drain,
              stdout: Stream.make(new TextEncoder().encode(stdout)),
              stderr: Stream.make(new TextEncoder().encode(stderr)),
              all: Stream.empty,
              getInputFd: () => Sink.drain,
              getOutputFd: () => Stream.empty,
              unref: Effect.succeed(Effect.void),
            }),
          );
        }),
      ),
    ),
  );

const runGh = Effect.fnUntraced(function* (...args: ReadonlyArray<string>) {
  const context = yield* Effect.context<Gh>();
  const cli = makeCli(context);
  const result = yield* Effect.promise(() => parseArgs(cli, ["gh", ...args]));
  if (!result.success) {
    return expect.unreachable("expected arguments to parse");
  }
  yield* result.value;
  return yield* TestConsole.logLines;
});

const complete = Effect.fnUntraced(function* (...args: ReadonlyArray<string>) {
  const context = yield* Effect.context<Gh>();
  const cli = makeCli(context);
  const result = yield* Effect.promise(() =>
    captureRun(cli, { ...cliOptions, args: ["completion", "fish", "gh", ...args], colors: false }),
  );
  return result.stdout
    .split("\n")
    .map((line) => line.split("\t")[0])
    .filter((line) => line?.includes("/") || line === "me" || line === "acme");
});

const repos = (...names: ReadonlyArray<string>) =>
  JSON.stringify(names.map((full_name) => ({ full_name, description: null })));

const api = (args: ReadonlyArray<string>): Reply =>
  args.some((arg) => arg.startsWith("user/repos"))
    ? { stdout: repos("me/one", "me/two", "acme/app") }
    : { stdout: repos("cli/cli", "cli/go-gh") };

it.effect("lists repositories of the given owner", () => {
  const calls: Array<ReadonlyArray<string>> = [];
  return Effect.gen(function* () {
    const output = yield* runGh("repos", "cli", "--limit", "5");
    expect(output).toEqual(["cli/cli  public  ★ 7", "  GitHub CLI"]);
    expect(calls[0]?.slice(0, 5)).toEqual(["repo", "list", "cli", "--limit", "5"]);
  }).pipe(
    Effect.provide(
      ghWith((args) => {
        calls.push(args);
        return {
          stdout: JSON.stringify([
            {
              nameWithOwner: "cli/cli",
              description: "GitHub CLI",
              visibility: "PUBLIC",
              stargazerCount: 7,
            },
          ]),
        };
      }),
    ),
  );
});

it.effect("tells you when nobody is logged in", () =>
  Effect.gen(function* () {
    const output = yield* runGh("auth");
    expect(output).toEqual(["Not logged in. Run `gh auth login`."]);
  }).pipe(Effect.provide(ghWith(() => ({ stdout: '{"hosts":{}}' })))),
);

it.effect("fails with gh's stderr on a non-zero exit", () =>
  Effect.gen(function* () {
    const error = yield* Effect.flip(runGh("view", "cli/nope"));
    expect(error).toMatchObject({ _tag: "GhError", message: "no such repo" });
  }).pipe(Effect.provide(ghWith(() => ({ stderr: "no such repo\n", exitCode: 1 })))),
);

it.effect("fails when gh returns unexpected JSON", () =>
  Effect.gen(function* () {
    const error = yield* Effect.flip(runGh("view", "cli/cli"));
    expect(error).toMatchObject({ _tag: "GhError", message: "gh returned unexpected JSON" });
  }).pipe(Effect.provide(ghWith(() => ({ stdout: "{}" })))),
);

it.effect.each([
  { args: ["view", ""], expected: ["me/one", "me/two", "acme/app"] },
  { args: ["view", "me/t"], expected: ["me/two"] },
  { args: ["prs", "cli/"], expected: ["cli/cli", "cli/go-gh"] },
  { args: ["repos", ""], expected: ["me", "acme"] },
])("completes $args", ({ args, expected }) =>
  Effect.gen(function* () {
    const output = yield* complete(...args);
    expect(output).toEqual(expected);
  }).pipe(Effect.provide(ghWith(api))),
);

it.effect("completes nothing when gh fails", () =>
  Effect.gen(function* () {
    const output = yield* complete("view", "");
    expect(output).toEqual([]);
  }).pipe(Effect.provide(ghWith(() => ({ exitCode: 4 })))),
);

it.effect.each(["cli", "--web/x", "a/b/c"])("rejects %s as a repository", (repo) =>
  Effect.gen(function* () {
    const context = yield* Effect.context<Gh>();
    const cli = makeCli(context);
    const result = yield* Effect.promise(() => parseArgs(cli, ["gh", "view", repo]));
    expect(result.success).toBe(false);
  }).pipe(Effect.provide(ghWith(() => ({})))),
);
