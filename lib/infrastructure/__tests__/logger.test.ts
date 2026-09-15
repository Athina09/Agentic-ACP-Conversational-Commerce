import { expect, it } from "vitest";
import { redactLog } from "../logger";
it("redacts credentials in nested provider errors and fields", () => {
  expect(redactLog({ error: "fetch https://example.test?api_key=private-value&q=shoes", nested: [{ authorization: "Bearer private", message: "Bearer private-token" }] })).toEqual({ error: "fetch https://example.test?api_key=[REDACTED]&q=shoes", nested: [{ authorization: "[REDACTED]", message: "Bearer [REDACTED]" }] });
});
