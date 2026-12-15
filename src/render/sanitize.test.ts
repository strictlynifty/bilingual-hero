import assert from "node:assert/strict";
import { test } from "node:test";
import { runsToPlain, tokenizeSubtitle } from "./sanitize.ts";

test("<i> and <b> become runs and other tags stay visible text", () => {
  const runs = tokenizeSubtitle("A <i>line</i>\n<img src=x>");
  assert.equal(runsToPlain(runs), "A line\n<img src=x>");
  assert.equal(runs.some((run) => run.type === "italic"), true);
  assert.equal(JSON.stringify(runs).includes('"type":"image"'), false);
});
