import { describe, expect, it } from "vitest";
import { changedFields, detailsChanges } from "../../src/domain/details-log.js";
import type { DetailsLogLine } from "../../src/domain/types.js";

/** A line of the log. Lines with the same `version` are under the same signature. */
function line(id: number, version: number, details: Partial<DetailsLogLine> = {}): DetailsLogLine {
  return {
    id,
    at: new Date(id * 1000),
    issuedAt: new Date(version * 1000),
    name: "Aurora",
    description: "Words.",
    links: {},
    ...details,
  };
}

const A = "https://covers.test/a";
const B = "https://covers.test/b";

describe("changedFields", () => {
  it("names what is different", () => {
    const before = { name: "a", description: "b", links: { website: "w", x: "x" }, coverUrl: A };
    expect(changedFields(before, before)).toEqual([]);
    expect(changedFields(before, { ...before, name: "x" })).toEqual(["name"]);
    expect(changedFields(before, { ...before, description: "x" })).toEqual(["description"]);
    expect(changedFields(before, { ...before, coverUrl: B })).toEqual(["cover"]);
    expect(changedFields(before, { ...before, coverUrl: undefined })).toEqual(["cover"]);
    expect(changedFields(before, { ...before, links: { website: "other", discord: "d" } })).toEqual([
      "website",
      "x",
      "discord",
    ]);
  });

  it("counts everything the first version has, and nothing that it leaves empty", () => {
    const full = { name: "a", description: "b", links: { x: "x" }, coverUrl: A };
    expect(changedFields(null, full)).toEqual(["name", "description", "x", "cover"]);
    expect(changedFields(null, { name: "a", description: "", links: {} })).toEqual(["name"]);
  });
});

describe("detailsChanges", () => {
  it("is empty for an empty log", () => {
    expect(detailsChanges([], true)).toEqual([]);
  });

  it("puts the newest first, each with what it replaced", () => {
    const changes = detailsChanges([line(1, 1), line(2, 2, { name: "Borealis" })], true);
    expect(changes).toMatchObject([
      { id: 2, before: { name: "Aurora" }, after: { name: "Borealis" }, changed: ["name"] },
      { id: 1, before: null, after: { name: "Aurora" }, changed: ["name", "description"] },
    ]);
  });

  it("counts the arrival of a cover as a part of the version it belongs to", () => {
    const changes = detailsChanges([line(1, 1), line(2, 1, { coverUrl: A })], true);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({
      id: 1,
      savedAt: new Date(1000), // the moment the words became public, not the cover
      before: null,
      after: { coverUrl: A },
      changed: ["name", "description", "cover"],
    });
  });

  it("compares the next version with the one before it, cover included", () => {
    const changes = detailsChanges(
      [line(1, 1), line(2, 1, { coverUrl: A }), line(3, 2, { coverUrl: A }), line(4, 2, { coverUrl: B })],
      true
    );
    expect(changes[0]).toMatchObject({ before: { coverUrl: A }, after: { coverUrl: B }, changed: ["cover"] });
  });

  // Signed with version 2, changed the words with version 3, and only then did the image arrive.
  it("counts a late cover as a part of the version it arrived in", () => {
    const changes = detailsChanges(
      [line(1, 1), line(2, 2), line(3, 3, { name: "Borealis" }), line(4, 3, { name: "Borealis", coverUrl: A })],
      true
    );
    expect(changes.map((c) => c.changed)).toEqual([["name", "cover"], [], ["name", "description"]]);
  });

  it("keeps the proof of the text when the cover arrives", () => {
    const proof = { message: "m", signature: "0x1" } as const;
    const [change] = detailsChanges([line(1, 1, { proof }), line(2, 1, { coverUrl: A })], true);
    expect(change!.proof).toEqual(proof);
  });

  it("uses the oldest of an incomplete log only as the one before", () => {
    const lines = [line(7, 7), line(8, 8, { name: "Borealis" })];
    expect(detailsChanges(lines, false)).toMatchObject([{ id: 8, before: { name: "Aurora" } }]);
  });
});
