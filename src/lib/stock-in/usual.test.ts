import assert from "node:assert/strict";
import { test } from "node:test";
import { usualPack } from "./usual.ts";

const boxes = [
  { id: "red", pack: 1 },
  { id: "red24", unit: "red", pack: 24 },
  { id: "red50", unit: "red", pack: 50 },
  { id: "blue50", unit: "blue", pack: 50 },
];
const of = (recent: string[], sizes: number[]) => ({ recent, sizes: new Map([["p", sizes]]) });

test("no box sizes: loose", () => {
  assert.equal(usualPack("red", "p", boxes, of([], [])), 1);
  assert.equal(usualPack("red", "other", boxes, of(["red24"], [24])), 1);
});
test("never stocked in a box: the first size made", () => assert.equal(usualPack("red", "p", boxes, of([], [50, 24])), 50));
test("the size last stocked wins over the first made", () => assert.equal(usualPack("red", "p", boxes, of(["red24", "red50"], [50, 24])), 24));
test("an option's own last box wins over a newer one of another option", () => assert.equal(usualPack("red", "p", boxes, of(["blue50", "red24"], [50, 24])), 24));
test("an option never stocked follows the product", () => assert.equal(usualPack("green", "p", boxes, of(["red24", "blue50"], [50, 24])), 24));
test("a size taken off the list isn't started on", () => {
  assert.equal(usualPack("red", "p", boxes, of(["red24", "red50"], [50])), 50);
  assert.equal(usualPack("red", "p", boxes, of(["red24"], [])), 1);
});
