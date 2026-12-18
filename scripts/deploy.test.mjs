import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

function runDeploy(t, key, { scenario = "", token = "" } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "anima-deploy-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, "npx"), `#!/usr/bin/env bash
echo "$*" >> "$CALLS"
case "$1 $2 $3" in
  "convex function-spec --prod")
    [[ "$SCENARIO" != lookup-fails ]] || exit 2
    echo '{"url":"https://anima-test.convex.cloud"}' ;;
  "convex env list")
    echo AUTH_GOOGLE_ID=test
    [[ "$SCENARIO" != missing-google ]] && echo AUTH_GOOGLE_SECRET=test
    printf '%s\\n' JWT_PRIVATE_KEY=test JWKS=test ;;
esac
`, { mode: 0o700 });
  const callsFile = join(dir, "calls");
  writeFileSync(callsFile, "");
  const result = spawnSync("bash", ["deploy.sh"], {
    cwd: new URL("..", import.meta.url),
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      CALLS: callsFile,
      CONVEX_DEPLOY_KEY: key,
      CONVEX_DEPLOYMENT_TOKEN: token,
      SCENARIO: scenario,
    },
  });
  if (result.error) throw result.error;
  const calls = readFileSync(callsFile, "utf8").trim().split("\n").filter(Boolean);
  return { ...result, calls };
}

test("logged-in deploy targets production and uses the locked hosting CLI", (t) => {
  const result = runDeploy(t, "");
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.calls, [
    "convex function-spec --prod",
    "convex env list --prod",
    "convex env set --prod SITE_URL https://anima-test.convex.site",
    "convex deploy -y",
    "@convex-dev/static-hosting deploy --skip-convex",
  ]);
});

test("a production key targets its deployment without looking up the linked project", (t) => {
  const result = runDeploy(t, "prod:anima-key|test");
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.calls, [
    "convex env list",
    "convex env set SITE_URL https://anima-key.convex.site",
    "convex deploy -y",
    "@convex-dev/static-hosting deploy --skip-convex",
  ]);
});

test("deploy rejects non-production keys before calling Convex", (t) => {
  const result = runDeploy(t, "dev:anima-test|not-a-real-secret");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /must be a production deployment key/);
  assert.doesNotMatch(result.stderr, /not-a-real-secret/);
  assert.deepEqual(result.calls, []);
});

test("deploy also validates the CLI's alternate key variable", (t) => {
  const result = runDeploy(t, "", { token: "dev:anima-test|test" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /must be a production deployment key/);
  assert.deepEqual(result.calls, []);
});

test("deployment lookup failure stops before changing any state", (t) => {
  const result = runDeploy(t, "", { scenario: "lookup-fails" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Could not determine the production deployment/);
  assert.deepEqual(result.calls, ["convex function-spec --prod"]);
});

test("missing Google credentials stop deploy before changing any state", (t) => {
  const result = runDeploy(t, "prod:anima-key|test", { scenario: "missing-google" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Missing AUTH_GOOGLE_SECRET/);
  assert.deepEqual(result.calls, ["convex env list"]);
});
