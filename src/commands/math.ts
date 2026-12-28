import { object, or } from "@optique/core/constructs";
import { message } from "@optique/core/message";
import { map } from "@optique/core/modifiers";
import { argument, command } from "@optique/core/primitives";
import { float } from "@optique/core/valueparser";
import { Console } from "effect";

const operands = object({
  left: argument(float({ metavar: "LEFT" }), { description: message`The first number.` }),
  right: argument(float({ metavar: "RIGHT" }), { description: message`The second number.` }),
});

const addCommand = command(
  "add",
  map(operands, ({ left, right }) => Console.log(left + right)),
  { description: message`Add two numbers.` },
);

const subtractCommand = command(
  "subtract",
  map(operands, ({ left, right }) => Console.log(left - right)),
  { description: message`Subtract the second number from the first.` },
);

export const mathCommand = command("math", or(addCommand, subtractCommand), {
  description: message`Do basic arithmetic.`,
});
