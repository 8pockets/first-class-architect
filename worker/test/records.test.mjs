import assert from "node:assert/strict";
import test from "node:test";
import { savedRecords } from "../src/records.ts";
import { FAVORITE } from "../../principle_catalog/static/favorites.js";
import { NOTE } from "../../principle_catalog/static/steel-journal.js";

const cards = ["steel", "rc", "construction-concrete", "loads"].map(chapter => ({
  chapter, itemId: chapter + ".old", anchor: chapter + ".old", number: "Q001", prompt: "private",
}));
const edit = (id, key, value, ...parents) => ({ id, key, value, parents, at: "2026-10-01T00:00:00.000Z" });

test("only this subject's surviving notes, favorites and activity select past questions", () => {
  const history = [edit("a", NOTE + "steel.old", "note"), edit("b", FAVORITE + "rc.old", "true"),
    edit("c", NOTE + "construction-concrete.old", "another subject"),
    edit("d", FAVORITE + "loads.old", "true"), edit("e", FAVORITE + "loads.old", "false", "d"),
    edit("f", NOTE + "steel.current", "current")];
  assert.deepEqual(savedRecords(cards, [], "structure", false), []);
  const rows = savedRecords(cards, history, "structure", false);
  assert.deepEqual(rows.map(r => r.itemId), ["steel.old", "rc.old"]);
  assert.equal(rows[0].note, "note");
  assert.deepEqual(savedRecords(cards, history, "construction", false).map(r => r.itemId), ["construction-concrete.old"]);
  const stars = savedRecords(cards, history, "structure", true);
  assert.deepEqual(stars.map(r => r.itemId), ["rc.old"]);
  assert.ok(!("prompt" in stars[0]) && !("note" in stars[0]));
  assert.deepEqual(savedRecords(cards, [...history, edit("g", NOTE + "steel.old", null, "a"),
    edit("h", FAVORITE + "rc.old", "false", "b")], "structure", false), []);
});
