import assert from "node:assert/strict";
import { test } from "node:test";
import { friendlyHostMessage } from "./host-message.ts";

test("a raw OpenSubtitles rate-limit line becomes a sentence", () => {
  const raw = "OpenSubtitles API 1 Rest API (Left RateLimit 12/17/2026, 5:21:55 PM";
  const friendly = friendlyHostMessage(raw);
  assert.equal(friendly, "OpenSubtitles is limiting requests until 12/17/2026, 5:21:55 PM.");
  assert.equal((friendly.match(/\(/g) || []).length, (friendly.match(/\)/g) || []).length);
  assert.doesNotMatch(friendly, /Rest API/);
});

test("ordinary host errors are left as they are", () => {
  assert.equal(friendlyHostMessage("Sign in to OpenSubtitles in Options. The password is not saved."), "Sign in to OpenSubtitles in Options. The password is not saved.");
  assert.equal(friendlyHostMessage("  "), "");
});
