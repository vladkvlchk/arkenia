/** What people write, and what of it is kept. */

/** Characters without a look of their own. Some turn the text around them, the others only pass for words. */
const UNSEEN = /(?!\n)[\p{Cc}\p{Cs}\u00AD\u061C\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/gu;
const HAS_WORDS = /[^\s\p{M}\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/u;

/** What somebody typed, as it is kept: "" if there is nothing in it to read. */
export function readableText(typed: string): string {
  const text = typed
    .normalize("NFC")
    .replace(/\r\n?|[\u2028\u2029]/g, "\n")
    .replace(/\t/g, " ")
    .replace(UNSEEN, "")
    .replace(/[^\S\n]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return HAS_WORDS.test(text) ? text : "";
}
