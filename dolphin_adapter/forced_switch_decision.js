const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');

const {
    StrategicAgentDolphin
} = require('../src/agents/strategic_agent_dolphin');

const { getActions } = require('../src/actions');

const root = path.resolve(__dirname, '..');
const live = path.join(root, 'data/dolphin/live');

const sessionPath = path.join(
    live, 'forced_switch_session.json'
);

const output = path.join(
    live, 'forced_switch_decision.json'
);

const speciesOrder = [
    'Garchomp',
    'Bronzong',
    'Tyranitar'
];

function validateSession(session) {
    assert.equal(session.schema_version, 1);
    assert.equal(session.mode, 'forced_switch_read_only');
    assert.equal(session.forced_switch, true);
    assert.equal(session.execution_authorized, false);

    assert.equal(
        session.previous_action.ledger_state,
        'SUBMITTED'
    );

    assert.equal(session.enemy.currently_observed, false);
    assert.equal(session.enemy.hp_percent, null);
    assert.equal(session.enemy.species, null);

    assert.equal(session.active, 'Garchomp');
    assert.equal(session.party.Garchomp.fainted, true);
    assert.equal(session.party.Garchomp.current_hp, 0);

    assert.deepEqual(session.available_slots, [2, 3]);

    assert.deepEqual(
        session.legal_actions,
        ['switch 2', 'switch 3']
    );

    assert.equal(
        session.last_known_enemy.species,
        'Garchomp'
    );
}

function buildRequest(session, team) {
    validateSession(session);

    const roster =
        team.team_preview_request.side.pokemon;

    const party = speciesOrder.map((species, index) => {
        const member = session.party[species];

        assert(member);
        assert.equal(member.slot, index + 1);

        const matches = roster.filter(p =>
            p.details.split(',')[0] === species
        );

        assert.equal(matches.length, 1);

        const pokemon = structuredClone(matches[0]);

        pokemon.slot = index + 1;
        pokemon.active = species === session.active;

        assert.equal(
            Number(pokemon.condition.split('/')[1]),
            member.max_hp
        );

        if (member.fainted) {
            assert.equal(member.current_hp, 0);
            pokemon.condition = '0 fnt';
        } else {
            assert(member.current_hp > 0);
            assert(member.current_hp <= member.max_hp);

            pokemon.condition =
                `${member.current_hp}/${member.max_hp}`;
        }

        return pokemon;
    });

    assert.equal(
        party.filter(p => p.active).length, 1
    );

    assert.equal(
        party.find(p => p.active).condition,
        '0 fnt'
    );

    const request = {
        forceSwitch: [true],
        side: {
            id: 'p1',
            pokemon: party
        }
    };

    assert.deepEqual(
        getActions(request),
        session.legal_actions
    );

    return request;
}

async function evaluate(session, team, enemyHP) {
    assert(Number.isInteger(enemyHP));
    assert(enemyHP >= 1 && enemyHP <= 100);

    const request = buildRequest(session, team);

    const agent = new StrategicAgentDolphin(
        'p1', () => 0.5
    );

    const own = request.side.pokemon.find(
        p => p.active
    );

    const nickname = own.ident
        .split(': ').slice(1).join(': ');

    const enemySpecies =
        session.last_known_enemy.species;

    agent.observe(
        `|switch|p1a: ${nickname}|${own.details}|184/184`
    );

    agent.observe(
        `|switch|p2a: Opponent|${enemySpecies}, L50|${enemyHP}/100`
    );

    agent.observe('|turn|1');

    agent.observe(
        `|faint|p1a: ${nickname}`
    );

    const start = performance.now();

    // Await the asynchronous Dolphin agent.
    const action = await agent.choose(request);

    const elapsedMs = performance.now() - start;

    assert.equal(typeof action, 'string');
    assert(session.legal_actions.includes(action));

    assert.equal(agent.forcedSwitches, 1);
    assert.equal(agent.switchEvaluations, 10);
    assert.equal(agent.switchHistory.length, 1);
    assert.equal(agent.inferenceErrors, 0);

    const chosen = agent.switchHistory[0];

    assert.equal(chosen.type, 'forced');
    assert.equal(chosen.action, action);
    assert(Number.isFinite(chosen.score));

    const slot = Number(action.split(' ')[1]);
    const species = speciesOrder[slot - 1];

    assert.equal(chosen.species, species);
    assert.equal(session.party[species].fainted, false);

    return {
        assumed_enemy_hp: enemyHP,
        action,
        species,
        score: chosen.score,
        rejected_scenarios: chosen.rejected,
        evaluations: agent.switchEvaluations,
        elapsed_ms: elapsedMs
    };
}

async function main() {
    assert(!fs.existsSync(output));

    const original = fs.readFileSync(sessionPath);
    const session = JSON.parse(original);

    const team = JSON.parse(fs.readFileSync(
        path.join(root, 'data/dolphin/team_ai_input.json'),
        'utf8'
    ));

    validateSession(session);

    console.log('=== STEP 247-T-5C-22B ===');

    const results = [];

    for (const hp of [1, 25, 50, 75, 100]) {
        const result = await evaluate(
            session, team, hp
        );

        results.push(result);
        console.log(JSON.stringify(result));
    }

    console.log('\n=== DETERMINISM TEST ===');

    const repeated = await evaluate(
        session, team, 100
    );

    const baseline = results[results.length - 1];

    assert.equal(repeated.action, baseline.action);
    assert.equal(repeated.score, baseline.score);

    console.log('Determinism: PASS');

    console.log('\n=== NEGATIVE TESTS ===');

    const tests = [
        s => { s.execution_authorized = true; },
        s => { s.forced_switch = false; },
        s => { s.party.Garchomp.fainted = false; },
        s => { s.party.Garchomp.current_hp = 1; },
        s => { s.enemy.hp_percent = 100; },
        s => { s.available_slots = [1,2,3]; },
        s => { s.legal_actions = ['switch 1']; },
        s => { s.previous_action.ledger_state = 'UNCERTAIN'; }
    ];

    for (let i = 0; i < tests.length; i++) {
        const bad = structuredClone(session);
        tests[i](bad);

        assert.throws(() => validateSession(bad));

        console.log('Negative', i + 1, 'PASS');
    }

    const actions = [...new Set(
        results.map(r => r.action)
    )];

    const unanimous = actions.length === 1;

    const candidate = {
        schema_version: 1,
        mode: 'forced_switch_read_only',
        decided_at: new Date().toISOString(),
        previous_decision_id: session.previous_decision_id,
        session,
        enemy_assumption: {
            species: session.last_known_enemy.species,
            source: 'last_known_enemy',
            currently_observed: false,
            hp_percent: null
        },
        scenarios: results,
        unanimous,
        decision: {
            approved: unanimous,
            action: unanimous ? actions[0] : null,
            chosen: unanimous ? {
                action: actions[0],
                name: results[0].species
            } : null,
            executionAuthorized: false
        },
        execution_authorized: false
    };

    assert(
        fs.readFileSync(sessionPath).equals(original)
    );

    fs.writeFileSync(
        output,
        JSON.stringify(candidate, null, 2),
        {flag: 'wx'}
    );

    console.log('\n=== SUMMARY ===');
    console.log('HP scenarios:', results.length);
    console.log('Strategic evaluations:', results.reduce(
        (sum, r) => sum + r.evaluations, 0
    ));
    console.log('Negative tests:', tests.length, '/', tests.length);
    console.log('Legal actions:', session.legal_actions);
    console.log('Selected actions:', actions);
    console.log('Unanimous:', unanimous);
    console.log('Decision:', candidate.decision);
    console.log('Enemy current HP: UNKNOWN');
    console.log('Determinism: PASS');
    console.log('Decision saved:', output);
    console.log('Session updated: NO');
    console.log('Ledger modified: NO');
    console.log('Controller operations: 0');
    console.log('Execution authorized: False');
    console.log('STEP 247-T-5C-22B: ALL TESTS PASS');
}

module.exports = {
    validateSession,
    buildRequest,
    evaluate
};

if (require.main === module) {
    main().catch(error => {
        console.error(error);
        process.exitCode = 1;
    });
}