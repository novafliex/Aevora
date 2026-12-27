import assert from "node:assert/strict";
import test from "node:test";
import { uniqueFolderItems } from "./knownFolderItems.ts";

test("overlapping folder paths do not duplicate searchable files, preserving the original path", () => {
  const original = "C:\\Users\\Fliex\\Docs\\报告.docx";
  const items = uniqueFolderItems([[original, "C:\\One\\a.txt"], ["c:/users/fliex/docs/报告.docx", "C:\\Two\\a.txt"]]);
  assert.deepEqual(items.map((item) => item.path), [original,"C:\\One\\a.txt","C:\\Two\\a.txt"]);
  assert.equal(items[0]?.display_name,"报告.docx");
});
