import { describe, expect, it } from "vitest";
import { removerOf } from "../../src/domain/comments.js";
import { addr } from "../helpers/fake-chain.js";

describe("removerOf", () => {
  const [author, creator, moderator, stranger] = [addr(1), addr(2), addr(3), addr(4)];
  const as = (account: typeof author) => removerOf({ author }, account, creator, [moderator]);

  it("tells who takes the comment away", () => {
    expect(as(author)).toBe("author");
    expect(as(creator)).toBe("creator");
    expect(as(moderator)).toBe("moderator");
    expect(as(stranger)).toBeNull();
  });

  it("lets a creator delete their own words like anybody else", () => {
    expect(removerOf({ author: creator }, creator, creator, [creator])).toBe("author");
  });
});
