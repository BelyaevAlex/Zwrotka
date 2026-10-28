import { describe, expect, it } from "vitest";
import { chainKey } from "./chain";

describe("chainKey", () => {
  it("normalises spellings of the same chain", () => {
    expect(chainKey("Lidl")).toBe("lidl");
    expect(chainKey("Lidl sp. z o.o")).toBe("lidl");
    expect(chainKey("LIDL Polska")).toBe("lidl");
    expect(chainKey("Żabka")).toBe("zabka");
    expect(chainKey("Żabka Polska sp. z o.o.")).toBe("zabka");
    expect(chainKey("Mój Recyklomat")).toBe("moj-recyklomat");
    expect(chainKey("Biedronka")).toBe("biedronka");
  });

  it("keeps unknown chains as a slug and returns null for empty input", () => {
    expect(chainKey("Sklep u Ani")).toBe("sklep-u-ani");
    expect(chainKey("  ")).toBeNull();
    expect(chainKey(undefined)).toBeNull();
  });
});
