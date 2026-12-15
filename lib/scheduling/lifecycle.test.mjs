import test from "node:test";
import assert from "node:assert/strict";
import {
  claimProposalDecision,
  hasValidProposalLineage,
  isCurrentBaseVersion,
  isSimulationAwaitingDecision,
} from "./lifecycle.ts";

test("only valid and exception-required simulations can be decided", () => {
  assert.equal(isSimulationAwaitingDecision("valid"), true);
  assert.equal(isSimulationAwaitingDecision("exception_required"), true);
  for (const status of ["pending", "rejected", "approved", "simulated"]) {
    assert.equal(isSimulationAwaitingDecision(status), false);
  }
});

test("proposal must descend from the simulation base and that base must still be current", () => {
  assert.equal(hasValidProposalLineage("base-1", "base-1"), true);
  assert.equal(hasValidProposalLineage("base-2", "base-1"), false);
  assert.equal(hasValidProposalLineage("base-1", null), false);
  assert.equal(hasValidProposalLineage(null, "base-1"), false);
  assert.equal(isCurrentBaseVersion("base-1", "base-1"), true);
  assert.equal(isCurrentBaseVersion("base-1", "base-2"), false);
  assert.equal(isCurrentBaseVersion("base-1", null), false);
  assert.equal(isCurrentBaseVersion(null, "base-1"), false);
});

test("two concurrent decisions can claim a proposed version only once", async () => {
  let status = "proposed";
  const compareAndSet = async (expected, next) => {
    // Mirrors UPDATE ... WHERE status = expected: the check and write are
    // one indivisible operation from the perspective of concurrent callers.
    if (status !== expected) return { data: null, error: null };
    status = next;
    return { data: { id: "version-1" }, error: null };
  };

  const results = await Promise.all([
    claimProposalDecision(compareAndSet, "published"),
    claimProposalDecision(compareAndSet, "published"),
  ]);

  assert.equal(results.filter((result) => result.success).length, 1);
  assert.equal(results.filter((result) => !result.success).length, 1);
  assert.equal(status, "published");
});

test("a rejected proposal cannot subsequently be approved", async () => {
  let status = "proposed";
  const compareAndSet = async (expected, next) => {
    if (status !== expected) return { data: null, error: null };
    status = next;
    return { data: { id: "version-2" }, error: null };
  };

  const rejected = await claimProposalDecision(compareAndSet, "rejected");
  const laterApproval = await claimProposalDecision(compareAndSet, "published");

  assert.equal(rejected.success, true);
  assert.equal(laterApproval.success, false);
  assert.match(laterApproval.error, /already approved or rejected/);
  assert.equal(status, "rejected");
});

test("database compare-and-set errors are returned without claiming success", async () => {
  const result = await claimProposalDecision(
    async () => ({ data: null, error: { message: "database unavailable" } }),
    "published"
  );
  assert.deepEqual(result, { success: false, error: "database unavailable" });
});
