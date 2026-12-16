import { test } from "node:test";
import assert from "node:assert/strict";
import { changedPrice, endSaleOf, regularOf, saleOf, salePrice } from "./percent-sale.ts";

test("20% off a regular price, to the rupee, the regular price struck through", () => {
  assert.deepEqual(saleOf({ price: 499, compare_at: null }, 20), { price: 399, compare_at: 499 });
  assert.equal(salePrice(250, 10), 225);
});

test("an option already on offer is taken off its regular price", () => {
  assert.equal(regularOf({ price: 400, compare_at: 500 }), 500);
  assert.deepEqual(saleOf({ price: 400, compare_at: 500 }, 30), { price: 350, compare_at: 500 });
  // an MRP not above the price is ignored
  assert.equal(regularOf({ price: 400, compare_at: 300 }), 400);
});

test("no sale for a bad percentage or no saving", () => {
  assert.equal(saleOf({ price: 100, compare_at: null }, 0), null);
  assert.equal(saleOf({ price: 100, compare_at: null }, 95), null);
  assert.equal(saleOf({ price: 0, compare_at: null }, 20), null);
  assert.equal(saleOf({ price: 1, compare_at: null }, 10), null);
});

test("ending the sale puts the regular price back", () => {
  assert.deepEqual(endSaleOf({ price: 399, compare_at: 499 }), { price: 499, compare_at: null });
  assert.deepEqual(endSaleOf({ price: 499, compare_at: null }), { price: 499, compare_at: null });
});

test("changedPrice: up or down by a percentage, rounded to the next or previous step", () => {
  assert.equal(changedPrice(100, { up: false, by: 20, to: 0, higher: false }), 80);
  assert.equal(changedPrice(99, { up: true, by: 10, to: 0, higher: true }), 108.9);
  assert.equal(changedPrice(99, { up: true, by: 10, to: 5, higher: true }), 110);
  assert.equal(changedPrice(99, { up: false, by: 10, to: 5, higher: false }), 85);
  assert.equal(changedPrice(10, { up: false, by: 100, to: 0, higher: false }), 0);
});
