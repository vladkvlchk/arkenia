import { describe, expect, it } from "vitest";
import { readableText } from "../../src/domain/text.js";

describe("readableText", () => {
  it.each([
    ["leaves ordinary words alone", "When is the next round?", "When is the next round?"],
    ["keeps other alphabets, accents and emoji", "Коли раунд? Déjà vu 👩‍💻❤️", "Коли раунд? Déjà vu 👩‍💻❤️"],
    ["writes the same letters in the same way", "cafe\u0301", "caf\u00e9"],
    ["cuts the space around", "  \n hello \n ", "hello"],
    ["cuts the space at the ends of lines", "one  \ntwo", "one\ntwo"],
    ["knows the line breaks of other systems", "one\r\ntwo\rthree\u2028four", "one\ntwo\nthree\nfour"],
    ["leaves at most one empty line", "one\n\n\n \n\ntwo", "one\n\ntwo"],
    ["takes out what turns the text around", "send to \u202Eyxz.live\u202C", "send to yxz.live"],
    ["takes out spaces without a width", "ar\u200Bken\uFEFFia", "arkenia"],
    ["takes out what a database cannot store", "a\0b\uD800c", "abc"],
  ])("%s", (_, typed, kept) => expect(readableText(typed)).toBe(kept));

  it.each([
    ["nothing", ""],
    ["spaces", " \n\t "],
    ["spaces without a width", "\u200B\u2060"],
    ["a letter that is drawn as nothing", "\u3164"],
    ["an empty pattern of Braille", "\u2800"],
    ["an accent without a letter", "\u0301"],
    ["what joins an emoji, alone", "\u200D\uFE0F"],
  ])("finds nothing to read in %s", (_, typed) => expect(readableText(typed)).toBe(""));
});
