import { test } from "node:test";
import assert from "node:assert/strict";
import { aleatorio, desafioPkce, origenDe } from "./oauth.ts";

test("PKCE S256 coincide con el vector de la RFC 7636", () => {
  assert.equal(desafioPkce("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
});
test("los valores aleatorios son largos y distintos", () => {
  const a = aleatorio(), b = aleatorio();
  assert.ok(a.length >= 43 && a !== b);
});
test("el origen usa el host reenviado y rechaza hosts raros", () => {
  assert.equal(origenDe(new Headers({ "x-forwarded-host": "ecomviax-dev.vercel.app", "x-forwarded-proto": "https" })), "https://ecomviax-dev.vercel.app");
  assert.equal(origenDe(new Headers({ host: "localhost:3100" })), "http://localhost:3100");
  assert.throws(() => origenDe(new Headers({ host: "evil.com/path" })));
});
