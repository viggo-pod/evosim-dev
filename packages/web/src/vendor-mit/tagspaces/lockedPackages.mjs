import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { AppConfig, paths } from "@tagspaces/tagspaces-common";
import { defaultTitle, searchLocationIndex } from "@tagspaces/tagspaces-search";

const require = createRequire(import.meta.url);

export function lockedTagspacesSummary() {
  if (typeof AppConfig?.metaFolder !== "string" || AppConfig.metaFolder.length === 0) {
    throw new Error("missing @tagspaces/tagspaces-common export AppConfig.metaFolder");
  }
  if (typeof paths.extractTags !== "function") {
    throw new Error("missing @tagspaces/tagspaces-common export paths.extractTags");
  }
  if (typeof searchLocationIndex !== "function") {
    throw new Error("missing @tagspaces/tagspaces-search export searchLocationIndex");
  }
  if (typeof defaultTitle !== "function") {
    throw new Error("missing @tagspaces/tagspaces-search export defaultTitle");
  }

  const commonVersion = require("@tagspaces/tagspaces-common/package.json").version;
  const searchVersion = require("@tagspaces/tagspaces-search/package.json").version;
  return `@tagspaces/tagspaces-common@${commonVersion} @tagspaces/tagspaces-search@${searchVersion}`;
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  console.log(lockedTagspacesSummary());
}
