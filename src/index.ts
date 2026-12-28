import { object, or } from "@optique/core/constructs";
import { message } from "@optique/core/message";
import { argument, command, constant } from "@optique/core/primitives";
import { float } from "@optique/core/valueparser";
import { run } from "@optique/run";
import { standardSchema } from "@optique/standard-schema";
import { Console, Effect, Schema } from "effect";

import { launch } from "./app.ts";

const Message = Schema.String.check(
  Schema.isMinLength(2, { message: "Message is too short: use at least 2 characters" }),
  Schema.isMaxLength(6, { message: "Message is too long: use at most 6 characters" }),
);

const messageCommand = command(
  "message",
  object({
    command: constant("message"),
    message: argument(
      standardSchema(Schema.toStandardSchemaV1(Message), { metavar: "MESSAGE", placeholder: "hi" }),
      {
        description: message`The message to greet.`,
      },
    ),
  }),
  { description: message`Print a greeting.` },
);

const operands = {
  left: argument(float({ metavar: "LEFT" }), { description: message`The first number.` }),
  right: argument(float({ metavar: "RIGHT" }), { description: message`The second number.` }),
};

const mathCommand = command(
  "math",
  or(
    command("add", object({ command: constant("math add"), ...operands }), {
      description: message`Add two numbers.`,
    }),
    command("subtract", object({ command: constant("math subtract"), ...operands }), {
      description: message`Subtract the second number from the first.`,
    }),
  ),
  { description: message`Do basic arithmetic.` },
);

// Parse first, so --help and usage errors never need a valid environment.
const args = run(or(messageCommand, mathCommand), {
  programName: "cli-example",
  brief: message`Print greetings and do basic arithmetic.`,
  help: "both",
  completion: "both",
  helpSections: { commands: "Commands", options: "Options" },
  usageLine: [{ type: "ellipsis" }],
  errorUsage: "command",
  termWidth: "auto",
});

const main = Effect.gen(function* () {
  yield* Effect.logDebug("Running command", args.command);
  switch (args.command) {
    case "message":
      return yield* Console.log(`hello, ${args.message}`);
    case "math add":
      return yield* Console.log(args.left + args.right);
    case "math subtract":
      return yield* Console.log(args.left - args.right);
  }
});

launch(main);
