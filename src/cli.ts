import { or } from "@optique/core/constructs";
import { message } from "@optique/core/message";
import type { RunOptions } from "@optique/run";
import type { Context } from "effect";

import { makeGhCommand } from "./commands/gh.ts";
import { mathCommand } from "./commands/math.ts";
import { messageCommand } from "./commands/message.ts";
import type { Gh } from "./services/gh.ts";

/** Parses argv into the Effect that runs the matched command. */
export const makeCli = (context: Context.Context<Gh>) =>
  or(messageCommand, mathCommand, makeGhCommand(context));

export const cliOptions = {
  programName: "cli-example",
  brief: message`Print greetings, do basic arithmetic and query GitHub.`,
  help: "both",
  showDefault: true,
  completion: "both",
  helpSections: { commands: "Commands", options: "Options" },
  usageLine: [{ type: "ellipsis" }],
  errorUsage: "command",
  termWidth: "auto",
} as const satisfies RunOptions;
