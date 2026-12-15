import { readdirSync, statSync } from "node:fs";
import { spawn } from "node:child_process";
import { join } from "node:path";

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (name.endsWith(".test.ts")) out.push(path);
  }
  return out;
}

const files = walk("src");
if (files.length === 0) {
  console.error("No tests found.");
  process.exit(1);
}
const child = spawn(process.execPath, ["--experimental-strip-types", "--test", ...files], {
  stdio: "inherit",
});
child.on("exit", (code) => process.exit(code ?? 1));
