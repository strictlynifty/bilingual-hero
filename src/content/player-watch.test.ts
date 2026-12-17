import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import { watchPlayerRebuild } from "./player-watch.ts";

test("removing the overlay during a player rebuild asks for one reattach", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://www.netflix.com/watch/70196252" });
  const doc = dom.window.document;
  const host = doc.createElement("div");
  host.id = "bilingual-hero-overlay";
  doc.documentElement.append(host);
  let hits = 0;
  const stop = watchPlayerRebuild(doc, () => { hits += 1; });
  host.remove();
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(hits, 1);
  assert.equal(doc.querySelectorAll("#bilingual-hero-overlay").length, 0);
  doc.documentElement.append(host);
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(hits, 1);
  stop();
  dom.window.close();
});
