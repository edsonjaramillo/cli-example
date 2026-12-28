import { Array, Context, Effect, Layer, Runtime, Schema, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

export class GhError extends Schema.TaggedError<GhError, { readonly brand: unique symbol }>()(
  "GhError",
  {
    message: Schema.String,
    args: Schema.Array(Schema.String),
    cause: Schema.optionalKey(Schema.Defect()),
  },
) {
  // index.ts prints the message itself, so runMain should not log it again.
  override readonly [Runtime.errorReported] = false;
}

const AuthStatus = Schema.Struct({
  hosts: Schema.Record(
    Schema.String,
    Schema.Array(
      Schema.Struct({
        login: Schema.String,
        active: Schema.Boolean,
        state: Schema.String,
        scopes: Schema.optionalKey(Schema.String),
        error: Schema.optionalKey(Schema.String),
      }),
    ),
  ),
});

const RepoSummary = Schema.Struct({
  nameWithOwner: Schema.String,
  description: Schema.NullOr(Schema.String),
  visibility: Schema.String,
  stargazerCount: Schema.Finite,
});

const RepoDetails = Schema.Struct({
  nameWithOwner: Schema.String,
  description: Schema.NullOr(Schema.String),
  url: Schema.String,
  stargazerCount: Schema.Finite,
  forkCount: Schema.Finite,
  defaultBranchRef: Schema.NullOr(Schema.Struct({ name: Schema.String })),
  latestRelease: Schema.NullOr(Schema.Struct({ tagName: Schema.String })),
});

const PullRequest = Schema.Struct({
  number: Schema.Finite,
  title: Schema.String,
  author: Schema.Struct({ login: Schema.String }),
  isDraft: Schema.Boolean,
});

/** The REST API spells its fields differently from `gh repo list --json`. */
const ApiRepo = Schema.Struct({
  full_name: Schema.String,
  description: Schema.NullOr(Schema.String),
});
export type RepoCandidate = typeof ApiRepo.Type;

export type PrState = "open" | "closed" | "merged" | "all";

/** Runs the `gh` executable, reusing the login it already has. */
export class Gh extends Context.Service<Gh>()("cli-example/services/gh", {
  make: Effect.gen(function* () {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

    /** Runs `gh` and returns stdout. A non-zero exit fails with gh's stderr. */
    const run = Effect.fn("Gh.run")(
      function* (args: ReadonlyArray<string>) {
        const handle = yield* spawner.spawn(
          ChildProcess.make("gh", args, {
            stdin: "ignore",
            // These force colors even when piped, which would corrupt the JSON.
            env: { CLICOLOR_FORCE: "0", GH_FORCE_TTY: "" },
            extendEnv: true,
            // A gh that ignores SIGTERM must not hold up completion.
            forceKillAfter: "500 millis",
          }),
        );
        // Drain both pipes while waiting, so a full pipe cannot block gh.
        const [stdout, stderr, exitCode] = yield* Effect.all(
          [
            handle.stdout.pipe(Stream.decodeText(), Stream.mkString),
            handle.stderr.pipe(Stream.decodeText(), Stream.mkString),
            handle.exitCode,
          ],
          { concurrency: "unbounded" },
        );
        if (exitCode !== 0) {
          return yield* GhError.make({
            message: stderr.trim() || `gh exited with code ${exitCode}`,
            args,
          });
        }
        return stdout;
      },
      Effect.scoped,
      (effect, args) =>
        Effect.catchTag(effect, "PlatformError", (cause) =>
          Effect.fail(
            GhError.make({
              message:
                cause.reason._tag === "NotFound"
                  ? "Could not find `gh`. Install it from https://cli.github.com"
                  : `Could not run gh: ${cause.message}`,
              args,
              cause,
            }),
          ),
        ),
    );

    /** Runs `gh` and decodes its JSON output. */
    const json = <S extends Schema.ConstraintDecoder<unknown>>(
      schema: S,
      args: ReadonlyArray<string>,
    ) =>
      run(args).pipe(
        Effect.flatMap(Schema.decodeEffect(Schema.fromJsonString(schema))),
        Effect.catchTag("SchemaError", (cause) =>
          Effect.fail(GhError.make({ message: "gh returned unexpected JSON", args, cause })),
        ),
      );

    /** `--cache` makes gh store the response on disk, so repeated Tabs are fast. */
    const cachedRepos = (path: string) =>
      json(Schema.Array(ApiRepo), ["api", "--cache", "5m", `${path}?per_page=100&sort=pushed`]);

    const authStatus = json(AuthStatus, ["auth", "status", "--json", "hosts"]);

    const listRepos = (options: { readonly owner?: string | undefined; readonly limit: number }) =>
      json(Schema.Array(RepoSummary), [
        "repo",
        "list",
        ...(options.owner === undefined ? [] : [options.owner]),
        "--limit",
        String(options.limit),
        "--json",
        Object.keys(RepoSummary.fields).join(","),
      ]);

    const viewRepo = (repo: string) =>
      json(RepoDetails, [
        "repo",
        "view",
        repo,
        "--json",
        Object.keys(RepoDetails.fields).join(","),
      ]);

    const listPrs = (options: {
      readonly repo: string;
      readonly state: PrState;
      readonly limit: number;
    }) =>
      json(Schema.Array(PullRequest), [
        "pr",
        "list",
        "--repo",
        options.repo,
        "--state",
        options.state,
        "--limit",
        String(options.limit),
        "--json",
        Object.keys(PullRequest.fields).join(","),
      ]);

    /** Up to 100 recently pushed repos you can access, including org repos. */
    const myRepos = cachedRepos("user/repos");

    /** Up to 100 recently pushed public repos of any user or organization. */
    const ownerRepos = (owner: string) => cachedRepos(`users/${encodeURIComponent(owner)}/repos`);

    return { run, authStatus, listRepos, viewRepo, listPrs, myRepos, ownerRepos };
  }),
}) {}

export const ghLayer = Layer.effect(Gh, Gh.make);

const none: ReadonlyArray<RepoCandidate> = [];

/** Completion is best effort: no login, no network or a slow reply means no candidates. */
const bestEffort = <R>(effect: Effect.Effect<ReadonlyArray<RepoCandidate>, GhError, R>) =>
  effect.pipe(
    Effect.timeoutOrElse({ duration: "3 seconds", orElse: () => Effect.succeed(none) }),
    Effect.orElseSucceed(() => none),
  );

/** Your repos, plus those of the owner once `owner/` has been typed. */
export const suggestRepos = Effect.fn("suggestRepos")(function* (prefix: string) {
  const gh = yield* Gh;
  const slash = prefix.indexOf("/");
  const [mine, theirs] = yield* Effect.all(
    [
      bestEffort(gh.myRepos),
      slash > 0 ? bestEffort(gh.ownerRepos(prefix.slice(0, slash))) : Effect.succeed(none),
    ],
    { concurrency: "unbounded" },
  );
  return Array.dedupeWith([...mine, ...theirs], (a, b) => a.full_name === b.full_name).filter(
    (repo) => repo.full_name.startsWith(prefix),
  );
});

/** Owners of the repos you can access: you and your organizations. */
export const suggestOwners = Effect.fn("suggestOwners")(function* (prefix: string) {
  const gh = yield* Gh;
  const repos = yield* bestEffort(gh.myRepos);
  return Array.dedupe(repos.map((repo) => repo.full_name.split("/")[0] ?? "")).filter((owner) =>
    owner.startsWith(prefix),
  );
});
