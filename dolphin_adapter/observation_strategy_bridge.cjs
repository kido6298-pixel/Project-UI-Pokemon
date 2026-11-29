"use strict";

const assert = require("node:assert/strict");

const {
    validateSession,
    buildRequest,
    evaluate
} = require("./next_turn_decision.js");

const {
    evaluateObservationHP
} = require("./observation_hp_strategy.cjs");

function createOfflineEvaluator(context) {
    assert.equal(context.mode, "offline_diagnostic_fixture");

    const session = structuredClone(context.session);
    const team = structuredClone(context.team);
    const capture = structuredClone(context.capture);

    validateSession(session);
    buildRequest(session, team);

    return async function evaluateScenario(input) {
        assert.equal(input.diagnostic_only, true);
        assert.equal(input.execution_authorized, false);
        assert.equal(input.ready_for_execution, false);

        assert.deepEqual(input.capture, capture);

        const own = session.party[session.active];

        assert.equal(input.own.species, session.active);
        assert.equal(input.own.current_hp, own.current_hp);
        assert.equal(input.own.max_hp, own.max_hp);

        assert.equal(
            input.enemy.species,
            session.enemy.species
        );

        const range = input.enemy.hp_percent_range;

        assert(
            session.enemy.hp_percent >= range[0] &&
            session.enemy.hp_percent <= range[1],
            "Fixture HP does not match observation range"
        );

        const hp = input.assumed_enemy_hp_percent;

        assert(Number.isInteger(hp));
        assert(hp >= 1 && hp <= 100);

        const allowed = [
            range[0],
            range[0] + (range[1] - range[0]) / 2,
            range[1]
        ].map(value => Math.max(1, Math.round(value)));

        assert(allowed.includes(hp));

        const scenario = structuredClone(session);
        const scenarioTeam = structuredClone(team);

        scenario.enemy.hp_percent = hp;

        // Synchronize only the hypothetical HP field.
        // This is not a new observation or historical event.
        const last = scenario.history.at(-1);

        assert.equal(last.type, "observation");
        assert(last.enemy);

        last.enemy.hp_percent = hp;

        validateSession(scenario);

        const evaluated = await evaluate(
            scenario,
            scenarioTeam
        );

        assert.equal(
            evaluated.execution_authorized,
            false
        );

        const decision = evaluated.decision;

        assert.equal(decision.approved, true);
        assert.equal(decision.executionAuthorized, false);

        assert(Number.isFinite(decision.chosen.score));

        return {
            action: decision.action,
            name: decision.chosen.name,
            score: decision.chosen.score,

            // Existing evaluate() asserts posteriorUses === 0.
            posterior_used: false,
            execution_authorized: false
        };
    };
}

async function evaluateOfflineObservation(input, context) {
    const result = await evaluateObservationHP(
        input,
        async scenario => {
            const evaluator = createOfflineEvaluator(context);
            return evaluator(scenario);
        }
    );

    return {
        ...result,
        evaluation_context: "offline_diagnostic_fixture",
        live_context_verified: false,
        context_binding_verified: false,
        formal_evidence: null,
        probability_update_authorized: false,
        execution_authorized: false,
        ready_for_execution: false
    };
}

module.exports = Object.freeze({
    createOfflineEvaluator,
    evaluateOfflineObservation
});
