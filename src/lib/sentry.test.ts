import { describe, expect, it } from "vitest";
import { sentryOptions } from "./sentry";

describe("sentryOptions", () => {
  it("stays off without a DSN", () => {
    expect(sentryOptions(undefined, undefined)).toBeNull();
    expect(sentryOptions("   ", "abc")).toBeNull();
  });

  it("sends errors only, without user data", () => {
    const options = sentryOptions("https://public@example.invalid/1", "abc123");
    expect(options).not.toBeNull();
    expect(options?.sendDefaultPii).toBe(false);
    expect(options).not.toHaveProperty("tracesSampleRate");
    expect(options?.release).toBe("abc123");
  });

  it("drops session reporting but keeps the error handlers", () => {
    const options = sentryOptions("https://public@example.invalid/1", undefined);
    const kept = options?.integrations([{ name: "BrowserSession" }, { name: "GlobalHandlers" }]);
    expect(kept?.map((integration) => integration.name)).toEqual(["GlobalHandlers"]);
  });
});
