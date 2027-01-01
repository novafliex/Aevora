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

test("installer upgrades and repairs in place instead of launching a legacy uninstaller", () => {
  const template = readFileSync(new URL("../src/templates/installer.nsi", import.meta.url), "utf8");
  assert.ok(!template.includes("$(choowHowToInstall)"), "language string typo would break every upgrade page");
  const hookInclude = template.indexOf('!include "{{installer_hooks}}"');
  const pluginDir = template.indexOf('!addplugindir "${ADDITIONALPLUGINSPATH}"');
  const helpers = template.indexOf("; Aevora in-place maintenance helpers.");
  assert.ok(hookInclude >= 0 && helpers > hookInclude && pluginDir > hookInclude && pluginDir < helpers,
    "nsis_tauri_utils must be registered before the maintenance functions that call it");

  const pageReinstall = template.split("Function PageReinstall\n")[1]?.split("FunctionEnd")[0] ?? "";
  assert.ok(pageReinstall.includes("Upgrade/Repair in place"));
  assert.ok(pageReinstall.includes("$(chooseHowToInstall)"));
  assert.ok(!pageReinstall.includes("$(uninstallBeforeInstalling)"), "upgrade must not offer a pre-install uninstall");
  assert.ok(pageReinstall.includes("ALLOWDOWNGRADES"), "downgrades stay guarded by the template switch");

  const pageLeave = template.split("Function PageLeaveReinstall")[1]?.split("FunctionEnd")[0] ?? "";
  assert.equal((pageLeave.match(/Goto reinst_uninstall/g) ?? []).length, 1,
    "only an explicit same-version uninstall choice may reach the legacy uninstaller");
  assert.match(pageLeave, /\$R0 = 0/, "same-version maintenance branch is required");
  assert.match(pageLeave, /Goto reinst_done\s*\n\s*reinst_uninstall:/,
    "upgrades, downgrades and repairs must never fall through into uninstall");

  const validate = template.split("Function AevoraValidateDestination")[1]?.split("FunctionEnd")[0] ?? "";
  assert.ok(validate.includes("Choose an empty folder separate from Seelen UI or legacy Aevora."));
  assert.ok(validate.includes("Choose an empty folder for Aevora."));
  assert.ok(validate.includes("Use the registered Aevora installation directory."));
  assert.ok(validate.includes("AevoraPendingPath") || template.includes('"AevoraPendingPath"'));
  assert.ok(template.includes("Function AevoraValidateDestination"));
  assert.ok(template.includes("Function AevoraPrepareInPlace"));
  assert.ok(template.includes("Function AevoraRestoreStaged"));
  assert.ok(template.includes("Function AevoraRollbackInstall"));
  assert.ok(template.includes("Function AevoraCommitInstall"));
  assert.ok(template.includes("Function AevoraRecoverInterrupted"));

  const installSection = template.split("Section Install\n")[1]?.split("SectionEnd")[0] ?? "";
  const preinstall = installSection.indexOf("NSIS_HOOK_PREINSTALL");
  const running = installSection.indexOf("CheckIfAppIsRunning");
  const prepare = installSection.indexOf("NSIS_HOOK_PREPARE_INPLACE");
  const mainBinary = installSection.indexOf('File "${MAINBINARYSRCPATH}"');
  assert.ok(preinstall >= 0 && running > preinstall && prepare > running && mainBinary > prepare,
    "destination validation and staging must run before any new file is extracted");
  assert.ok(installSection.includes("WriteUninstaller"));

  const hooks = readFileSync(new URL("../src/templates/installer-hooks.nsh", import.meta.url), "utf8");
  const macro = (name) => hooks.split("!macro " + name)[1]?.split("!macroend")[0] ?? "";
  const pre = macro("NSIS_HOOK_PREINSTALL");
  assert.ok(pre.indexOf("Call AevoraRecoverInterrupted") >= 0 &&
    pre.indexOf("Call AevoraRecoverInterrupted") < pre.indexOf("Call AevoraValidateDestination"),
    "interrupted updates must be recovered before the destination is classified");
  assert.ok(pre.includes("AevoraDeleteOwnedBackups"));
  assert.ok(pre.includes("aevora-service.exe\" stop"));
  assert.ok(pre.indexOf("aevora-service.exe\" stop") < pre.indexOf("Abort"), "a failed stop must abort before staging");

  const prepareHook = macro("NSIS_HOOK_PREPARE_INPLACE");
  assert.ok(prepareHook.indexOf("Call AevoraPrepareInPlace") >= 0 &&
    prepareHook.indexOf("Call AevoraPrepareInPlace") < prepareHook.indexOf("File /a"),
    "old entries must be staged before hook files are extracted");
  assert.ok(prepareHook.includes("aevora_hook.dll"));
  assert.ok(prepareHook.includes("AEVORA_INCLUDE_DEBUG_SYMBOLS"));

  const post = macro("NSIS_HOOK_POSTINSTALL");
  const installService = post.indexOf("aevora-service.exe\" install");
  const rollback = post.indexOf("Call AevoraRollbackInstall");
  const updateAssoc = post.indexOf("UPDATEFILEASSOC");
  const commit = post.indexOf("Call AevoraCommitInstall");
  assert.ok(installService >= 0 && rollback > installService && updateAssoc > rollback && commit > updateAssoc,
    "service failure must roll back before success only commits and clears backups");

  const postUninstall = macro("NSIS_HOOK_POSTUNINSTALL");
  assert.ok(postUninstall.includes("Call un.AevoraCleanupBackups"));
  assert.ok(template.includes("Function un.AevoraCleanupBackups"));
});

test("installer smoke test exercises a real v1.0.0 upgrade, residue, repair, rollback and safeguards", () => {
  const workflow = readYaml("../.github/workflows/installer-smoke.yml");
  const steps = workflow.jobs["install-uninstall"].steps;
  const install = steps.find((step) => step.id === "install");
  assert.ok(install && typeof install.run === "string");
  const run = install.run;

  for (const needle of [
    "https://github.com/novafliex/Aevora/releases/download/v1.0.0/Aevora_1.0.0_x64-setup.exe",
    "9F355393C2728ADBD7509BDA1F7E849DD22B8AB07B4D040C4A9339BE9DA5C654",
    "v1.0.0 CLI version check failed",
    "legacy-residue-sentinel",
    "legacy-theme-sentinel",
    "aevora-workspace",
    "Registered in-place upgrade",
    "Residue in-place upgrade",
    "Same-version repair",
    "Registered path mismatch",
    "Unknown occupied folder",
    "Seelen UI isolated folder",
    "Locked staging rollback",
    "AevoraPendingMode",
    "AevoraPendingPath",
    "Blocked recovery",
    "Recovery retry",
    "Assert-NoBackups",
    "Assert-Profile",
    "[System.IO.FileShare]::None",
  ]) {
    assert.ok(run.includes(needle), "missing smoke-test coverage: " + needle);
  }
  assert.ok(!run.includes("v1.0.1-aevora.1"), "the old preview must not be reused as the upgrade source");
  assert.ok(!run.includes("Aevora-Setup-1.0.1"), "the old preview installer URL must be removed");
  assert.match(run, /aevora-cli\.exe'\), \[System\.IO\.FileMode\]::Open/, "staging rollback must lock an owned file");

  const manifest = steps.find((step) => (step.run ?? "").includes("acceptance-manifest.json"));
  assert.ok(manifest.run.includes("published v1.0.0 residue and registered in-place upgrades"));
  assert.ok(manifest.run.includes("rollback/recovery"));
});
