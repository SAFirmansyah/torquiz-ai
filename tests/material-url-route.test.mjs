import assert from "node:assert/strict";
import test from "node:test";
import { POST } from "../app/api/material/url/route.ts";

test("deprecated URL material endpoint returns Gone without ingesting", async () => {
  const response = await POST();

  assert.equal(response.status, 410);
  assert.deepEqual(await response.json(), {
    error: "deprecated",
    message: "URL-based material uploads are disabled pending testing.",
  });
});
