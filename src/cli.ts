import { or } from "@optique/core/constructs";
import { message } from "@optique/core/message";
import type { RunOptions } from "@optique/run";

import { mathCommand } from "./commands/math.ts";
import { messageCommand } from "./commands/message.ts";

/** Parses argv into the Effect that runs the matched command. */
export const cli = or(messageCommand, mathCommand);

export const cliOptions = {
  programName: "cli-example",
  brief: message`Print greetings and do basic arithmetic.`,
  help: "both",
  completion: "both",
  helpSections: { commands: "Commands", options: "Options" },
  usageLine: [{ type: "ellipsis" }],
  errorUsage: "command",
  termWidth: "auto",
} as const satisfies RunOptions;
