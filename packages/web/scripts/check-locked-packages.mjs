import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const modulePath = fileURLToPath(
  new URL("../src/vendor-mit/tagspaces/lockedPackages.mjs", import.meta.url),
);

const result = spawnSync(process.execPath, [modulePath], { encoding: "utf8" });
if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);

const output = result.stdout ?? "";
if (result.status !== 0 || !output.includes("4.8.9") || !output.includes("4.9.3")) {
  console.error("check-locked-packages: stdout must include 4.8.9 and 4.9.3");
  process.exit(result.status && result.status !== 0 ? result.status : 1);
}
