import { createRequire } from "node:module";

// Resolves to the package root from both src/ (tests) and dist/ (the published build),
// so the version always matches the package.json the release workflow stamped.
const packageJson = createRequire(import.meta.url)("../package.json") as { version: string };

export const PACKAGE_VERSION = packageJson.version;

export const UPDATE_COMMAND = "npm install --global teamroom@latest";

const VERSION_PATTERN = /^v?(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?$/;

/**
 * True when `installed` is an older release than `other`. Versions that do not
 * parse never count as older, so an odd server answer cannot nag anyone. A
 * prerelease is older than its release; prereleases of one version count as equal.
 */
export function isOlderVersion(installed: string, other: string): boolean {
  const mine = VERSION_PATTERN.exec(installed.trim());
  const theirs = VERSION_PATTERN.exec(other.trim());
  if (!mine || !theirs) return false;
  for (const part of [1, 2, 3]) {
    const difference = Number(mine[part]) - Number(theirs[part]);
    if (difference !== 0) return difference < 0;
  }
  return mine[4] !== undefined && theirs[4] === undefined;
}
