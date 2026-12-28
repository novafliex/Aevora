import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import yaml from "js-yaml";

const workflows = readdirSync(new URL("../.github/workflows/", import.meta.url))
  .filter((name) => /\.ya?ml$/.test(name));
const readYaml = (path) => yaml.load(readFileSync(new URL(path, import.meta.url), "utf8"));

test("only manual draft staging on main can write and checkout never persists credentials", () => {
  for (const file of workflows) {
    const workflow = readYaml("../.github/workflows/" + file);
    assert.deepEqual(workflow.permissions, { contents: "read" }, file);
    for (const [name, job] of Object.entries(workflow.jobs)) {
      if (file === "stage-release.yml" && name === "attach") {
        assert.deepEqual(Object.keys(workflow.on), ["workflow_dispatch"]);
        assert.equal(job.if, "github.ref == 'refs/heads/main'");
        assert.deepEqual(job.permissions, { actions: "read", contents: "write" });
        const stage = job.steps.find((step) => step.run?.includes("gh run download"));
        const smoke = readYaml("../.github/workflows/installer-smoke.yml");
        const upload = smoke.jobs[Object.keys(smoke.jobs)[0]].steps.find((step) => step.uses?.startsWith("actions/upload-artifact@"));
        assert.ok(stage.run.includes(upload.with.name.replace("${{ github.sha }}", "$BUILD_SHA")));
        assert.ok(stage.run.includes("acceptance-manifest.json"));
      } else if (job.permissions) assert.deepEqual(job.permissions, { contents: "read" }, file);
      for (const step of job.steps ?? []) {
        if (step.uses?.startsWith("actions/checkout@")) {
          assert.equal(step.with?.["persist-credentials"], false, file);
        }
      }
    }
  }
});

test("external workflow and local composite actions use immutable commit pins", () => {
  const allSteps = [...workflows.flatMap((file) =>
    Object.values(readYaml("../.github/workflows/" + file).jobs).flatMap((job) => job.steps ?? [])
  ), ...readYaml("../.github/actions/setup/action.yml").runs.steps];
  for (const step of allSteps) {
    if (!step.uses || step.uses.startsWith("./")) continue;
    assert.match(step.uses, /^[^@]+@[0-9a-f]{40}$/, "Unpinned action: " + step.uses);
  }
});

test("CI builds the UI and verifies optional bundles; toolchain-aware cache excludes executables", () => {
  const ci = readYaml("../.github/workflows/ci.yml");
  const steps = ci.jobs.frontend.steps;
  assert.ok(steps.some((step) => step.run?.includes("npm run build:ui")));
  assert.ok(steps.some((step) => step.run?.includes("git diff --exit-code -- src/static/widgets/aevora-")));
  const setup = readYaml("../.github/actions/setup/action.yml").runs.steps;
  const cache = setup.find((step) => step.uses?.startsWith("actions/cache@"));
  assert.ok(cache);
  assert.ok(!cache.with.path.includes("~/.cargo/bin"));
  assert.match(cache.with.key, /rust-toolchain\.toml/);
  assert.match(cache.with.key, /Cargo\.lock/);
  assert.match(cache.with["restore-keys"], /rust-toolchain\.toml/);
});

test("uninstaller requires successful stop and restore before deleting the startup task", () => {
  const hook = readFileSync(new URL("../src/templates/installer-hooks.nsh", import.meta.url), "utf8");
  const uninstall = hook.split("!macro NSIS_HOOK_PREUNINSTALL")[1]?.split("!macroend")[0] ?? "";
  const stop = uninstall.indexOf("aevora-service.exe\" stop");
  const abort = uninstall.indexOf("Abort");
  const remove = uninstall.indexOf("aevora-service.exe\" uninstall");
  assert.ok(stop >= 0 && abort > stop && remove > abort);
});

test("unsigned installer artifact is manual and gated on successful smoke test and strict licenses", () => {
  const workflow = readYaml("../.github/workflows/installer-smoke.yml");
  assert.deepEqual(Object.keys(workflow.on), ["workflow_dispatch"]);
  const retain = workflow.on.workflow_dispatch.inputs.retain_acceptance_artifact;
  assert.equal(retain.type, "boolean");
  assert.equal(retain.default, false);
  const steps = workflow.jobs["install-uninstall"].steps;
  const uninstall = steps.findIndex((step) => step.name === "Uninstall");
  const strict = steps.findIndex((step) => step.run?.includes("license-bundle.mjs --strict"));
  const manifest = steps.findIndex((step) => step.run?.includes("acceptance-manifest.json"));
  const upload = steps.findIndex((step) => step.uses?.startsWith("actions/upload-artifact@"));
  assert.ok(uninstall >= 0 && strict > uninstall && manifest > strict && upload > manifest);
  for (const index of [manifest, upload]) {
    assert.equal(steps[index].if, "${{ success() && inputs.retain_acceptance_artifact }}",
      "must not retain artifacts without successful verification and explicit opt-in");
  }
  assert.match(steps[upload].with.name, /unsigned-windows-acceptance/);
  assert.equal(steps[upload].with["if-no-files-found"], "error");
  assert.equal(steps[upload].with["retention-days"], 7);
  assert.match(steps[manifest].run, /Get-FileHash.*SHA256/);
  assert.ok(steps[manifest].run.includes("GITHUB_SHA"));
  assert.ok(steps[manifest].run.includes("interactiveAcceptance = 'not performed'"));
  assert.ok(!steps.some((step) => /release-action|create-release/.test(step.uses ?? "")));
});
