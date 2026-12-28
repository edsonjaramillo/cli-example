import { BunRuntime } from "@effect/platform-bun";
import { run } from "@optique/run";

import { cli, cliOptions } from "./cli.ts";

BunRuntime.runMain(run(cli, cliOptions));
