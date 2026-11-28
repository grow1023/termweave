import { expect, test } from "bun:test";

import type { CompanionNotice } from "../../shared/companion.ts";
import { AUTO_LOOK_MS, nextAutoLook } from "./Companion.tsx";

const notice = (key: string): CompanionNotice => ({ key, kind: "finished", pane_id: "w1:p1", terminal: "P3 api" });

test("the companion looks by itself at a new notice, once, and not again within five minutes", () => {
  const now = 10 * AUTO_LOOK_MS;
  expect(nextAutoLook([notice("a"), notice("b")], new Set(), -Infinity, now)?.key).toBe("a");
  expect(nextAutoLook([notice("a"), notice("b")], new Set(["a"]), now - 1000, now)).toBeNull();
  expect(nextAutoLook([notice("a"), notice("b")], new Set(["a"]), now - AUTO_LOOK_MS, now)?.key).toBe("b");
  expect(nextAutoLook([notice("a")], new Set(["a"]), -Infinity, now)).toBeNull();
});

test("a dragged size holds as far as the screen allows, and the window stays whole", () => {
  const { windowPlace } = require("./Companion.tsx") as typeof import("./Companion.tsx");
  // no size: the width is the stylesheet's
  expect(windowPlace({ right: 16, bottom: 96 }, 900, null, 1280).width).toBeUndefined();
  expect(windowPlace({ right: 16, bottom: 96 }, 900, { width: 700, height: 500 }, 1280)).toEqual({ right: 16, bottom: 152, height: 500, width: 700 });
  // larger than the screen: cut to it, and moved so the top and the left stay on screen
  expect(windowPlace({ right: 600, bottom: 400 }, 800, { width: 5000, height: 5000 }, 1000)).toEqual({ right: 8, bottom: 8, height: 784, width: 984 });
  // smaller than is usable: the least size
  expect(windowPlace({ right: 16, bottom: 96 }, 900, { width: 10, height: 10 }, 1280)).toMatchObject({ height: 320, width: 320 });
});
