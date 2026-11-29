"use strict";

const assert = require("node:assert/strict");
const { performance } = require("node:perf_hooks");

const {
    buildActionInventory
} = require("../src/strategic_action_inventory");

const {
    StrategicAgentInventory,
    reconcileInventory
} = require("../src/agents/strategic_agent_inventory");

const {
    StrategicAgentDolphin
} = require("../src/agents/strategic_agent_dolphin");

const { simulate } = require("../src/simulator");
const { createRandom } = require("../src/random");
const { createAgent } = require("../src/agent_factory");
const { team1, team2 } = require("../src/realistic_test_teams");

let assertions = 0;

function equal(actual, expected) {
    assert.deepEqual(actual, expected);
    assertions++;
}

function rejects(callback) {
    assert.throws(callback);
    assertions++;
}

function fixture() {
    return {
        side: {
            pokemon: [
                {
                    details: "Bronzong, L50",
                    condition: "100/150",
                    active: true
                },
                {
                    details: "Garchomp, L50",
                    condition: "180/180",
                    active: false
                },
                {
                    details: "Tyranitar, L50",
                    condition: "207/207",
                    active: false
                }
            ]
        },
        active: [{
            moves: [
                {move: "Gyro Ball", pp: 8, maxpp: 8},
                {move: "Earthquake", pp: 16, maxpp: 16},
                {move: "Hypnosis", pp: 32, maxpp: 32},
                {move: "Explosion", pp: 5, maxpp: 5}
            ]
        }]
    };
}

function testReconciliation() {
    console.log("=== RECONCILIATION UNIT TESTS ===");

    const inventory = buildActionInventory(fixture());
    const original = structuredClone(inventory);

    const candidates = [
        {action: "move 2", score: 0.25},
        {action: "switch 3", score: -0.4}
    ];

    const result = reconcileInventory(
        inventory,
        candidates,
        "move 2",
        "search"
    );

    equal(inventory, original);
    equal(result.summary.managementCoverage, 1);
    equal(result.summary.evaluationCoverage, 2/6);
    equal(result.summary.allActionsAccountedFor, true);
    equal(result.summary.allActionsEvaluated, false);
    equal(result.selectedActionEvaluated, true);

    equal(result.summary.counts, {
        pending: 0,
        evaluated: 2,
        unsupported: 4,
        failed: 0
    });

    equal(
        result.inventory.entries[1].score,
        0.25
    );

    equal(
        result.inventory.entries[2].evaluationReason,
        "status_move_not_in_attack_search"
    );

    equal(
        result.inventory.entries[0].evaluationReason,
        "complex_attack_not_in_recorded_search"
    );

    for (const entry of result.inventory.entries) {
        if (entry.evaluationStatus !== "evaluated") {
            equal(entry.score, null);
        }
    }

    for (const mode of ["fallback", "delegated"]) {
        const delegated = reconcileInventory(
            inventory,
            [],
            "move 3",
            mode
        );

        equal(delegated.selectedActionEvaluated, false);
        equal(delegated.summary.evaluationCoverage, 0);
        equal(delegated.summary.counts.unsupported, 6);
        equal(delegated.summary.allActionsAccountedFor, true);
    }

    rejects(() => reconcileInventory(
        inventory, candidates, "move 99", "search"
    ));

    rejects(() => reconcileInventory(
        inventory, candidates, "move 3", "search"
    ));

    rejects(() => reconcileInventory(
        inventory, [...candidates, candidates[0]],
        "move 2", "search"
    ));

    rejects(() => reconcileInventory(
        inventory,
        [{action: "move 99", score: 0}],
        "move 2", "search"
    ));

    for (const score of [NaN, Infinity, -Infinity, null]) {
        rejects(() => reconcileInventory(
            inventory,
            [{action: "move 2", score}],
            "move 2", "search"
        ));
    }

    rejects(() => reconcileInventory(
        inventory, candidates, "move 2", "fallback"
    ));

    rejects(() => reconcileInventory(
        inventory, [], "move 2", "invalid"
    ));

    console.log("Reconciliation unit tests: PASS");

    const started = performance.now();

    for (let i = 0; i < 10000; i++) {
        const a = reconcileInventory(
            inventory, candidates, "move 2", "search"
        );

        equal(a, result);
        equal(inventory, original);
    }

    console.log("Stress cases: 10000/10000");
    console.log(
        "Stress elapsed ms: " +
        (performance.now()-started).toFixed(3)
    );
}

function instrument(agent) {
    const original = agent.choose;
    const actions = [];

    agent.choose = async function (request) {
        const action = await original.call(this, request);
        actions.push(action);
        return action;
    };

    return actions;
}

async function battle(id, side, opponentType, extended) {
    const Agent = extended
        ? StrategicAgentInventory
        : StrategicAgentDolphin;

    const agent = new Agent(
        side,
        createRandom(3000 + id)
    );

    const opponent = createAgent({
        type: opponentType,
        side: side === "p1" ? "p2" : "p1",
        seed: 4000 + id
    });

    const actions = instrument(agent);
    const opponentActions = instrument(opponent);

    const result = await simulate({
        team1: structuredClone(team1),
        team2: structuredClone(team2),
        agent1: side === "p1" ? agent : opponent,
        agent2: side === "p2" ? agent : opponent,
        seed: [id, 23456, 34567, 45678],
        timeoutMs: 120000
    });

    equal(
        ["AI-1", "AI-2", "DRAW"].includes(result.winner),
        true
    );

    equal(Boolean(result.limited), false);
    equal(agent.searchErrors, 0);
    equal(agent.inferenceErrors, 0);
    equal(agent.inference?.stats?.errors ?? 0, 0);

    if (extended) {
        equal(agent.inventoryErrors, 0);

        equal(
            agent.inventoryHistory.length,
            actions.length
        );
    }

    return {
        signature: {
            winner: result.winner,
            turns: result.turns,
            actions,
            opponentActions,
            history: agent.searchHistory,
            evaluations: agent.searchEvaluations,
            switches: agent.searchSwitches,
            fallbacks: agent.searchFallbacks,
            posteriorUses: agent.posteriorUses,
            priorUses: agent.priorUses
        },
        inventories: agent.inventoryHistory ?? []
    };
}

async function main() {
    testReconciliation();

    console.log("=== REAL BATTLE COMPATIBILITY ===");

    const started = performance.now();

    const teamSignature = JSON.stringify([team1, team2]);

    let pairs = 0;
    let decisions = 0;
    let normalDecisions = 0;
    let legalActions = 0;
    let evaluatedActions = 0;
    let unresolvedActions = 0;

    const categories = {};

    for (const opponent of ["random", "v05"]) {
        for (const side of ["p1", "p2"]) {
            for (let repetition = 0; repetition < 2; repetition++) {
                const id = pairs + 1;

                const baseline = await battle(
                    id, side, opponent, false
                );

                const extended = await battle(
                    id, side, opponent, true
                );

                equal(
                    extended.signature,
                    baseline.signature
                );

                for (const record of extended.inventories) {
                    equal(
                        record.summary.managementCoverage,
                        1
                    );

                    equal(
                        record.summary.allActionsAccountedFor,
                        true
                    );

                    decisions++;

                    if (record.mode !== "search") {
                        continue;
                    }

                    normalDecisions++;

                    equal(
                        record.selectedActionEvaluated,
                        true
                    );

                    legalActions +=
                        record.summary.legalActionCount;

                    evaluatedActions +=
                        record.summary.counts.evaluated;

                    unresolvedActions +=
                        record.summary.counts.unsupported;

                    for (const entry of record.inventory.entries) {
                        const category = categories[entry.category] ??= {
                            legal: 0,
                            evaluated: 0,
                            unresolved: 0
                        };

                        category.legal++;

                        if (entry.evaluationStatus === "evaluated") {
                            category.evaluated++;
                        } else {
                            category.unresolved++;
                            equal(entry.score, null);
                        }
                    }
                }

                pairs++;

                console.log(
                    "Pair " + pairs + "/8" +
                    " | " + opponent +
                    " | " + side +
                    " | " + extended.signature.winner +
                    " | behavior identical"
                );
            }
        }
    }

    equal(pairs, 8);
    equal(legalActions > 0, true);
    equal(
        evaluatedActions + unresolvedActions,
        legalActions
    );

    equal(
        JSON.stringify([team1, team2]),
        teamSignature
    );

    console.log("\n=== INVENTORY COVERAGE ===");

    console.table(categories);

    console.log("Battle pairs: " + pairs + "/8");
    console.log("Total battles: " + pairs*2);
    console.log("Identical behavior pairs: " + pairs + "/8");
    console.log("Recorded decisions: " + decisions);
    console.log("Search decisions: " + normalDecisions);
    console.log("Legal search actions: " + legalActions);
    console.log("Evaluated search actions: " + evaluatedActions);
    console.log("Unresolved search actions: " + unresolvedActions);
    console.log("Management coverage: 100%");

    console.log(
        "Evaluation coverage: " +
        (evaluatedActions/legalActions*100).toFixed(3) +
        "%"
    );

    console.log("Inventory errors: 0");
    console.log("Team integrity: PASS");
    console.log("Assertions: " + assertions);

    console.log(
        "Battle test elapsed seconds: " +
        ((performance.now()-started)/1000).toFixed(3)
    );

    console.log("STRATEGIC AGENT INVENTORY: PASS");
}

main().catch(error => {
    console.error(error.stack || error);
    process.exitCode = 1;
});
