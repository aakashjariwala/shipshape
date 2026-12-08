// npm test
import test from "node:test";
import assert from "node:assert/strict";
import { scanText } from "./privacy.mjs";

const kinds = (text, allow) => scanText(text, allow).map((f) => f.kind).sort();

test("finds real-looking personal data", () => {
  assert.deepEqual(kinds("Email jane.doe@gmail.com"), ["email"]);
  assert.deepEqual(kinds("Call (317) 482-9910"), ["phone number"]);
  assert.deepEqual(kinds("Visa 4539 1488 0343 6467"), ["card number"]);
  assert.deepEqual(kinds("Chase Sapphire ••6548"), ["card ending"]);
  assert.deepEqual(kinds("SSN 123-45-6789"), ["SSN"]);
  assert.deepEqual(kinds("Pickup at 627 N Delaware St"), ["street address"]);
  assert.deepEqual(kinds("Took Vyvanse at 8 AM"), ["health term"]);
  // Built at runtime so this file doesn't trip secret scanners (including check.mjs).
  assert.deepEqual(kinds(`key ${["sk", "ant", "x".repeat(20)].join("-")}`), ["token"]);
});

test("leaves made-up and ordinary text alone", () => {
  assert.deepEqual(kinds("sam@example.com, 317-555-0142, (555) 555-1234"), []);
  assert.deepEqual(kinds("Spent $2,127 · Net worth $85,772 · Dec 7, 2026 · 2026-12-07 · 12,345,678 steps"), []);
  assert.deepEqual(kinds("Meal prep Sunday, 160 g protein, order #10293"), []);
  assert.deepEqual(kinds("1234 5678 9012 3456"), []); // fails Luhn
  assert.deepEqual(kinds("Card •••• 0000, test card ending in 4242"), []);
  assert.deepEqual(kinds("Use 4242 4242 4242 4242 or 4111-1111-1111-1111 to test checkout"), [], "published test card numbers pass");
});

test("allow list", () => {
  assert.deepEqual(kinds("Contact: me@mysite.dev", ["me@mysite.dev"]), []);
  assert.deepEqual(kinds("Contact: me@mysite.dev", ["/@mysite\\.dev$/"]), []);
});

test("masks what it reports", () => {
  const [f] = scanText("jane.doe@gmail.com");
  assert.equal(f.match, "ja…@gmail.com");
  const [c] = scanText("4539 1488 0343 6467");
  assert.ok(!c.match.includes("1488 0343"));
});

test("an email glued to the next word on the page still counts as made-up", () => {
  assert.deepEqual(scanText("alexr@purdue.exampleLOG OUT"), []);
  assert.equal(scanText("Contact JANE@GMAIL.COM").length, 1);
});

test("the end of a phone number next to a place name isn't a street address", () => {
  assert.deepEqual(scanText("555-555-0110\tUniversity St. Parking Garage"), []);
  assert.equal(scanText("Ship it to 742 Evergreen Terrace").length, 1);
});
