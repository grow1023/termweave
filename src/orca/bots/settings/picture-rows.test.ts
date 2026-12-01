import { describe, expect, it } from "bun:test";
import { BOT_MASCOT_GROUPS } from "../../../../shared/bots/avatar.ts";
import { findPicture, movePictureFocus } from "./picture-rows.ts";

const rows = [20, 10, 8, 8, 8];

describe("movePictureFocus", () => {
  it("moves left and right inside a row and stops at its ends", () => {
    expect(movePictureFocus(rows, { row: 2, col: 3 }, "ArrowRight")).toEqual({ row: 2, col: 4 });
    expect(movePictureFocus(rows, { row: 2, col: 3 }, "ArrowLeft")).toEqual({ row: 2, col: 2 });
    expect(movePictureFocus(rows, { row: 2, col: 0 }, "ArrowLeft")).toBeNull();
    expect(movePictureFocus(rows, { row: 2, col: 7 }, "ArrowRight")).toBeNull();
  });

  it("jumps to a row's ends with Home and End", () => {
    expect(movePictureFocus(rows, { row: 0, col: 5 }, "End")).toEqual({ row: 0, col: 19 });
    expect(movePictureFocus(rows, { row: 0, col: 5 }, "Home")).toEqual({ row: 0, col: 0 });
    expect(movePictureFocus(rows, { row: 0, col: 0 }, "Home")).toBeNull();
  });

  it("moves between rows, keeping the place or taking a shorter row's last tile", () => {
    expect(movePictureFocus(rows, { row: 0, col: 4 }, "ArrowDown")).toEqual({ row: 1, col: 4 });
    expect(movePictureFocus(rows, { row: 0, col: 15 }, "ArrowDown")).toEqual({ row: 1, col: 9 });
    expect(movePictureFocus(rows, { row: 3, col: 2 }, "ArrowUp")).toEqual({ row: 2, col: 2 });
    expect(movePictureFocus(rows, { row: 0, col: 2 }, "ArrowUp")).toBeNull();
    expect(movePictureFocus(rows, { row: 4, col: 2 }, "ArrowDown")).toBeNull();
  });

  it("skips an empty row and ignores other keys", () => {
    expect(movePictureFocus([3, 0, 3], { row: 0, col: 1 }, "ArrowDown")).toEqual({ row: 2, col: 1 });
    expect(movePictureFocus(rows, { row: 1, col: 1 }, "Enter")).toBeNull();
    expect(movePictureFocus(rows, { row: 9, col: 0 }, "ArrowRight")).toBeNull();
  });
});

describe("the picker's rows", () => {
  it("has five titled sets and finds every picture in exactly one of them", () => {
    expect(BOT_MASCOT_GROUPS.map((group) => group.key)).toEqual(["beasts", "cute", "robots", "explorers", "monsters"]);
    const ids = BOT_MASCOT_GROUPS.map((group) => group.ids);
    expect(findPicture(ids, "haetae")).toEqual({ row: 0, col: 0 });
    expect(findPicture(ids, "rivet")).toEqual({ row: 2, col: 0 });
    expect(findPicture(ids, "rock")).toEqual({ row: 4, col: 7 });
    expect(findPicture(ids, "nope" as never)).toBeNull();
  });
});
