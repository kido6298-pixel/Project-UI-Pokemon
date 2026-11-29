'use strict';

const { Dex } = require('pokemon-showdown');
const dex = Dex.mod('gen4');

const SCHEMA_VERSION = 1;

const GROUPS = Object.freeze({
    variable_power: [
        'gyroball', 'grassknot', 'lowkick',
        'electroball', 'flail', 'reversal',
        'return', 'frustration', 'punishment',
        'facade', 'brine', 'assurance',
        'avalanche', 'revenge', 'payback',
        'wake up slap', 'smellingsalt',
        'weatherball', 'trumpcard',
        'crushgrip', 'wringout',
        'rollout', 'iceball', 'furycutter',
        'magnitude', 'present', 'beatup',
        'spitup', 'naturalgift', 'fling'
    ],
    hidden_power: [
        'hiddenpower'
    ],
    fixed_damage: [
        'seismictoss', 'nightshade',
        'dragonrage', 'sonicboom',
        'psywave'
    ],
    hp_dependent: [
        'superfang', 'endeavor',
        'eruption', 'waterspout',
        'flail', 'reversal', 'brine',
        'crushgrip', 'wringout'
    ],
    self_faint: [
        'explosion', 'selfdestruct'
    ],
    switch_dependent: [
        'pursuit'
    ],
    action_dependent: [
        'suckerpunch', 'fakeout',
        'focuspunch', 'dreameater',
        'snore', 'lastresort',
        'avalanche', 'revenge',
        'payback', 'assurance'
    ],
    retaliation: [
        'counter', 'mirrorcoat', 'metalburst',
        'bide'
    ],
    charge: [
        'solarbeam', 'skyattack',
        'razorwind', 'skullbash',
        'bounce', 'fly', 'dig',
        'dive', 'shadowforce'
    ],
    recharge: [
        'hyperbeam', 'gigaimpact',
        'blastburn', 'hydrocannon',
        'frenzyplant', 'rockwrecker',
        'roaroftime'
    ],
    action_lock: [
        'outrage', 'thrash', 'petaldance',
        'rollout', 'iceball', 'uproar',
        'bide'
    ],
    item_dependent: [
        'naturalgift', 'fling',
        'knockoff', 'thief', 'covet'
    ],
    weather_dependent: [
        'weatherball', 'solarbeam',
        'thunder', 'blizzard'
    ],
    one_hit_ko: [
        'fissure', 'guillotine',
        'horndrill', 'sheercold'
    ],
    state_dependent: [
        'spitup', 'trumpcard',
        'return', 'frustration',
        'punishment', 'facade',
        'smellingsalt', 'wakeupslap',
        'beatup', 'furycutter',
        'rapidspin', 'brickbreak',
        'feint', 'struggle'
    ],
    move_selection_dependent: [
        'metronome', 'assist',
        'sleeptalk', 'copycat',
        'mirrormove', 'mefirst',
        'naturepower'
    ]
});

const REQUIREMENTS = Object.freeze({
    variable_power: ['power_inputs'],
    hidden_power: ['hidden_power_type', 'hidden_power_base_power'],
    fixed_damage: ['attacker_level', 'type_immunity'],
    hp_dependent: ['own_hp', 'enemy_hp', 'maximum_hp'],
    self_faint: ['remaining_party_counts', 'faint_resolution'],
    switch_dependent: ['opponent_action', 'switch_timing'],
    action_dependent: ['action_order', 'opponent_action', 'turn_state'],
    retaliation: ['received_damage', 'damage_category', 'action_order'],
    multihit: ['hit_count_distribution', 'per_hit_resolution'],
    recoil: ['actual_damage', 'own_hp', 'attacker_ability'],
    drain: ['actual_damage', 'own_hp', 'maximum_hp', 'abilities'],
    charge: ['turn_state', 'weather', 'held_item'],
    recharge: ['future_action_availability'],
    action_lock: ['lock_state', 'remaining_lock_turns'],
    secondary_effect: ['effect_probability', 'effect_immunity', 'abilities'],
    critical_modifier: ['critical_probability', 'critical_damage_rules'],
    item_dependent: ['held_items', 'item_state'],
    weather_dependent: ['weather'],
    one_hit_ko: ['levels', 'ohko_accuracy', 'immunity'],
    state_dependent: ['move_specific_state'],
    move_selection_dependent: ['available_moves', 'move_history'],
    custom_mechanics: ['move_specific_resolution'],
    self_effect: ['self_effect_resolution'],
    forced_switch: ['remaining_party_counts', 'replacement_state'],
    status_move: ['status_move_resolution']
});

function toID(value) {
    return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function getMoveProfile(name) {
    if (typeof name !== 'string' || !name.trim()) {
        throw new TypeError('Move name must be a non-empty string');
    }

    const move = dex.moves.get(name);

    if (
        !move.exists ||
        !Number.isInteger(move.gen) ||
        move.gen < 1 ||
        move.gen > 4 ||
        move.isNonstandard
    ) {
        throw new Error(`Unsupported Gen 4 move: ${name}`);
    }

    const id = move.id;
    const tags = new Set();
    const properties = [];

    for (const [tag, moves] of Object.entries(GROUPS)) {
        if (moves.some(value => toID(value) === id)) {
            tags.add(tag);
        }
    }

    if (id.startsWith('hiddenpower')) {
        tags.add('hidden_power');
    }

    if (move.category === 'Status') {
        tags.add('status_move');
    }

    if (move.multihit) tags.add('multihit');
    if (move.recoil || move.struggleRecoil) tags.add('recoil');
    if (move.drain) tags.add('drain');

    if (move.flags?.charge) tags.add('charge');
    if (move.flags?.recharge) tags.add('recharge');

    if (move.secondary || move.secondaries?.length) {
        tags.add('secondary_effect');
    }

    if ((move.critRatio ?? 1) > 1 || move.willCrit) {
        tags.add('critical_modifier');
    }

    if (move.selfdestruct) tags.add('self_faint');
    if (move.ohko) tags.add('one_hit_ko');
    if (move.forceSwitch || move.selfSwitch) tags.add('forced_switch');

    if (move.self || move.selfBoost) {
        tags.add('self_effect');
    }

    if (move.damage !== undefined && move.damage !== null) {
        tags.add('fixed_damage');
    }

    if (move.basePowerCallback) {
        tags.add('variable_power');
    }

    const callbacks = Object.keys(move)
        .filter(key =>
            /^(on[A-Z]|basePowerCallback$|damageCallback$)/.test(key) &&
            typeof move[key] === 'function'
        )
        .sort();

    if (callbacks.length > 0) {
        tags.add('custom_mechanics');
    }

    if (move.flags?.contact) properties.push('contact');
    if (move.flags?.sound) properties.push('sound');
    if (move.flags?.protect) properties.push('protect_affected');
    if (move.priority !== 0) properties.push('nonzero_priority');
    if (move.accuracy === true) properties.push('always_hits');

    const requiredInputs = new Set();

    for (const tag of tags) {
        for (const input of REQUIREMENTS[tag] || []) {
            requiredInputs.add(input);
        }
    }

    if (tags.has('variable_power')) {
        if (id === 'gyroball') {
            requiredInputs.add('own_effective_speed');
            requiredInputs.add('enemy_effective_speed');
        }

        if (id === 'grassknot' || id === 'lowkick') {
            requiredInputs.add('enemy_weight');
        }
    }

    const category = move.category === 'Status'
        ? 'status_move'
        : tags.size > 0
            ? 'special_attack'
            : 'basic_attack';

    return {
        schemaVersion: SCHEMA_VERSION,
        generation: 4,
        id,
        name: move.name,
        type: move.type,
        damageCategory: move.category,
        basePower: move.basePower,
        accuracy: move.accuracy,
        priority: move.priority,
        pp: move.pp,
        category,
        tags: [...tags].sort(),
        properties: properties.sort(),
        requiredInputs: [...requiredInputs].sort(),
        callbacks,
        classificationOnly: true,
        evaluationImplemented: false,
        executionAuthorized: false,
        formalEvidenceAuthorized: false
    };
}

function buildMoveCatalog() {
    const profiles = [];
    const ids = new Set();

    for (const move of dex.moves.all()) {
        if (
            !move.exists ||
            !Number.isInteger(move.gen) ||
            move.gen < 1 ||
            move.gen > 4 ||
            move.isNonstandard ||
            ids.has(move.id)
        ) {
            continue;
        }

        const profile = getMoveProfile(move.id);
        ids.add(profile.id);
        profiles.push(profile);
    }

    return profiles.sort((a, b) => a.id.localeCompare(b.id));
}

function summarizeMoveCatalog(catalog) {
    if (!Array.isArray(catalog)) {
        throw new TypeError('Catalog must be an array');
    }

    const categories = {
        basic_attack: 0,
        special_attack: 0,
        status_move: 0
    };

    const tags = {};
    const ids = new Set();

    for (const profile of catalog) {
        if (
            !profile ||
            ids.has(profile.id) ||
            !Object.hasOwn(categories, profile.category) ||
            !Array.isArray(profile.tags)
        ) {
            throw new Error('Invalid or duplicate move profile');
        }

        ids.add(profile.id);
        categories[profile.category]++;

        for (const tag of profile.tags) {
            tags[tag] = (tags[tag] || 0) + 1;
        }
    }

    return {
        total: catalog.length,
        categories,
        tags: Object.fromEntries(
            Object.entries(tags).sort(([a], [b]) => a.localeCompare(b))
        ),
        classificationOnly: true,
        evaluationImplemented: false,
        executionAuthorized: false,
        formalEvidenceAuthorized: false
    };
}

module.exports = Object.freeze({
    SCHEMA_VERSION,
    getMoveProfile,
    buildMoveCatalog,
    summarizeMoveCatalog
});
