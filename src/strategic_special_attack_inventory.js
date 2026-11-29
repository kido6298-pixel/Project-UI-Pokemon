"use strict";

const { Dex } = require("pokemon-showdown");

const {
    Pokemon,
    Generations
} = require("@smogon/calc");

const {
    buildActionInventory
} = require("./strategic_action_inventory");

const {
    DEFAULT_WEIGHTS,
    validateWeights,
    evaluateActionInventory
} = require("./strategic_action_score");

const {
    SUPPORTED
} = require("./gen4_special_move_damage");

const {
    evaluateSpecialAttackScenarios
} = require("./gen4_special_attack_score");

const dex = Dex.mod("gen4");
const gen = Generations.get(4);

const FLAGS = Object.freeze({
    diagnosticOnly: true,
    executionAuthorized: false,
    formalEvidenceAuthorized: false,
    productionSelectionAuthorized: false
});

const SCENARIO_FIELDS = Object.freeze([
    "probability",
    "enemy",
    "enemyMove",
    "attackField",
    "defenseField",
    "ownSpeedContext",
    "enemySpeedContext",
    "ownActivation",
    "enemyActivation",
    "trickRoom",
    "residualContext"
]);

const METRIC_FIELDS = Object.freeze([
    "expectedOwnHP",
    "expectedEnemyHP",
    "expectedOwnHPLoss",
    "expectedEnemyHPLoss",
    "ownKOChance",
    "enemyKOChance",
    "firstChance"
]);

function isObject(value) {
    return value !== null &&
        typeof value === "object" &&
        !Array.isArray(value);
}

function assertAllowedKeys(value, allowed, label) {
    if (!isObject(value)) {
        throw new TypeError(`Invalid ${label}`);
    }

    for (const key of Object.keys(value)) {
        if (!allowed.includes(key)) {
            throw new Error(
                `Unsupported ${label} field: ${key}`
            );
        }
    }
}

function toID(value) {
    return value.toLowerCase()
        .replace(/[^a-z0-9]/g, "");
}

function canonicalMove(name) {
    if (
        typeof name !== "string" ||
        !name.trim()
    ) {
        throw new TypeError("Invalid move name");
    }

    const move = dex.moves.get(name);

    if (
        !move.exists ||
        move.gen < 1 ||
        move.gen > 4
    ) {
        throw new Error(
            `Invalid Gen 4 move: ${name}`
        );
    }

    // Preserve typed Hidden Power names.
    // Dex may use the same ID for every type.
    return toID(move.name);
}

function sameMoveMetadata(left, right, ivs) {
    const a = canonicalMove(left);
    const b = canonicalMove(right);

    if (a === b) {
        return true;
    }

    const genericTypedPair =
        (
            a === "hiddenpower" &&
            b.startsWith("hiddenpower")
        ) ||
        (
            b === "hiddenpower" &&
            a.startsWith("hiddenpower")
        );

    if (!genericTypedPair) {
        return false;
    }

    const {
        hiddenPower
    } = require("./gen4_special_move_power");

    const resolved =
        "hiddenpower" +
        hiddenPower(ivs).type.toLowerCase();

    const typed =
        a === "hiddenpower" ? b : a;

    return typed === resolved;
}

function validateStatusBinding(
    requestStatus,
    ownStatus
) {
    const allowed = [
        "",
        "brn",
        "par",
        "slp",
        "frz",
        "psn",
        "tox"
    ];

    const actual =
        ownStatus === undefined
            ? ""
            : ownStatus;

    if (
        !allowed.includes(requestStatus) ||
        !allowed.includes(actual)
    ) {
        throw new Error(
            "Invalid Pokemon status"
        );
    }

    if (requestStatus !== actual) {
        throw new Error(
            "Request and own status mismatch"
        );
    }
}

function supportedSpecial(entry) {
    return (
        entry.category === "complex_attack" &&
        typeof entry.moveId === "string" &&
        (
            SUPPORTED.includes(entry.moveId) ||
            entry.moveId.startsWith("hiddenpower")
        )
    );
}

function supportedAttack(entry) {
    return entry.category === "simple_attack" ||
        supportedSpecial(entry);
}

function validatePokemonShape(value, label) {
    assertAllowedKeys(
        value,
        ["species", "config"],
        label
    );

    if (
        typeof value.species !== "string" ||
        !value.species.trim() ||
        !isObject(value.config)
    ) {
        throw new TypeError(
            `Invalid ${label} Pokemon`
        );
    }

    if (Object.hasOwn(value.config, "species")) {
        throw new Error(
            `Conflicting ${label} species`
        );
    }
}

function validateOwnRequest(
    request,
    own,
    ownMoves,
    inventory
) {
    validatePokemonShape(own, "own");

    if (
        !Array.isArray(request.active) ||
        request.active.length !== 1 ||
        !Array.isArray(request.side?.pokemon)
    ) {
        throw new Error(
            "Invalid singles request"
        );
    }

    const activePokemon =
        request.side.pokemon.filter(
            pokemon => pokemon.active === true
        );

    if (activePokemon.length !== 1) {
        throw new Error(
            "Expected exactly one active Pokemon"
        );
    }

    const active = activePokemon[0];

    if (typeof active.details !== "string") {
        throw new Error(
            "Missing active Pokemon details"
        );
    }

    const details = active.details
        .split(",")
        .map(value => value.trim());

    const expectedSpecies =
        dex.species.get(details[0]);

    const actualSpecies =
        dex.species.get(own.species);

    if (
        !expectedSpecies.exists ||
        !actualSpecies.exists ||
        actualSpecies.gen < 1 ||
        actualSpecies.gen > 4 ||
        actualSpecies.isNonstandard ||
        expectedSpecies.id !== actualSpecies.id
    ) {
        throw new Error(
            "Request and own species mismatch"
        );
    }

    const levelFields = details.slice(1)
        .filter(value => /^L\d+$/.test(value));

    if (levelFields.length > 1) {
        throw new Error(
            "Ambiguous request level"
        );
    }

    const expectedLevel = levelFields.length
        ? Number(levelFields[0].slice(1))
        : 100;

    const level = own.config.level;

    if (
        !Number.isSafeInteger(level) ||
        level < 1 ||
        level > 100 ||
        level !== expectedLevel
    ) {
        throw new Error(
            "Request and own level mismatch"
        );
    }

    if (typeof active.condition !== "string") {
        throw new Error(
            "Invalid active Pokemon condition"
        );
    }

    const hp = /^(\d+)\/(\d+)(?: ([a-z]+))?$/
        .exec(active.condition);

    if (!hp) {
        throw new Error(
            "Exact own HP is required"
        );
    }

    validateStatusBinding(
        hp[3] ?? "",
        own.config.status
    );

    const currentHP = Number(hp[1]);
    const maximumHP = Number(hp[2]);

    const calculated = new Pokemon(
        gen,
        own.species,
        own.config
    );

    if (
        !Number.isSafeInteger(currentHP) ||
        !Number.isSafeInteger(maximumHP) ||
        currentHP < 1 ||
        currentHP > maximumHP ||
        maximumHP > 714 ||
        currentHP !== own.config.curHP ||
        maximumHP !== calculated.maxHP()
    ) {
        throw new Error(
            "Request and own HP mismatch"
        );
    }

    const requestMoves =
        request.active[0]?.moves;

    if (
        !Array.isArray(requestMoves) ||
        !Array.isArray(ownMoves) ||
        requestMoves.length < 1 ||
        requestMoves.length > 4 ||
        requestMoves.length !== ownMoves.length
    ) {
        throw new Error(
            "Request and own move count mismatch"
        );
    }

    // The side move list is optional in diagnostic
    // fixtures. If supplied, it must agree with the
    // caller-supplied move slots.
    if (Object.hasOwn(active, "moves")) {
        if (
            !Array.isArray(active.moves) ||
            active.moves.length !== ownMoves.length
        ) {
            throw new Error(
                "Request side move count mismatch"
            );
        }

        for (let i = 0; i < active.moves.length; i++) {
            if (
                !sameMoveMetadata(
                    active.moves[i],
                    ownMoves[i],
                    own.config.ivs
                )
            ) {
                throw new Error(
                    `Request side move mismatch: slot ${i + 1}`
                );
            }
        }
    }

    for (let i = 0; i < requestMoves.length; i++) {
        const move = requestMoves[i];

        if (
            !isObject(move) ||
            canonicalMove(move.move || move.id) !==
                canonicalMove(ownMoves[i])
        ) {
            throw new Error(
                `Request and own move mismatch: slot ${i + 1}`
            );
        }

        if (
            Object.hasOwn(move, "move") &&
            Object.hasOwn(move, "id") &&
            !sameMoveMetadata(
                move.move,
                move.id,
                own.config.ivs
            )
        ) {
            throw new Error(
                `Request move name and ID mismatch: slot ${i + 1}`
            );
        }

        if (
            move.pp !== undefined &&
            (
                !Number.isSafeInteger(move.pp) ||
                move.pp < 0
            )
        ) {
            throw new Error("Invalid move PP");
        }

        if (
            move.maxpp !== undefined &&
            (
                !Number.isSafeInteger(move.maxpp) ||
                move.maxpp < 1 ||
                (
                    move.pp !== undefined &&
                    move.pp > move.maxpp
                )
            )
        ) {
            throw new Error("Invalid maximum PP");
        }

        if (
            move.disabled !== undefined &&
            typeof move.disabled !== "boolean"
        ) {
            throw new Error(
                "Invalid disabled flag"
            );
        }
    }

    for (const entry of inventory.entries) {
        if (!/^move \d+$/.test(entry.action)) {
            continue;
        }

        const slot = entry.slot;
        const move = requestMoves[slot - 1];

        if (
            !move ||
            move.disabled === true ||
            move.pp === 0 ||
            entry.action !== `move ${slot}` ||
            canonicalMove(entry.name) !==
                canonicalMove(ownMoves[slot - 1])
        ) {
            throw new Error(
                "Invalid legal move slot"
            );
        }
    }
}

function validateScenarios(scenarios) {
    if (
        !Array.isArray(scenarios) ||
        scenarios.length < 1 ||
        scenarios.length > 64
    ) {
        throw new Error(
            "Invalid scenario count"
        );
    }

    let sum = 0;

    for (const scenario of scenarios) {
        assertAllowedKeys(
            scenario,
            SCENARIO_FIELDS,
            "scenario"
        );

        const probability =
            scenario.probability;

        if (
            !Number.isFinite(probability) ||
            probability < 0 ||
            probability > 1
        ) {
            throw new Error(
                "Invalid scenario probability"
            );
        }

        validatePokemonShape(
            scenario.enemy,
            "enemy"
        );

        if (
            typeof scenario.enemyMove !== "string" ||
            !scenario.enemyMove.trim()
        ) {
            throw new Error(
                "Invalid enemy move"
            );
        }

        sum += probability;
    }

    if (Math.abs(sum - 1) > 1e-9) {
        throw new Error(
            "Invalid scenario probability sum"
        );
    }
}

function unsupported(reason) {
    return {
        status: "unsupported",
        reason
    };
}

async function evaluateSpecialAttackInventory(input) {
    assertAllowedKeys(
        input,
        [
            "request",
            "own",
            "ownMoves",
            "scenarios",
            "weights"
        ],
        "inventory input"
    );

    const {
        request,
        own,
        ownMoves,
        scenarios,
        weights = DEFAULT_WEIGHTS
    } = structuredClone(input);

    if (!isObject(request)) {
        throw new TypeError("Invalid request");
    }

    validateWeights(weights);

    const inventory =
        buildActionInventory(request);

    const hasAttack =
        inventory.entries.some(supportedAttack);

    if (hasAttack) {
        validateOwnRequest(
            request,
            own,
            ownMoves,
            inventory
        );

        validateScenarios(scenarios);
    }

    const metrics = new Map();
    const heldActions = [];

    function evaluateAttack(entry, context) {
        if (!supportedAttack(entry)) {
            return unsupported(
                "complex_attack_evaluator_pending"
            );
        }

        const result =
            evaluateSpecialAttackScenarios({
                own: context.own,
                ownMove: entry.name,
                scenarios: context.scenarios,
                weights
            });

        for (const key of Object.keys(FLAGS)) {
            if (result[key] !== FLAGS[key]) {
                throw new Error(
                    `Invalid authorization flag: ${key}`
                );
            }
        }

        if (result.status === "held") {
            if (result.score !== null) {
                throw new Error(
                    "Held action contains a score"
                );
            }

            const reasons = result.scenarios
                .filter(item =>
                    item.result.status !== "evaluated"
                )
                .map(item => ({
                    probability: item.probability,
                    reason: item.result.reason
                }));

            heldActions.push({
                action: entry.action,
                move: entry.name,
                slot: entry.slot,
                reason: result.reason,
                heldScenarioCount:
                    result.heldScenarioCount,
                reasons
            });

            return unsupported(
                result.reason
            );
        }

        if (
            result.status !== "evaluated" ||
            !Number.isFinite(result.score)
        ) {
            throw new Error(
                "Invalid attack evaluation"
            );
        }

        const metric = {
            action: entry.action,
            move: entry.name,
            slot: entry.slot,
            category: entry.category,
            score: result.score,
            scenarioCount: result.scenarioCount,
            residualModes: [
                ...new Set(
                    result.scenarios.map(
                        item =>
                            item.result.residualMode
                    )
                )
            ],
            attackCombinations: [
                ...new Set(
                    result.scenarios.map(
                        item =>
                            item.result.attackCombination
                    )
                )
            ]
        };

        for (const key of METRIC_FIELDS) {
            if (!Number.isFinite(result[key])) {
                throw new Error(
                    `Invalid attack metric: ${key}`
                );
            }

            metric[key] = result[key];
        }

        metrics.set(entry.action, metric);

        return {
            status: "evaluated",
            outcomes: result.scenarios.map(
                item => ({
                    probability: item.probability,
                    components:
                        item.result.components
                })
            )
        };
    }

    const result = await evaluateActionInventory(
        inventory,
        {
            simple_attack: evaluateAttack,
            complex_attack: evaluateAttack,

            status_move: () => unsupported(
                "status_move_evaluator_pending"
            ),

            switch: () => unsupported(
                "switch_evaluator_pending"
            ),

            forced_switch: () => unsupported(
                "forced_switch_evaluator_pending"
            ),

            team_preview: () => unsupported(
                "team_preview_evaluator_pending"
            ),

            unknown_move: () => unsupported(
                "unknown_move_metadata"
            ),

            unknown_action: () => unsupported(
                "unknown_action_metadata"
            )
        },
        { own, scenarios },
        weights
    );

    const attackMetrics = [];

    for (const detail of result.details) {
        const metric =
            metrics.get(detail.action);

        if (
            !metric ||
            Math.abs(
                metric.score - detail.score
            ) > 1e-9
        ) {
            throw new Error(
                "Attack score integration mismatch"
            );
        }

        attackMetrics.push(metric);
    }

    if (
        !result.summary.allActionsEvaluated &&
        result.diagnosticBestAction !== null
    ) {
        throw new Error(
            "Incomplete action selection"
        );
    }

    return {
        ...result,
        attackMetrics,
        heldActions,

        activeScenarioCount: hasAttack
            ? scenarios.filter(
                scenario =>
                    scenario.probability > 0
            ).length
            : 0,

        scenarioSource: "caller_supplied",

        ownBindingSource:
            "request_and_caller_supplied_moves",

        mechanicsCoverage:
            "conditional_attack_exchange",

        ...FLAGS
    };
}

module.exports = Object.freeze({
    evaluateSpecialAttackInventory
});
