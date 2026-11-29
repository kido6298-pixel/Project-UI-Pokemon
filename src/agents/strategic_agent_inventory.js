"use strict";

const {
    StrategicAgentDolphin
} = require("./strategic_agent_dolphin");

const {
    buildActionInventory,
    validateInventory,
    applyEvaluation,
    summarizeInventory
} = require("../strategic_action_inventory");

function unresolvedReason(entry, mode) {
    if (mode === "fallback") {
        return "legacy_fallback_score_not_observed";
    }

    if (mode === "delegated") {
        return "delegated_phase_score_not_observed";
    }

    switch (entry.category) {
        case "status_move":
            return "status_move_not_in_attack_search";

        case "complex_attack":
            return "complex_attack_not_in_recorded_search";

        case "switch":
            return "switch_not_in_recorded_search";

        case "simple_attack":
            return "simple_attack_not_in_recorded_search";

        default:
            return "action_not_in_recorded_search";
    }
}

function reconcileInventory(
    inventory,
    candidates,
    selectedAction,
    mode
) {
    validateInventory(inventory);

    if (!Array.isArray(candidates)) {
        throw new TypeError("Invalid search candidates");
    }

    if (!["search", "fallback", "delegated"].includes(mode)) {
        throw new Error("Invalid reconciliation mode");
    }

    if (mode !== "search" && candidates.length !== 0) {
        throw new Error("Unexpected candidates for delegated mode");
    }

    if (!inventory.legalActions.includes(selectedAction)) {
        throw new Error("Selected action not in legal inventory");
    }

    const candidateMap = new Map();

    for (const candidate of candidates) {
        if (
            !candidate ||
            !inventory.legalActions.includes(candidate.action)
        ) {
            throw new Error("Nonlegal search candidate");
        }

        if (candidateMap.has(candidate.action)) {
            throw new Error("Duplicate search candidate");
        }

        if (!Number.isFinite(candidate.score)) {
            throw new Error("Nonfinite search candidate score");
        }

        candidateMap.set(candidate.action, candidate);
    }

    if (
        mode === "search" &&
        !candidateMap.has(selectedAction)
    ) {
        throw new Error("Selected action missing from search");
    }

    let updated = inventory;

    for (const entry of inventory.entries) {
        const candidate = candidateMap.get(entry.action);

        if (candidate) {
            updated = applyEvaluation(
                updated,
                entry.action,
                {
                    status: "evaluated",
                    score: candidate.score,
                    evaluator: "legacy_dolphin_search"
                }
            );
        } else {
            updated = applyEvaluation(
                updated,
                entry.action,
                {
                    status: "unsupported",
                    reason: unresolvedReason(entry, mode)
                }
            );
        }
    }

    return {
        mode,
        selectedAction,
        selectedActionEvaluated:
            candidateMap.has(selectedAction),
        inventory: updated,
        summary: summarizeInventory(updated)
    };
}

class StrategicAgentInventory extends StrategicAgentDolphin {
    constructor(...args) {
        super(...args);

        this.inventoryHistory = [];
        this.inventoryErrors = 0;
        this.lastInventoryError = null;
    }

    async choose(request) {
        const previousLength = this.searchHistory.length;

        let inventory = null;

        try {
            inventory = buildActionInventory(request);
        } catch (error) {
            this.inventoryErrors++;
            this.lastInventoryError = error.message;
        }

        // Preserve the existing decision path.
        const action = await super.choose(request);

        if (!inventory) {
            return action;
        }

        try {
            const added =
                this.searchHistory.length - previousLength;

            if (added !== 0 && added !== 1) {
                throw new Error("Unexpected search history growth");
            }

            const search = added === 1
                ? this.searchHistory.at(-1)
                : null;

            if (search && search.chosen.action !== action) {
                throw new Error("Search action mismatch");
            }

            const mode = search
                ? "search"
                : inventory.phase === "normal"
                    ? "fallback"
                    : "delegated";

            const result = reconcileInventory(
                inventory,
                search?.candidates ?? [],
                action,
                mode
            );

            this.inventoryHistory.push({
                turn: this.state.turn,
                ...result
            });

        } catch (error) {
            this.inventoryErrors++;
            this.lastInventoryError = error.message;
        }

        // Diagnostics must never replace the legacy action.
        return action;
    }
}

module.exports = Object.freeze({
    StrategicAgentInventory,
    reconcileInventory
});
