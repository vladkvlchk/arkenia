/** Blue is as frequent as the two others together. */
const FIELDS = ["bg-field", "bg-field-2", "bg-field", "bg-field-3"];

/** The paint under the letters of a campaign without a cover. The same name always gets the same one. */
export function fieldOf(name: string) {
  let sum = 0;
  for (const letter of name.trim()) sum = (sum * 31 + letter.codePointAt(0)!) % 9973;
  return FIELDS[sum % FIELDS.length];
}
