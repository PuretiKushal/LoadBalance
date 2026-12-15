export type ProposalDecision = "published" | "rejected";

type CompareAndSetResult = {
  data: { id: string } | null;
  error?: { message: string } | null;
};

export function isSimulationAwaitingDecision(status: string): status is "valid" | "exception_required" {
  return status === "valid" || status === "exception_required";
}

export function hasValidProposalLineage(proposalBaseVersionId: string | null, simulationBaseVersionId: string | null) {
  return proposalBaseVersionId !== null && simulationBaseVersionId !== null && proposalBaseVersionId === simulationBaseVersionId;
}

export function isCurrentBaseVersion(simulationBaseVersionId: string | null, currentBaseVersionId: string | null) {
  return simulationBaseVersionId !== null && currentBaseVersionId !== null && simulationBaseVersionId === currentBaseVersionId;
}

/**
 * Claims a proposal decision using a database compare-and-set operation.
 * The caller must implement compareAndSet as one UPDATE constrained by
 * both the proposal id and expected current status ("proposed").
 */
export async function claimProposalDecision(
  compareAndSet: (expectedStatus: "proposed", nextStatus: ProposalDecision) => Promise<CompareAndSetResult>,
  nextStatus: ProposalDecision
): Promise<{ success: true; id: string } | { success: false; error: string }> {
  const { data, error } = await compareAndSet("proposed", nextStatus);
  if (error) return { success: false, error: error.message };
  if (!data) {
    return {
      success: false,
      error: "This proposal was already approved or rejected. Refresh the page to see the latest status.",
    };
  }
  return { success: true, id: data.id };
}
