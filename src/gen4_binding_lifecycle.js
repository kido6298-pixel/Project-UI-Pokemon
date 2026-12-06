"use strict";

const {
    BINDING_MOVES
} = require("./gen4_residual_binding_event");

const SIDES = ["own", "enemy"];

function object(value) {
    return value !== null &&
        typeof value === "object" &&
        !Array.isArray(value);
}

function identity(value) {
    return typeof value === "string" &&
        value.trim().length > 0 &&
        value.length <= 256;
}

function opposite(side) {
    return side === "own" ? "enemy" : "own";
}

function validMember(member) {
    return object(member) &&
        identity(member.memberId) &&
        Number.isInteger(member.currentHP) &&
        Number.isInteger(member.maxHP) &&
        member.maxHP >= 1 &&
        member.maxHP <= 714 &&
        member.currentHP >= 0 &&
        member.currentHP <= member.maxHP &&
        typeof member.active === "boolean";
}

function validState(state) {
    return object(state) &&
        validMember(state.own) &&
        validMember(state.enemy) &&
        object(state.field);
}

function held(reason) {
    return {
        status: "held",
        reason,
        outcomes: [],
        diagnosticOnly: true,
        executionAuthorized: false,
        formalEvidenceAuthorized: false,
        productionSelectionAuthorized: false
    };
}

function readBinding(member, side) {
    if (
        member.bindingKnown === false ||
        member.binding !== undefined ||
        member.partiallytrapped !== undefined ||
        member.partiallyTrapped !== undefined
    ) {
        return { known: false };
    }

    if (
        member.volatiles !== undefined &&
        !object(member.volatiles)
    ) {
        return { known: false };
    }

    const effect = member.volatiles?.partiallytrapped;

    if (
        effect === undefined ||
        effect === null ||
        effect === false
    ) {
        return {
            known: true,
            active: false
        };
    }

    if (!object(effect) || effect.known === false) {
        return { known: false };
    }

    if (effect.active === false) {
        return {
            known: true,
            active: false
        };
    }

    if (
        effect.active !== true ||
        effect.sourceSide !== opposite(side) ||
        !identity(effect.sourceMemberId) ||
        !BINDING_MOVES.includes(effect.move) ||
        !Number.isInteger(effect.duration) ||
        effect.duration < 1 ||
        effect.duration > 6 ||
        effect.boundDivisor !== 16
    ) {
        return { known: false };
    }

    return {
        known: true,
        active: true,
        effect
    };
}

function clearBinding(member) {
    if (object(member.volatiles)) {
        delete member.volatiles.partiallytrapped;
    }

    if (object(member.config?.volatiles)) {
        delete member.config.volatiles.partiallytrapped;
    }
}

/*
 * Diagnostic boundary adapter.
 *
 * The caller must supply a confirmed completed switch
 * and its before/after active-member snapshots.
 *
 * This module does not calculate switch legality,
 * entry hazards, abilities or residual damage.
 *
 * Opposing binding cleanup is represented at the
 * completed switch lifecycle boundary, not as an
 * exact simulator event timestamp.
 *
 * Baton Pass and other volatile-copy transitions
 * are intentionally unsupported.
 */

function reconcileBindingAfterSwitch(input) {
    if (
        !object(input) ||
        !validState(input.before) ||
        !validState(input.after) ||
        !SIDES.includes(input.side)
    ) {
        return held("binding_lifecycle_invalid_input");
    }

    if (input.switchConfirmed !== true) {
        return held("binding_lifecycle_switch_unconfirmed");
    }

    if (
        !["voluntary", "forced", "replacement"]
            .includes(input.switchKind)
    ) {
        return held("binding_lifecycle_switch_kind_unsupported");
    }

    if (input.volatileTransfer !== false) {
        return held("binding_lifecycle_transfer_unknown");
    }

    const side = input.side;
    const other = opposite(side);

    const before = input.before;
    const after = input.after;

    const outgoing = before[side];
    const incoming = after[side];

    if (
        outgoing.memberId === incoming.memberId ||
        before[other].memberId !== after[other].memberId
    ) {
        return held("binding_lifecycle_identity_mismatch");
    }

    if (
        incoming.active !== true ||
        incoming.currentHP === 0 ||
        incoming.fainted === true
    ) {
        return held("binding_lifecycle_entry_unresolved");
    }

    if (
        input.switchKind === "replacement" &&
        outgoing.currentHP !== 0
    ) {
        return held("binding_lifecycle_replacement_unconfirmed");
    }

    if (
        input.switchKind !== "replacement" &&
        (
            outgoing.currentHP === 0 ||
            outgoing.active !== true
        )
    ) {
        return held("binding_lifecycle_outgoing_invalid");
    }

    const oldBinding = readBinding(outgoing, side);
    const previousOther = readBinding(before[other], other);
    const incomingBinding = readBinding(incoming, side);
    const currentOther = readBinding(after[other], other);

    if (
        !oldBinding.known ||
        !previousOther.known ||
        !incomingBinding.known ||
        !currentOther.known
    ) {
        return held("binding_lifecycle_state_unknown");
    }

    // A newly applied binding on the incoming Pokemon
    // must not be mistaken for a stale transferred effect.
    if (incomingBinding.active) {
        return held("binding_lifecycle_incoming_binding_unresolved");
    }

    const next = structuredClone(after);
    const events = [];

    if (oldBinding.active) {
        events.push({
            side,
            memberId: outgoing.memberId,
            reason: "binding_target_departed"
        });
    }

    clearBinding(next[side]);

    if (currentOther.active) {
        if (
            currentOther.effect.sourceMemberId !==
            outgoing.memberId
        ) {
            return held("binding_lifecycle_source_unresolved");
        }

        if (
            !previousOther.active ||
            previousOther.effect.sourceMemberId !==
                outgoing.memberId ||
            previousOther.effect.move !==
                currentOther.effect.move ||
            previousOther.effect.duration !==
                currentOther.effect.duration
        ) {
            return held("binding_lifecycle_transition_unresolved");
        }

        clearBinding(next[other]);

        events.push({
            side: other,
            memberId: next[other].memberId,
            reason: "binding_source_departed"
        });
    } else if (
        previousOther.active &&
        previousOther.effect.sourceMemberId === outgoing.memberId
    ) {
        events.push({
            side: other,
            memberId: next[other].memberId,
            reason: "binding_already_cleared"
        });
    }

    return {
        status: "evaluated",
        reason: "binding_lifecycle_reconciled",
        outcomes: [{
            state: next,
            events,
            probability: 1
        }],
        probabilitySum: 1,
        lifecycleBoundary: "confirmed_switch_completion",
        exactEventTimingCalculated: false,
        switchLegalityCalculated: false,
        residualCalculated: false,
        diagnosticOnly: true,
        executionAuthorized: false,
        formalEvidenceAuthorized: false,
        productionSelectionAuthorized: false
    };
}

module.exports = {
    reconcileBindingAfterSwitch
};
