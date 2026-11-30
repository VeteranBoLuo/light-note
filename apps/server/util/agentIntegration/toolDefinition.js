import { z } from 'zod';

export function define(
  group,
  action,
  name,
  titleText,
  description,
  examplePrompt,
  input,
  output,
  exampleInput,
  exampleOutput,
  run,
  errors = [],
) {
  return [
    name,
    {
      name,
      group,
      action,
      title: titleText,
      description,
      examplePrompt,
      input: z.strictObject(input),
      output,
      exampleInput,
      exampleOutput,
      run,
      errors,
    },
  ];
}
