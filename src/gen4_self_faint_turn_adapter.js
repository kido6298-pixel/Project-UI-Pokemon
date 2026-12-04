"use strict";

const {Dex} = require("pokemon-showdown");

const {
    Generations,
    Pokemon
} = require("@smogon/calc");

const {
    predictOrderGen4
} = require("./speed");

const {
    predictDamage
} = require("./damage");

const {
    isSimpleAttack
} = require("./move_candidates");

const {
    SUPPORTED: SPECIAL_MOVES
} = require("./gen4_special_move_damage");

const {
    predictSpecialDamageWithSpeed
} = require("./gen4_special_move_speed");

const {
    SUPPORTED: SELF_FAINT_MOVES,
    predictSelfFaintAction
} = require("./gen4_self_faint_action");

const {
    evaluateConditionalAttackExchange
} = require("./gen4_self_faint_attack_turn");

const dex = Dex.mod("gen4");
const gen = Generations.get(4);

const FLAGS = Object.freeze({
    diagnosticOnly: true,
    executionAuthorized: false,
    formalEvidenceAuthorized: false,
    productionSelectionAuthorized: false,
    turnOutcomeCalculated: false,
    battleResultCalculated: false,
    residualCalculated: false
});

const SAFE_ITEMS = new Set([
    "",
    "focussash",
    "choiceband",
    "choicespecs",
    "choicescarf",
    "leftovers"
]);

const SAFE_ABILITIES = new Set([
    "clearbody",
    "levitate",
    "damp",
    "moldbreaker",
    "blaze",
    "torrent",
    "overgrow",
    "swarm",
    "pressure",
    "innerfocus",
    "keeneye",
    "shellarmor",
    "battlearmor",
    "rockhead",
    "sturdy"
]);

function toID(value) {
    return String(value ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
}

function isObject(value) {
    return value !== null &&
        typeof value === "object" &&
        !Array.isArray(value);
}

function held(reason, details = {}) {
    return {
        status: "held",
        reason,
        details,
        outcomes: [],
        probabilitySum: null,
        score: null,
        attackExchangeCalculated: false,
        ...FLAGS
    };
}

function flatPokemon(pokemon) {
    return {
        ...pokemon.config,
        species: pokemon.species
    };
}

function validatePokemon(pokemon) {
    if (!isObject(pokemon) ||
        !isObject(pokemon.config) ||
        typeof pokemon.species !== "string") {
        throw new TypeError("Invalid Pokemon");
    }

    const species = dex.species.get(pokemon.species);

    if (!species.exists ||
        species.gen > 4 ||
        species.isNonstandard) {
        throw new Error("Invalid Gen 4 species");
    }

    const config = pokemon.config;

    const allowed = [
        "level", "curHP", "ability", "item",
        "nature", "ivs", "evs", "boosts", "status"
    ];

    for (const key of Object.keys(config)) {
        if (!allowed.includes(key)) {
            return "unsupported_pokemon_configuration";
        }
    }

    if (!Number.isSafeInteger(config.level) ||
        config.level < 1 || config.level > 100) {
        throw new RangeError("Invalid level");
    }

    if (typeof config.ability !== "string" ||
        typeof config.item !== "string") {
        throw new TypeError("Unresolved ability or item");
    }

    if (!SAFE_ABILITIES.has(toID(config.ability))) {
        return "unsupported_ability";
    }

    if (!SAFE_ITEMS.has(toID(config.item))) {
        return "unsupported_item";
    }

    if (config.status !== undefined &&
        config.status !== "") {
        return "unsupported_status";
    }

    if (config.nature !== undefined &&
        !dex.natures.get(config.nature).exists) {
        throw new Error("Invalid nature");
    }

    const stats = [
        "hp", "atk", "def", "spa", "spd", "spe"
    ];

    for (const [key, min, max] of [
        ["ivs", 0, 31],
        ["evs", 0, 255],
        ["boosts", -6, 6]
    ]) {
        if (config[key] === undefined) continue;

        if (!isObject(config[key])) {
            throw new TypeError("Invalid " + key);
        }

        let total = 0;

        for (const [stat, value] of
            Object.entries(config[key])) {
            if (!stats.includes(stat) ||
                (key === "boosts" && stat === "hp") ||
                !Number.isSafeInteger(value) ||
                value < min || value > max) {
                throw new RangeError("Invalid " + key);
            }

            total += value;
        }

        if (key === "evs" && total > 510) {
            throw new RangeError("Invalid EV total");
        }
    }

    const calc = new Pokemon(
        gen,
        pokemon.species,
        structuredClone(config)
    );

    if (!Number.isSafeInteger(config.curHP) ||
        config.curHP < 1 ||
        config.curHP > calc.maxHP() ||
        calc.curHP() !== config.curHP) {
        throw new RangeError("Invalid current HP");
    }

    return null;
}

function profile(name) {
    if (typeof name !== "string" || !name.trim()) {
        throw new TypeError("Invalid move name");
    }

    const move = dex.moves.get(name);
    const id = toID(name);

    if (!move.exists || move.gen > 4) {
        return null;
    }

    if (SELF_FAINT_MOVES.includes(id)) {
        return {kind: "self_faint", move, name};
    }

    if (SPECIAL_MOVES.includes(id) ||
        id.startsWith("hiddenpower")) {
        return {kind: "special", move, name};
    }

    if (!isSimpleAttack(move)) {
        return null;
    }

    // Restrict the initial adapter to attacks
    // without state-changing side effects.
    if (move.recoil ||
        move.drain ||
        move.self ||
        move.selfBoost ||
        move.secondary ||
        move.secondaries?.length ||
        move.selfSwitch ||
        move.forceSwitch ||
        move.volatileStatus ||
        move.status ||
        move.boosts ||
        move.heal ||
        move.sideCondition ||
        move.weather ||
        move.pseudoWeather ||
        move.onHit ||
        move.onAfterHit ||
        move.onAfterMove ||
        move.onTryHit ||
        move.onModifyMove ||
        move.onBasePower ||
        move.onDamage ||
        move.onEffectiveness ||
        move.onTry ||
        move.onTryMove ||
        move.onPrepareHit ||
        move.onModifyType ||
        move.onModifyPriority ||
        move.onModifyDamage) {
        return null;
    }

    return {kind: "ordinary", move, name};
}

function actionCondition(value) {
    if (!isObject(value)) {
        throw new TypeError("Missing action condition");
    }

    const allowed = [
        "canAct", "targetProtected", "hitChance"
    ];

    for (const key of Object.keys(value)) {
        if (!allowed.includes(key)) {
            throw new Error(
                "Unsupported action condition: " + key
            );
        }
    }

    if (typeof value.canAct !== "boolean" ||
        typeof value.targetProtected !== "boolean" ||
        !Number.isFinite(value.hitChance) ||
        value.hitChance < 0 ||
        value.hitChance > 1) {
        throw new TypeError("Invalid action condition");
    }

    return value;
}

function ordinaryOrSpecialAction({
    own, enemy, profile, condition
}) {
    const ownHP = own.config.curHP;
    const enemyHP = enemy.config.curHP;

    function unchanged(reason) {
        return {
            status: "evaluated",
            outcomes: [{
                reason,
                probability: 1,
                ownHP,
                enemyHP,
                consumedEnemyItem: null,
                faintOrder: []
            }]
        };
    }

    if (!condition.canAct) {
        return unchanged("action_prevented");
    }

    if (condition.targetProtected) {
        return unchanged("protected");
    }

    const damage = profile.kind === "special"
        ? predictSpecialDamageWithSpeed({
            own,
            enemy,
            move: profile.name
        })
        : predictDamage({
            attacker: flatPokemon(own),
            defender: flatPokemon(enemy),
            move: profile.move.name
        });

    if (damage.status === "unsupported" ||
        damage.status === "held") {
        return held(
            damage.reason ?? "unsupported_damage"
        );
    }

    if (!Array.isArray(damage.rolls) ||
        damage.rolls.length < 1 ||
        damage.rolls.length > 16 ||
        damage.rolls.some(value =>
            !Number.isSafeInteger(value) ||
            value < 0
        ) ||
        damage.currentHP !== enemyHP ||
        !Number.isSafeInteger(damage.maxHP) ||
        damage.maxHP < enemyHP) {
        throw new Error("Invalid damage result");
    }

    const outcomes = [];

    if (condition.hitChance < 1) {
        outcomes.push({
            reason: "miss",
            probability: 1 - condition.hitChance,
            ownHP,
            enemyHP,
            consumedEnemyItem: null,
            faintOrder: []
        });
    }

    const rolls = new Map();

    for (const roll of damage.rolls) {
        rolls.set(roll, (rolls.get(roll) ?? 0) + 1);
    }

    for (const [roll, count] of rolls) {
        const probability =
            condition.hitChance *
            count / damage.rolls.length;

        if (probability === 0) continue;

        let remaining = Math.max(0, enemyHP - roll);
        let consumedEnemyItem = null;

        let reason = roll === 0
            ? "immune_or_zero_damage"
            : "hit";

        if (remaining === 0 &&
            enemyHP === damage.maxHP &&
            toID(enemy.config.item) === "focussash") {
            remaining = 1;
            consumedEnemyItem = enemy.config.item;
            reason = "focus_sash_survival";
        }

        outcomes.push({
            reason,
            probability,
            ownHP,
            enemyHP: remaining,
            consumedEnemyItem,
            faintOrder: remaining === 0
                ? ["enemy"]
                : []
        });
    }

    return {
        status: "evaluated",
        outcomes
    };
}

function predictSelfFaintAttackTurn(input) {
    if (!isObject(input)) {
        throw new TypeError("Invalid turn input");
    }

    const allowed = [
        "own", "enemy",
        "ownMove", "enemyMove",
        "ownCondition", "enemyCondition",
        "trickRoom", "maxBranches"
    ];

    for (const key of Object.keys(input)) {
        if (!allowed.includes(key)) {
            throw new Error(
                "Unsupported turn field: " + key
            );
        }
    }

    const data = structuredClone(input);

    for (const pokemon of [data.own, data.enemy]) {
        const reason = validatePokemon(pokemon);

        if (reason) {
            return held(reason);
        }
    }

    const ownCondition =
        actionCondition(data.ownCondition);

    const enemyCondition =
        actionCondition(data.enemyCondition);

    const trickRoom = data.trickRoom ?? false;

    if (typeof trickRoom !== "boolean") {
        throw new TypeError("Invalid Trick Room");
    }

    const ownProfile = profile(data.ownMove);
    const enemyProfile = profile(data.enemyMove);

    if (!ownProfile || !enemyProfile) {
        return held("unsupported_move");
    }

    if (ownProfile.kind !== "self_faint" &&
        enemyProfile.kind !== "self_faint") {
        return held("self_faint_move_required");
    }

    const order = predictOrderGen4({
        attacker: flatPokemon(data.own),
        defender: flatPokemon(data.enemy),
        attackerPriority: ownProfile.move.priority,
        defenderPriority: enemyProfile.move.priority,
        trickRoom
    });

    if (order.firstChance === null) {
        return held("unresolved_action_order", {order});
    }

    if (!Number.isFinite(order.firstChance) ||
        order.firstChance < 0 ||
        order.firstChance > 1) {
        throw new Error("Invalid action order");
    }

    const exchange = evaluateConditionalAttackExchange({
        own: data.own,
        enemy: data.enemy,
        ownMove: data.ownMove,
        enemyMove: data.enemyMove,
        firstChance: order.firstChance,
        maxBranches: data.maxBranches
    }, action => {
        const currentProfile = action.side === "own"
            ? ownProfile
            : enemyProfile;

        const condition = action.side === "own"
            ? ownCondition
            : enemyCondition;

        if (currentProfile.kind === "self_faint") {
            return predictSelfFaintAction({
                own: action.own,
                enemy: action.enemy,
                move: action.move,
                ...condition
            });
        }

        return ordinaryOrSpecialAction({
            own: action.own,
            enemy: action.enemy,
            profile: currentProfile,
            condition
        });
    });

    return {
        ...exchange,
        order,
        ownMove: data.ownMove,
        enemyMove: data.enemyMove,
        attackCombination:
            ownProfile.kind + "_vs_" + enemyProfile.kind,
        orderSource: "gen4_action_order",
        actionSource: "existing_gen4_calculation_modules",
        hitChanceSource: "caller_supplied",
        actionStateSource: "caller_supplied",
        mechanicsCoverage:
            "restricted_conditional_self_faint_exchange",
        ...FLAGS
    };
}

module.exports = Object.freeze({
    predictSelfFaintAttackTurn
});
