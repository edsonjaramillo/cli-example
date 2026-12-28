import { expect, it } from "@effect/vitest";
import { captureRun } from "@optique/testing/run";

import { cli, cliOptions } from "./cli.ts";

const runCli = (...args: ReadonlyArray<string>) =>
  captureRun(cli, { ...cliOptions, args, colors: false, maxWidth: 100 });

it("lists every command in --help", async () => {
  const result = await runCli("--help");

  expect(result).toMatchObject({ kind: "exited", exitCode: 0 });
  expect(result.stdout).toContain("Print a greeting.");
  expect(result.stdout).toContain("Do basic arithmetic.");
});

it("reports invalid input on stderr and exits with 1", async () => {
  const result = await runCli("message", "toolong");

  expect(result).toMatchObject({ kind: "exited", exitCode: 1, stdout: "" });
  expect(result.stderr).toContain("Message is too long: use at most 6 characters");
});
