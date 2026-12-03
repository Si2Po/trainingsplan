import { deepStrictEqual as assertEquals } from "node:assert";
import { changeText, dbSteps, loadChange, platesFor, platesText, snapKg, stepKg } from "./plates.ts";

Deno.test("Hantel-Stufen: paarweise bis 10,61 kg, eine Hantel allein bis 17,11 kg", () => {
  assertEquals(dbSteps("pair"), [2.11, 3.11, 4.61, 5.61, 7.11, 8.11, 9.61, 10.61]);
  const one = dbSteps("single");
  assertEquals(one[0], 2.11);
  assertEquals(one.at(-1), 17.11);
  assertEquals(one.includes(16.11), false); // 2 × 2,5 + 2 × 1,25 + 0,5 passt nicht mehr
});

Deno.test("Runden und Stufen", () => {
  assertEquals(snapKg(8, "pair"), 8.11);
  assertEquals(snapKg(6, "pair"), 5.61);
  assertEquals(stepKg(5.61, "pair", 1), 7.11);
  assertEquals(stepKg(10.61, "pair", 1), 10.61);
  assertEquals(stepKg(2.11, "pair", -1), 2.11);
});

Deno.test("Anweisungen zum Umstecken", () => {
  assertEquals(platesText(platesFor(7.11, "pair")), "je Seite 2,5");
  assertEquals(platesText(platesFor(2.11, "pair")), "nur die Stange");
  assertEquals(changeText(platesFor(5.61, "pair"), platesFor(7.11, "pair")), "je Seite 1,25 und 0,5 runter, 2,5 drauf");
  assertEquals(loadChange(7.11, 8.11, "pair"), "8,11 kg – je Seite 0,5 drauf (beide Hanteln)");
  assertEquals(loadChange(12.11, 13.11, "single"), "13,11 kg – je Seite 0,5 drauf");
});
