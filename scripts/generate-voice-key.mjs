import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";

const file = ".env.local";
const variable = "AQUAVOICE_EXECUTION_SECRET";
const ignored = spawnSync("git", ["check-ignore", "--quiet", "--", file], { windowsHide: true });
if (ignored.status !== 0) {
  console.error("Use an ignored .env.local file for the voice execution secret.");
  process.exit(1);
}

const contents = readFileSync(file, "utf8");
const current = parseEnv(contents)[variable];
if (current && !/^[0-9a-f]{64}$/.test(current)) {
  console.error("Check the existing " + variable + " entry before configuring the database.");
  process.exit(1);
}
if (!current) {
  const line = variable + "=" + randomBytes(32).toString("hex");
  const entry = /^[ \t]*(?:export[ \t]+)?AQUAVOICE_EXECUTION_SECRET[ \t]*=[^\r\n]*/m;
  const newline = contents.includes("\r\n") ? "\r\n" : "\n";
  const updated = entry.test(contents) ? contents.replace(entry, line) :
    contents + (contents.endsWith("\n") || !contents ? "" : newline) + line + newline;
  writeFileSync(file, updated, { mode: 0o600 });
}
console.log(variable + " is set in .env.local.");
