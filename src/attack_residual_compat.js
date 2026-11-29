"use strict";

const {
    predictStatusResidual
} = require("./status_residual");

const {
    resolveAttackResidual
} = require("./attack_residual_resolution");

function applyBurn(pokemon,hp) {
    if (hp===0 || pokemon.status!=="brn") {
        return hp;
    }

    return predictStatusResidual({
        currentHP:hp,
        maxHP:pokemon.maxHP,
        status:pokemon.status,
        ability:pokemon.ability || ""
    }).afterHP;
}

function resolveResidualHP(
    own,
    enemy,
    ownHP,
    enemyHP,
    residualContext
) {
    if (residualContext===undefined) {
        return {
            ownHP:applyBurn(own,ownHP),
            enemyHP:applyBurn(enemy,enemyHP)
        };
    }

    if (
        !residualContext ||
        typeof residualContext!=="object" ||
        Array.isArray(residualContext)
    ) {
        throw new Error("Invalid residual context");
    }

    const result = resolveAttackResidual({
        own:{...own,currentHP:ownHP},
        enemy:{...enemy,currentHP:enemyHP},

        ownBench:
            residualContext.ownBench ?? null,

        enemyBench:
            residualContext.enemyBench ?? null,

        residualOrder:
            residualContext.residualOrder ?? null
    });

    if (result.classification==="unknown") {
        throw new Error(
            "Unresolved residual context: "+
            result.reason
        );
    }

    return {
        ownHP:result.ownHP,
        enemyHP:result.enemyHP
    };
}

module.exports = Object.freeze({
    resolveResidualHP
});
