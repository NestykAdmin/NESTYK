export type CountTemplate = string | { one: string; other: string };

export function fillTemplate(
  template: CountTemplate,
  values: Record<string, string | number>,
): string {
  const count = values.count ?? values.n;
  const message = typeof template === "string" ? template : count === 1 || count === "1" ? template.one : template.other;
  return message.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}
