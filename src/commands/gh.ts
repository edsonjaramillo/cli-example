import { object, or } from "@optique/core/constructs";
import { message, text } from "@optique/core/message";
import { map, optional, withDefault } from "@optique/core/modifiers";
import { argument, command, constant, option } from "@optique/core/primitives";
import { choice, integer, withSuggestions } from "@optique/core/valueparser";
import { standardSchema } from "@optique/standard-schema";
import type { Context } from "effect";
import { Console, Effect, Schema } from "effect";

import { Gh, suggestOwners, suggestRepos } from "../services/gh.ts";

const Owner = Schema.String.check(
  Schema.isPattern(/^[A-Za-z0-9][\w-]*$/, { message: "Expected a GitHub user or organization" }),
);

const Repo = Schema.String.check(
  Schema.isPattern(/^[A-Za-z0-9][\w-]*\/[\w.-]+$/, { message: "Expected OWNER/REPO" }),
);

/** gh reports a missing value as either null or an empty string. */
const hasText = (value: string | null | undefined): value is string =>
  value !== null && value !== undefined && value !== "";

const limit = withDefault(
  option("-L", "--limit", integer({ min: 1, max: 1000 }), {
    description: message`Maximum number of results.`,
  }),
  10,
);

const authCommand = command(
  "auth",
  map(constant("auth"), () =>
    Effect.gen(function* () {
      const gh = yield* Gh;
      const { hosts } = yield* gh.authStatus;
      const accounts = Object.entries(hosts).flatMap(([host, entries]) =>
        entries.map((account) => ({ host, ...account })),
      );
      if (accounts.length === 0) {
        return yield* Console.log("Not logged in. Run `gh auth login`.");
      }
      for (const { host, login, state, active, scopes, error } of accounts) {
        yield* Console.log(
          `${host}  ${login}${active ? " (active)" : ""}  ${state === "success" ? "ok" : state}`,
        );
        if (hasText(error)) {
          yield* Console.log(`  error: ${error}`);
        }
        if (hasText(scopes)) {
          yield* Console.log(`  scopes: ${scopes}`);
        }
      }
    }),
  ),
  { description: message`Show which GitHub accounts are logged in.` },
);

/**
 * Optique asks for completions through a Promise, outside any Effect. Taking the
 * context as an argument lets those callbacks use the same `Gh` as the commands.
 */
export const makeGhCommand = (context: Context.Context<Gh>) => {
  const runSuggestions = Effect.runPromiseWith(context);

  const owner = withSuggestions(
    standardSchema(Schema.toStandardSchemaV1(Owner), { metavar: "OWNER", placeholder: "cli" }),
    { mode: "async", suggest: (prefix) => runSuggestions(suggestOwners(prefix)) },
  );

  const repo = argument(
    withSuggestions(
      standardSchema(Schema.toStandardSchemaV1(Repo), {
        metavar: "OWNER/REPO",
        placeholder: "cli/cli",
      }),
      {
        mode: "async",
        suggest: async (prefix) => {
          const repos = await runSuggestions(suggestRepos(prefix));
          return repos.map(({ full_name, description }) => ({
            kind: "literal" as const,
            text: full_name,
            ...(hasText(description) ? { description: [text(description)] } : null),
          }));
        },
      },
    ),
    { description: message`The repository. Press Tab to complete it.` },
  );

  const reposCommand = command(
    "repos",
    map(
      object({
        owner: optional(
          argument(owner, { description: message`User or organization. Defaults to you.` }),
        ),
        limit,
      }),
      (options) =>
        Effect.gen(function* () {
          const gh = yield* Gh;
          const repos = yield* gh.listRepos(options);
          if (repos.length === 0) {
            return yield* Console.log("No repositories found.");
          }
          for (const item of repos) {
            yield* Console.log(
              `${item.nameWithOwner}  ${item.visibility.toLowerCase()}  ★ ${item.stargazerCount}`,
            );
            if (hasText(item.description)) {
              yield* Console.log(`  ${item.description}`);
            }
          }
        }),
    ),
    { description: message`List repositories.` },
  );

  const viewCommand = command(
    "view",
    map(object({ repo }), (options) =>
      Effect.gen(function* () {
        const gh = yield* Gh;
        const details = yield* gh.viewRepo(options.repo);
        yield* Console.log(details.nameWithOwner);
        if (hasText(details.description)) {
          yield* Console.log(details.description);
        }
        yield* Console.log(`url:      ${details.url}`);
        yield* Console.log(`stars:    ${details.stargazerCount}`);
        yield* Console.log(`forks:    ${details.forkCount}`);
        yield* Console.log(`branch:   ${details.defaultBranchRef?.name || "none"}`);
        yield* Console.log(`release:  ${details.latestRelease?.tagName ?? "none"}`);
      }),
    ),
    { description: message`Show details about a repository.` },
  );

  const prsCommand = command(
    "prs",
    map(
      object({
        repo,
        state: withDefault(
          option("-s", "--state", choice(["open", "closed", "merged", "all"]), {
            description: message`Only show pull requests in this state.`,
          }),
          "open",
        ),
        limit,
      }),
      (options) =>
        Effect.gen(function* () {
          const gh = yield* Gh;
          const prs = yield* gh.listPrs(options);
          if (prs.length === 0) {
            return yield* Console.log("No pull requests found.");
          }
          for (const pr of prs) {
            yield* Console.log(
              `#${pr.number}  ${pr.title}${pr.isDraft ? " [draft]" : ""}  @${pr.author.login}`,
            );
          }
        }),
    ),
    { description: message`List pull requests in a repository.` },
  );

  return command("gh", or(authCommand, reposCommand, viewCommand, prsCommand), {
    description: message`Look things up on GitHub using the gh CLI.`,
  });
};
