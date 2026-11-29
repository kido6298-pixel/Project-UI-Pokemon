"use strict";

const {
    predictStatusResidual
} = require("./status_residual");

function validatePokemon(pokemon,label) {
    if (!pokemon || typeof pokemon !== "object") {
        throw new Error("Invalid Pokemon: "+label);
    }

    const {currentHP,maxHP} = pokemon;

    if (
        !Number.isSafeInteger(currentHP) ||
        !Number.isSafeInteger(maxHP) ||
        maxHP<1 ||
        maxHP>714 ||
        currentHP<0 ||
        currentHP>maxHP
    ) {
        throw new Error("Invalid HP: "+label);
    }
}

function validateBench(value,label) {
    if (value===null) return;

    if (
        !Number.isInteger(value) ||
        value<0 ||
        value>2
    ) {
        throw new Error("Invalid bench count: "+label);
    }
}

function remaining(pokemon,bench) {
    if (bench===null) {
        return pokemon.currentHP>0 ? "alive" : "unknown";
    }

    return pokemon.currentHP>0 || bench>0
        ? "alive"
        : "eliminated";
}

function classify(own,enemy,ownBench,enemyBench) {
    const a = remaining(own,ownBench);
    const b = remaining(enemy,enemyBench);

    if (a==="unknown" || b==="unknown") {
        return "unknown";
    }

    if (a==="eliminated" && b==="eliminated") {
        return "draw";
    }

    if (a==="eliminated") return "loss";
    if (b==="eliminated") return "win";

    return "ongoing";
}

function resolveAttackResidual({
    own,
    enemy,
    ownBench=null,
    enemyBench=null,
    residualOrder=null
}) {
    validatePokemon(own,"own");
    validatePokemon(enemy,"enemy");

    validateBench(ownBench,"own");
    validateBench(enemyBench,"enemy");

    if (
        residualOrder!==null &&
        (
            !Array.isArray(residualOrder) ||
            residualOrder.length!==2 ||
            new Set(residualOrder).size!==2 ||
            !residualOrder.includes("own") ||
            !residualOrder.includes("enemy")
        )
    ) {
        throw new Error("Invalid residual order");
    }

    const state = {
        own:structuredClone(own),
        enemy:structuredClone(enemy)
    };

    const events = [];

    const before = classify(
        state.own,
        state.enemy,
        ownBench,
        enemyBench
    );

    function finish(classification,reason) {
        return {
            ownHP:state.own.currentHP,
            enemyHP:state.enemy.currentHP,
            classification,
            reason,
            events,
            diagnosticOnly:true,
            executionAuthorized:false,
            formalEvidenceAuthorized:false
        };
    }

    if (
        before==="win" ||
        before==="loss" ||
        before==="draw"
    ) {
        return finish(
            before,
            "battle_ended_before_residual"
        );
    }

    if (before==="unknown") {
        return finish(
            "unknown",
            "remaining_party_count_unknown"
        );
    }

    // Only burn is connected at this stage.
    // Other status mechanics are not silently evaluated.

    const eligible = ["own","enemy"].filter(side =>
        state[side].currentHP>0 &&
        state[side].status==="brn"
    );

    if (
        eligible.length===2 &&
        residualOrder===null
    ) {
        return finish(
            "unknown",
            "residual_order_unknown"
        );
    }

    const order = residualOrder ?? eligible;

    for (const side of order) {
        if (!eligible.includes(side)) continue;

        const pokemon = state[side];

        const result = predictStatusResidual(pokemon);

        pokemon.currentHP = result.afterHP;

        events.push({
            side,
            beforeHP:result.beforeHP,
            afterHP:result.afterHP,
            damage:result.damage,
            healing:result.healing,
            fainted:result.fainted
        });

        const classification = classify(
            state.own,
            state.enemy,
            ownBench,
            enemyBench
        );

        if (classification!=="ongoing") {
            return finish(
                classification,
                "residual_processing_stopped"
            );
        }
    }

    return finish(
        "ongoing",
        "burn_residual_completed"
    );
}

module.exports = Object.freeze({
    resolveAttackResidual
});
