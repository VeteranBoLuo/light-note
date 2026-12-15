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
      input: input instanceof z.ZodType ? input : z.strictObject(input),
      output,
      exampleInput,
      exampleOutput,
      run,
      errors,
    },
  ];
}

// Tool pickers and the website contract table both consume root-level properties.
function variantFields(shapes) {
  const fields = {};
  for (const name of new Set(shapes.flatMap(Object.keys))) {
    const choices = [...new Set(shapes.flatMap((shape) => shape[name] ? [shape[name]] : []))];
    const field = choices.length === 1 ? choices[0] : z.union(choices);
    fields[name] = shapes.every((shape) => shape[name]) ? field : field.optional();
  }
  return z.strictObject(fields);
}

export function variantInput(...shapes) {
  const alternatives = z.union(shapes.map((shape) => z.strictObject(shape)));
  const { anyOf } = z.toJSONSchema(alternatives, { io: 'input' });
  return variantFields(shapes)
    .refine((input) => alternatives.safeParse(input).success, '参数须符合所选操作，且只能匹配一种用法。')
    .meta({ allOf: [{ anyOf }] });
}

export function variantOutput(...branches) {
  const fields = variantFields(branches.map((branch) => branch.shape));
  const { properties, required } = z.toJSONSchema(fields);
  return z.union(branches).meta({ type: 'object', properties, ...(required ? { required } : {}) });
}
