"use strict";

const { Dex } = require("pokemon-showdown");
const { getActions } = require("./actions");
const { isSimpleAttack } = require("./move_candidates");

const dex = Dex.mod("gen4");

const SCHEMA_VERSION = 1;

const CATEGORIES = Object.freeze([
    "simple_attack",
    "complex_attack",
    "status_move",
    "switch",
    "forced_switch",
    "team_preview",
    "unknown_move",
    "unknown_action"
]);

function getPhase(request) {
    if (!request || request.wait) {
        return "wait";
    }

    if (request.teamPreview) {
        return "team_preview";
    }

    if (request.forceSwitch?.some(Boolean)) {
        return "forced_switch";
    }

    return "normal";
}

function makeEntry(action, category, name, reason, metadata = {}) {
    return {
        action,
        category,
        name,
        classificationReason: reason,
        evaluationStatus: "pending",
        score: null,
        evaluator: null,
        evaluationReason: null,
        ...metadata
    };
}

function classifyAction(request, action, phase) {
    const moveMatch = /^move ([1-9]\d*)$/.exec(action);

    if (moveMatch) {
        const slot = Number(moveMatch[1]);

        const entry = request.active?.[0]?.moves?.[slot - 1];

        const name = entry?.move || entry?.id || null;

        const metadata = {
            slot,
            moveId: null,
            pp: entry?.pp ?? null,
            maxpp: entry?.maxpp ?? null,
            disabled: entry?.disabled === true
        };

        if (!entry || typeof name !== "string" || !name.trim()) {
            return makeEntry(
                action,
                "unknown_move",
                name,
                "missing_move_metadata",
                metadata
            );
        }

        const move = dex.moves.get(name);

        if (!move.exists || move.gen > 4) {
            return makeEntry(
                action,
                "unknown_move",
                name,
                "unknown_or_non_gen4_move",
                metadata
            );
        }

        metadata.moveId = move.id;

        if (move.category === "Status") {
            return makeEntry(
                action,
                "status_move",
                move.name,
                "gen4_status_move",
                metadata
            );
        }

        // Hidden Power is handled separately by the
        // existing Dolphin attack evaluation path.
        if (move.id.startsWith("hiddenpower")) {
            return makeEntry(
                action,
                "complex_attack",
                move.name,
                "hidden_power_requires_type_resolution",
                metadata
            );
        }

        if (isSimpleAttack(move)) {
            return makeEntry(
                action,
                "simple_attack",
                move.name,
                "existing_simple_attack_predicate",
                metadata
            );
        }

        return makeEntry(
            action,
            "complex_attack",
            move.name,
            "requires_special_attack_evaluation",
            metadata
        );
    }

    const switchMatch = /^switch ([1-9]\d*)$/.exec(action);

    if (switchMatch) {
        const slot = Number(switchMatch[1]);
        const pokemon = request.side?.pokemon?.[slot - 1];

        return makeEntry(
            action,
            phase === "forced_switch"
                ? "forced_switch"
                : "switch",
            pokemon?.details || pokemon?.ident || null,
            phase === "forced_switch"
                ? "required_replacement"
                : "voluntary_switch",
            { slot }
        );
    }

    if (/^team [1-9]+$/.test(action)) {
        return makeEntry(
            action,
            "team_preview",
            action.slice(5),
            "ordered_team_selection"
        );
    }

    return makeEntry(
        action,
        "unknown_action",
        null,
        "unsupported_action_format"
    );
}

function buildActionInventory(request) {
    const phase = getPhase(request);
    const actions = getActions(request);

    if (!Array.isArray(actions)) {
        throw new TypeError("Invalid legal action list");
    }

    if (new Set(actions).size !== actions.length) {
        throw new Error("Duplicate legal actions");
    }

    const entries = actions.map(action =>
        classifyAction(request, action, phase)
    );

    return {
        schemaVersion: SCHEMA_VERSION,
        phase,
        legalActions: [...actions],
        entries
    };
}

function validateInventory(inventory) {
    if (
        !inventory ||
        inventory.schemaVersion !== SCHEMA_VERSION ||
        !Array.isArray(inventory.legalActions) ||
        !Array.isArray(inventory.entries)
    ) {
        throw new TypeError("Invalid action inventory");
    }

    const actions = inventory.legalActions;

    if (
        actions.some(action =>
            typeof action !== "string" || !action
        ) ||
        new Set(actions).size !== actions.length ||
        actions.length !== inventory.entries.length
    ) {
        throw new Error("Invalid action coverage");
    }

    for (let i = 0; i < actions.length; i++) {
        const entry = inventory.entries[i];

        if (
            !entry ||
            entry.action !== actions[i] ||
            !CATEGORIES.includes(entry.category)
        ) {
            throw new Error("Invalid action entry");
        }

        switch (entry.evaluationStatus) {
            case "pending":
                if (
                    entry.score !== null ||
                    entry.evaluator !== null ||
                    entry.evaluationReason !== null
                ) {
                    throw new Error("Invalid pending entry");
                }
                break;

            case "evaluated":
                if (
                    !Number.isFinite(entry.score) ||
                    typeof entry.evaluator !== "string" ||
                    !entry.evaluator.trim() ||
                    entry.evaluationReason !== null
                ) {
                    throw new Error("Invalid evaluated entry");
                }
                break;

            case "unsupported":
            case "failed":
                if (
                    entry.score !== null ||
                    entry.evaluator !== null ||
                    typeof entry.evaluationReason !== "string" ||
                    !entry.evaluationReason.trim()
                ) {
                    throw new Error("Invalid held entry");
                }
                break;

            default:
                throw new Error("Unknown evaluation status");
        }
    }

    return true;
}

function applyEvaluation(inventory, action, result) {
    validateInventory(inventory);

    const index = inventory.entries.findIndex(
        entry => entry.action === action
    );

    if (index < 0) {
        throw new Error("Action is not in legal inventory");
    }

    if (
        inventory.entries[index].evaluationStatus !== "pending"
    ) {
        throw new Error("Action already processed");
    }

    if (!result || typeof result !== "object") {
        throw new TypeError("Invalid evaluation result");
    }

    const updated = structuredClone(inventory);
    const entry = updated.entries[index];

    if (result.status === "evaluated") {
        if (
            !Number.isFinite(result.score) ||
            typeof result.evaluator !== "string" ||
            !result.evaluator.trim()
        ) {
            throw new Error("Invalid evaluated score");
        }

        entry.evaluationStatus = "evaluated";
        entry.score = result.score;
        entry.evaluator = result.evaluator;

    } else if (
        result.status === "unsupported" ||
        result.status === "failed"
    ) {
        if (
            typeof result.reason !== "string" ||
            !result.reason.trim() ||
            (result.score !== undefined && result.score !== null)
        ) {
            throw new Error("Invalid unresolved evaluation");
        }

        entry.evaluationStatus = result.status;
        entry.evaluationReason = result.reason;

    } else {
        throw new Error("Invalid evaluation status");
    }

    validateInventory(updated);

    return updated;
}

function summarizeInventory(inventory) {
    validateInventory(inventory);

    const counts = {
        pending: 0,
        evaluated: 0,
        unsupported: 0,
        failed: 0
    };

    const categories = Object.fromEntries(
        CATEGORIES.map(category => [category, 0])
    );

    for (const entry of inventory.entries) {
        counts[entry.evaluationStatus]++;
        categories[entry.category]++;
    }

    const total = inventory.legalActions.length;

    return {
        phase: inventory.phase,
        legalActionCount: total,
        managedActionCount: inventory.entries.length,
        managementComplete: true,
        managementCoverage: total
            ? inventory.entries.length / total
            : null,
        evaluationCoverage: total
            ? counts.evaluated / total
            : null,
        allActionsAccountedFor: counts.pending === 0,
        allActionsEvaluated:
            total > 0 && counts.evaluated === total,
        counts,
        categories
    };
}

module.exports = Object.freeze({
    SCHEMA_VERSION,
    CATEGORIES,
    buildActionInventory,
    validateInventory,
    applyEvaluation,
    summarizeInventory
});
