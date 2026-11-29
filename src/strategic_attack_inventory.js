"use strict";

const {Dex} = require("pokemon-showdown");

const {
    buildActionInventory
} = require("./strategic_action_inventory");

const {
    evaluateActionInventory,
    DEFAULT_WEIGHTS
} = require("./strategic_action_score");

const {
    evaluateAttackScenarios
} = require("./strategic_attack_score");

const {
    isSimpleAttack
} = require("./move_candidates");

const dex = Dex.mod("gen4");

function unsupported(reason) {
    return {
        status:"unsupported",
        reason
    };
}

function validateScenarios(scenarios) {
    if (
        !Array.isArray(scenarios) ||
        scenarios.length<1 ||
        scenarios.length>64
    ) {
        throw new Error("Invalid enemy scenario count");
    }

    let sum=0;

    for (const scenario of scenarios) {
        if (
            !scenario ||
            typeof scenario!=="object" ||
            !Number.isFinite(scenario.probability) ||
            scenario.probability<0 ||
            scenario.probability>1
        ) {
            throw new Error("Invalid enemy scenario probability");
        }

        if (
            !scenario.enemy ||
            typeof scenario.enemy!=="object" ||
            typeof scenario.enemy.species!=="string" ||
            typeof scenario.enemyMove!=="string"
        ) {
            throw new Error("Invalid enemy scenario metadata");
        }

        if (Object.hasOwn(scenario,"calculations")) {
            throw new Error(
                "Injected calculations are not supported"
            );
        }

        sum+=scenario.probability;
    }

    if (Math.abs(sum-1)>1e-9) {
        throw new Error("Invalid enemy scenario probability sum");
    }
}

function supportedCounter(name) {
    const move=dex.moves.get(name);

    return (
        isSimpleAttack(move) &&
        !move.id.startsWith("hiddenpower")
    );
}

function projectScenario(scenario) {
    return {
        probability:scenario.probability,
        enemy:scenario.enemy,
        enemyMove:scenario.enemyMove,
        attackField:scenario.attackField ?? {},
        defenseField:scenario.defenseField ?? {},
        trickRoom:scenario.trickRoom ?? false
    };
}

async function evaluateAttackInventory({
    request,
    own,
    scenarios,
    weights=DEFAULT_WEIGHTS
}) {
    const stableRequest=structuredClone(request);
    const stableOwn=structuredClone(own);
    const stableScenarios=structuredClone(scenarios);
    const stableWeights=structuredClone(weights);

    const inventory=buildActionInventory(
        stableRequest
    );

    const hasAttack=inventory.entries.some(
        entry=>entry.category==="simple_attack"
    );

    if (hasAttack) {
        if (
            !stableOwn ||
            typeof stableOwn!=="object" ||
            typeof stableOwn.species!=="string"
        ) {
            throw new Error("Missing own Pokemon configuration");
        }

        validateScenarios(stableScenarios);
    }

    const activeScenarios=hasAttack
        ? stableScenarios
            .filter(scenario=>scenario.probability>0)
            .map(projectScenario)
        : [];

    const unsupportedCounters=activeScenarios
        .filter(scenario=>
            !supportedCounter(scenario.enemyMove)
        )
        .map(scenario=>scenario.enemyMove);

    const metrics=[];

    const evaluators={
        simple_attack(entry,context) {
            if (unsupportedCounters.length>0) {
                return unsupported(
                    "enemy_action_not_supported:"+
                    unsupportedCounters.join(",")
                );
            }

            const result=evaluateAttackScenarios({
                own:context.own,
                ownMove:entry.name,
                scenarios:context.scenarios,
                weights:stableWeights
            });

            metrics.push({
                action:entry.action,
                move:entry.name,
                slot:entry.slot,

                expectedOwnHPLoss:
                    result.expectedOwnHPLoss,

                expectedEnemyHPLoss:
                    result.expectedEnemyHPLoss,

                ownKOChance:
                    result.ownKOChance,

                enemyKOChance:
                    result.enemyKOChance,

                firstChance:
                    result.firstChance,

                scenarioCount:
                    result.scenarioCount,

                score:result.score
            });

            return {
                status:"evaluated",

                outcomes:result.scenarios.map(
                    scenario=>({
                        probability:scenario.probability,
                        components:scenario.result.components
                    })
                )
            };
        },

        complex_attack() {
            return unsupported(
                "complex_attack_evaluator_pending"
            );
        },

        status_move() {
            return unsupported(
                "status_move_evaluator_pending"
            );
        },

        switch() {
            return unsupported(
                "switch_evaluator_pending"
            );
        },

        forced_switch() {
            return unsupported(
                "forced_switch_evaluator_pending"
            );
        },

        team_preview() {
            return unsupported(
                "team_preview_evaluator_pending"
            );
        },

        unknown_move() {
            return unsupported(
                "unknown_move_metadata"
            );
        },

        unknown_action() {
            return unsupported(
                "unknown_action_metadata"
            );
        }
    };

    const result=await evaluateActionInventory(
        inventory,
        evaluators,
        {
            own:stableOwn,
            scenarios:activeScenarios
        },
        stableWeights
    );

    const evaluatedActions=new Set(
        result.details.map(detail=>detail.action)
    );

    const attackMetrics=metrics.filter(
        metric=>evaluatedActions.has(metric.action)
    );

    for (const metric of attackMetrics) {
        const detail=result.details.find(
            item=>item.action===metric.action
        );

        if (
            Math.abs(metric.score-detail.score)>1e-9
        ) {
            throw new Error(
                "Attack score integration mismatch"
            );
        }
    }

    return {
        ...result,

        attackMetrics,

        evaluatedScenarioCount:
            activeScenarios.length,

        residualMode:"legacy_compatibility",

        scenarioSource:"caller_supplied",

        mechanicsCoverage:"partial_gen4_attack",

        productionSelectionAuthorized:false,

        diagnosticOnly:true,
        executionAuthorized:false,
        formalEvidenceAuthorized:false
    };
}

module.exports=Object.freeze({
    evaluateAttackInventory
});
