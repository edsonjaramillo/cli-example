import { object } from "@optique/core/constructs";
import { message } from "@optique/core/message";
import { map } from "@optique/core/modifiers";
import { argument, command } from "@optique/core/primitives";
import { standardSchema } from "@optique/standard-schema";
import { Console, Schema } from "effect";

const Message = Schema.String.check(
  Schema.isMinLength(2, { message: "Message is too short: use at least 2 characters" }),
  Schema.isMaxLength(6, { message: "Message is too long: use at most 6 characters" }),
);

export const messageCommand = command(
  "message",
  map(
    object({
      text: argument(
        standardSchema(Schema.toStandardSchemaV1(Message), {
          metavar: "MESSAGE",
          placeholder: "hi",
        }),
        { description: message`The message to greet.` },
      ),
    }),
    ({ text }) => Console.log(`hello, ${text}`),
  ),
  { description: message`Print a greeting.` },
);
