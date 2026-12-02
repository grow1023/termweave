import { expect, test } from "bun:test";
import { SHORTCUTS, matchShortcut, shortcutConflict } from "./shortcuts.ts";

const press = (key: string, code: string) => ({ key, code, ctrlKey: false, metaKey: true, shiftKey: true, altKey: false });

test("Mod+Shift+Y talks with the companion, also on a Korean layout, and clashes with no other shortcut", () => {
  expect(matchShortcut(press("Y", "KeyY"), true)).toBe("companion-talk");
  expect(matchShortcut(press("ㅛ", "KeyY"), true)).toBe("companion-talk");
  expect(matchShortcut(press("U", "KeyU"), true)).toBe("companion");
  expect(SHORTCUTS.find((shortcut) => shortcut.id === "companion-talk")?.keys).toEqual(["Mod", "Shift", "Y"]);
  expect(shortcutConflict("companion-talk", ["y"], {})).toBe(false);
});
