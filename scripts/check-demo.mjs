import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
const dom = new JSDOM(readFileSync("LendLoop-Demo-v7.1-rc2.html", "utf8"), {
  runScripts: "dangerously",
  pretendToBeVisual: true,
  beforeParse(w) {
    w.structuredClone = structuredClone;
    w.HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    w.HTMLDialogElement.prototype.close = function () {
      this.open = false;
    };
  },
});
const doc = dom.window.document;
async function find(fn, label) {
  for (let i = 0; i < 100; i++) {
    const element = fn();
    if (element) return element;
    await wait(20);
  }
  throw Error("Missing " + label);
}
const drill = () =>
  [...doc.querySelectorAll("article")].find((el) =>
    el.textContent.includes("Cordless drill"),
  );
async function click(label, parent = () => doc) {
  const b = await find(
    () =>
      [...(parent()?.querySelectorAll("button") || [])].find(
        (el) => el.textContent.trim().startsWith(label) && !el.disabled,
      ),
    label,
  );
  b.click();
  await wait(30);
}
async function profile(name) {
  const el = doc.querySelector('[aria-label="Demo profile"]');
  el.value = name;
  el.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  await wait(30);
}
try {
  await click("Try the demo");
  await click("Request dates", drill);
  await click("Next 3 days");
  await click("Request to borrow");
  await profile("Maya");
  await click("Incoming requests");
  await click("Approve", drill);
  await profile("Admin");
  await click("All loans");
  assert.match((await find(drill, "approved drill")).textContent, /approved/i);
  console.log(
    "PASS standalone HTML, simulated request, approval and admin view (jsdom)",
  );
} finally {
  dom.window.close();
}
