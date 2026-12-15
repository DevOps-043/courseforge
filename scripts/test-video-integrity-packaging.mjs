import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { test } from "node:test";
import { zipFunction } from "@netlify/zip-it-and-ship-it";

const repository = fileURLToPath(new URL("../", import.meta.url));
const options = {
  basePath: repository, repositoryRoot: repository,
  config: { "*": { nodeBundler: "esbuild", nodeVersion: "22" } },
};
const destination = path.join(repository, ".tmp", "video-integrity-packaging", String(process.pid));

test("Netlify reconoce el cron del consumidor y empaqueta la verificación compartida como background", { timeout: 60_000 }, async () => {
  const background = await zipFunction(path.join(repository, "apps/web/netlify/functions/video-integrity-background.ts"), destination, options);
  assert.ok(background);
  assert.equal(background.invocationMode, "background");
  assert.ok(background.inputs?.some(input => input.replaceAll("\\", "/").endsWith("apps/api/src/features/video-integrity/video-integrity.service.ts")));
  const scheduled = await zipFunction(path.join(repository, "apps/web/netlify/functions/video-integrity-reconcile.ts"), destination, options);
  assert.ok(scheduled);
  assert.equal(scheduled.schedule, "*/2 * * * *");
  assert.notEqual(scheduled.invocationMode, "background");
});
