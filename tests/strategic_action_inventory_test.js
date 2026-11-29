"use strict";

const assert = require("node:assert/strict");
const { performance } = require("node:perf_hooks");
const { getActions } = require("../src/actions");

const {
    buildActionInventory,
    validateInventory,
    applyEvaluation,
    summarizeInventory
} = require("../src/strategic_action_inventory");

let assertions = 0;

function equal(actual, expected) {
    assert.deepEqual(actual, expected);
    assertions++;
}

function rejects(callback) {
    assert.throws(callback);
    assertions++;
}

function move(name, pp = 10, disabled = false) {
    return {
        move: name,
        pp,
        maxpp: 10,
        disabled
    };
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
                move("Gyro Ball"),
                move("Earthquake"),
                move("Hypnosis"),
                move("Explosion")
            ]
        }]
    };
}

function checkCoverage(request) {
    const before = JSON.stringify(request);
    const inventory = buildActionInventory(request);

    equal(inventory.legalActions, getActions(request));

    equal(
        inventory.entries.map(entry => entry.action),
        getActions(request)
    );

    equal(validateInventory(inventory), true);
    equal(JSON.stringify(request), before);

    equal(
        buildActionInventory(request),
        inventory
    );

    return inventory;
}

console.log("=== BASELINE CLASSIFICATION ===");

const request = fixture();
const inventory = checkCoverage(request);

equal(inventory.entries.map(e => e.category), [
    "complex_attack",
    "simple_attack",
    "status_move",
    "complex_attack",
    "switch",
    "switch"
]);

equal(
    summarizeInventory(inventory).legalActionCount,
    6
);

equal(
    summarizeInventory(inventory).managementCoverage,
    1
);

equal(
    summarizeInventory(inventory).evaluationCoverage,
    0
);

equal(
    summarizeInventory(inventory).allActionsEvaluated,
    false
);

console.table(inventory.entries.map(e => ({
    action: e.action,
    name: e.name,
    category: e.category,
    evaluationStatus: e.evaluationStatus
})));

console.log("=== MOVE CLASSIFICATION ===");

const cases = [
    ["Earthquake", "simple_attack"],
    ["Ice Beam", "simple_attack"],
    ["Thunderbolt", "simple_attack"],
    ["Flamethrower", "simple_attack"],
    ["Bullet Punch", "simple_attack"],
    ["Crunch", "simple_attack"],
    ["Gyro Ball", "complex_attack"],
    ["Explosion", "complex_attack"],
    ["Self-Destruct", "complex_attack"],
    ["Rock Blast", "complex_attack"],
    ["Counter", "complex_attack"],
    ["Mirror Coat", "complex_attack"],
    ["Focus Punch", "complex_attack"],
    ["Sucker Punch", "complex_attack"],
    ["Solar Beam", "complex_attack"],
    ["Hyper Beam", "complex_attack"],
    ["Hidden Power Ice", "complex_attack"],
    ["Hypnosis", "status_move"],
    ["Thunder Wave", "status_move"],
    ["Will-O-Wisp", "status_move"],
    ["Swords Dance", "status_move"],
    ["Calm Mind", "status_move"],
    ["Dragon Dance", "status_move"],
    ["Recover", "status_move"],
    ["Rest", "status_move"],
    ["Roost", "status_move"],
    ["Stealth Rock", "status_move"],
    ["Substitute", "status_move"],
    ["Taunt", "status_move"],
    ["Encore", "status_move"],
    ["Reflect", "status_move"],
    ["Light Screen", "status_move"],
    ["Protect", "status_move"],
    ["Trick Room", "status_move"],
    ["Moonblast", "unknown_move"],
    ["Not A Real Move", "unknown_move"]
];

for (const [name, category] of cases) {
    const req = fixture();
    req.active[0].moves[0] = move(name);

    const result = checkCoverage(req);

    equal(result.entries[0].category, category);
}

console.log("Move classification: " + cases.length + " PASS");

console.log("=== LEGAL ACTION FILTERING ===");

{
    const req = fixture();
    req.active[0].moves[0].pp = 0;
    req.active[0].moves[2].disabled = true;
    req.side.pokemon[1].condition = "0 fnt";

    equal(checkCoverage(req).legalActions, [
        "move 2",
        "move 4",
        "switch 3"
    ]);
}

for (const field of ["trapped", "maybeTrapped"]) {
    const req = fixture();
    req.active[0][field] = true;

    equal(checkCoverage(req).legalActions, [
        "move 1", "move 2", "move 3", "move 4"
    ]);
}

{
    const req = fixture();
    req.forceSwitch = [true];

    const result = checkCoverage(req);

    equal(result.phase, "forced_switch");
    equal(result.legalActions, ["switch 2", "switch 3"]);

    equal(
        result.entries.map(e => e.category),
        ["forced_switch", "forced_switch"]
    );
}

{
    const req = fixture();
    req.teamPreview = true;

    req.side.pokemon.push(
        {details: "Suicune, L50", condition: "100/100"},
        {details: "Zapdos, L50", condition: "100/100"},
        {details: "Heatran, L50", condition: "100/100"}
    );

    const result = checkCoverage(req);

    equal(result.phase, "team_preview");
    equal(result.legalActions.length, 120);

    equal(
        result.entries.every(
            e => e.category === "team_preview"
        ),
        true
    );
}

for (const req of [null, undefined, {wait: true}]) {
    const result = checkCoverage(req);

    equal(result.phase, "wait");
    equal(result.entries.length, 0);
    equal(summarizeInventory(result).evaluationCoverage, null);
    equal(summarizeInventory(result).allActionsEvaluated, false);
}

console.log("Legal action filtering: PASS");

console.log("=== EVALUATION STATE MANAGEMENT ===");

const original = structuredClone(inventory);

let evaluated = applyEvaluation(
    inventory,
    "move 2",
    {
        status: "evaluated",
        score: 0.25,
        evaluator: "test_fixture"
    }
);

equal(inventory, original);
equal(evaluated.entries[1].score, 0.25);

evaluated = applyEvaluation(
    evaluated,
    "move 3",
    {
        status: "unsupported",
        reason: "status_evaluator_not_connected"
    }
);

evaluated = applyEvaluation(
    evaluated,
    "move 4",
    {
        status: "failed",
        reason: "synthetic_failure"
    }
);

equal(evaluated.entries[2].score, null);
equal(evaluated.entries[3].score, null);

equal(summarizeInventory(evaluated).counts, {
    pending: 3,
    evaluated: 1,
    unsupported: 1,
    failed: 1
});

equal(
    summarizeInventory(evaluated).allActionsAccountedFor,
    false
);

for (const action of ["move 1", "switch 2", "switch 3"]) {
    evaluated = applyEvaluation(
        evaluated,
        action,
        {
            status: "evaluated",
            score: -0.5,
            evaluator: "test_fixture"
        }
    );
}

equal(
    summarizeInventory(evaluated).allActionsAccountedFor,
    true
);

equal(
    summarizeInventory(evaluated).allActionsEvaluated,
    false
);

equal(
    summarizeInventory(evaluated).evaluationCoverage,
    4 / 6
);

let complete = inventory;

for (const action of inventory.legalActions) {
    complete = applyEvaluation(
        complete,
        action,
        {
            status: "evaluated",
            score: 0,
            evaluator: "test_fixture"
        }
    );
}

equal(
    summarizeInventory(complete).allActionsEvaluated,
    true
);

equal(
    summarizeInventory(complete).evaluationCoverage,
    1
);

console.log("Evaluation state management: PASS");

console.log("=== INVALID RESULT REJECTION ===");

for (const score of [
    NaN, Infinity, -Infinity, null, undefined, "0.5"
]) {
    rejects(() => applyEvaluation(
        inventory,
        "move 2",
        {
            status: "evaluated",
            score,
            evaluator: "test_fixture"
        }
    ));
}

for (const result of [
    null,
    {},
    {status: "evaluated", score: 0},
    {status: "evaluated", score: 0, evaluator: ""},
    {status: "unsupported", reason: ""},
    {status: "failed", reason: "test", score: 1},
    {status: "pending"},
    {status: "unknown"}
]) {
    rejects(() => applyEvaluation(
        inventory,
        "move 2",
        result
    ));
}

rejects(() => applyEvaluation(
    inventory,
    "move 99",
    {
        status: "evaluated",
        score: 1,
        evaluator: "test_fixture"
    }
));

rejects(() => applyEvaluation(
    complete,
    "move 2",
    {
        status: "evaluated",
        score: 1,
        evaluator: "test_fixture"
    }
));

for (const mutate of [
    i => i.entries.pop(),
    i => i.legalActions.push("move 99"),
    i => i.entries[0].action = "move 99",
    i => i.entries[0].category = "invalid",
    i => i.entries[0].score = 0,
    i => i.entries[0].evaluationStatus = "invalid",
    i => i.schemaVersion = 999
]) {
    const broken = structuredClone(inventory);
    mutate(broken);

    rejects(() => validateInventory(broken));
}

equal(inventory, original);

console.log("Invalid result rejection: PASS");

console.log("=== DETERMINISTIC STRESS TEST ===");

const started = performance.now();
let totalLegal = 0;
let totalManaged = 0;

for (let i = 0; i < 10000; i++) {
    const req = fixture();

    req.active[0].moves[0].pp = i % 3 ? 10 : 0;
    req.active[0].moves[2].disabled = i % 5 === 0;
    req.active[0].trapped = i % 7 === 0;

    if (i % 11 === 0) {
        req.side.pokemon[1].condition = "0 fnt";
    }

    if (i % 13 === 0) {
        req.forceSwitch = [true];
    }

    const result = checkCoverage(req);
    const summary = summarizeInventory(result);

    totalLegal += summary.legalActionCount;
    totalManaged += summary.managedActionCount;

    equal(
        summary.counts.pending,
        summary.legalActionCount
    );
}

equal(totalManaged, totalLegal);

const elapsed = performance.now() - started;

console.log("Stress cases: 10000/10000");
console.log("Legal actions: " + totalLegal);
console.log("Managed actions: " + totalManaged);
console.log("Management coverage: 100%");
console.log("Stress elapsed ms: " + elapsed.toFixed(3));
console.log("Mean case ms: " + (elapsed/10000).toFixed(6));
console.log("Assertions: " + assertions);
console.log("STRATEGIC ACTION INVENTORY: PASS");
