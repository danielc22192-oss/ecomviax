import { test } from "node:test";
import assert from "node:assert/strict";
import { APP_NAME } from "./index.ts";

test("el nombre de la aplicación está definido", () => {
  assert.equal(APP_NAME, "ECOMVIAX");
});
