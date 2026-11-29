const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const {
    StrategicAgentDolphin
} = require('../src/agents/strategic_agent_dolphin');

const {
    decideSafely
} = require('./decision_guard');

const ROOT = path.resolve(__dirname, '..');
const LIVE = path.join(ROOT, 'data/dolphin/live');

function readJSON(file) {
    return JSON.parse(
        fs.readFileSync(file, 'utf8')
            .replace(/^\uFEFF/, '')
    );
}

function buildRequest(session, teamData) {
    assert.equal(session.schema_version, 1);
    assert.equal(session.execution_authorized, false);

    // Initial-turn support only.
    assert.equal(session.observation_count, 1);
    assert.equal(session.history.length, 1);
    assert.equal(session.history[0].type, 'observation');
    assert.equal(session.history[0].active, session.active);

    assert.equal(teamData.generation, 4);
    assert.equal(teamData.format, 'singles_6_to_3');

    const team = teamData.team_preview_request.side.pokemon;
    const selected = Object.keys(session.party);

    assert.equal(selected.length, 3);
    assert.ok(selected.includes(session.active));

    assert.equal(
        session.party[session.active].hp_source,
        'observed'
    );

    const party = selected.map((species, index) => {
        const matches = team.filter(
            p => p.details.split(',')[0] === species
        );

        assert.equal(matches.length, 1);

        const pokemon = structuredClone(matches[0]);
        const member = session.party[species];

        const maximum = Number(
            pokemon.condition.split('/')[1]
        );

        assert.equal(member.max_hp, maximum);
        assert.equal(member.current_hp, maximum);
        assert.equal(member.status, null);

        assert.ok(Number.isInteger(maximum));
        assert.ok(maximum > 0 && maximum <= 362);

        pokemon.slot = index + 1;
        pokemon.active = species === session.active;

        pokemon.condition =
            member.current_hp + '/' + member.max_hp;

        assert.equal(pokemon.move_data.length, 4);

        for (const move of pokemon.move_data) {
            assert.ok(Number.isInteger(move.pp));
            assert.ok(move.pp > 0 && move.pp <= 64);
            assert.equal(move.pp, move.maxpp);
            assert.equal(move.disabled, false);
        }

        return pokemon;
    });

    const active = party.find(p => p.active);

    assert.equal(
        party.filter(p => p.active).length,
        1
    );

    assert.equal(
        session.history[0].current_hp,
        session.party[session.active].current_hp
    );

    assert.deepEqual(
        session.history[0].enemy,
        session.enemy
    );

    assert.ok(session.enemy.species);
    assert.equal(session.enemy.hp_percent, 100);
    assert.equal(session.enemy.hp_color, 'green');

    return {
        active: [{
            moves: structuredClone(active.move_data),
            trapped: false,
            maybeTrapped: false
        }],
        side: {
            id: 'p1',
            pokemon: party
        }
    };
}

async function evaluateSession(session, teamData) {
    const request = buildRequest(session, teamData);

    const active = request.side.pokemon.find(
        p => p.active
    );

    const agent = new StrategicAgentDolphin(
        'p1', () => 0.5
    );

    const nickname = active.ident
        .split(': ').slice(1).join(': ');

    agent.observe(
        '|switch|p1a: ' + nickname +
        '|' + active.details +
        '|' + active.condition
    );

    agent.observe(
        '|switch|p2a: Opponent|' +
        session.enemy.species +
        ', L50|' +
        Math.round(session.enemy.hp_percent) +
        '/100'
    );

    agent.observe('|turn|1');

    assert.equal(agent.inferenceErrors, 0);

    const decision = await decideSafely(
        agent, request
    );

    assert.equal(
        decision.approved,
        true,
        decision.reason
    );

    assert.equal(decision.executionAuthorized, false);
    assert.equal(agent.posteriorUses, 0);

    let expectedPP = null;
    let moveSlot = null;

    if (/^move [1-4]$/.test(decision.action)) {
        moveSlot = Number(decision.action.split(' ')[1]);

        const move = active.move_data[moveSlot - 1];

        assert.equal(
            decision.chosen.name,
            move.move
        );

        expectedPP = move.pp;
    }

    return {
        schema_version: 1,
        mode: 'session_read_only',
        decided_at: new Date().toISOString(),
        session: structuredClone(session),
        decision,
        expected_pp: expectedPP,
        move_slot: moveSlot,
        assumptions: [
            'pp_from_initial_team',
            'party_order_from_session',
            'status_and_boosts_unknown',
            'weather_and_field_unknown',
            'item_consumption_unknown',
            'trapping_unknown',
            'enemy_hp_approximate',
            'agent_inference_not_persistent',
            'initial_turn_only'
        ],
        execution_authorized: false
    };
}

async function main() {
    const sessionPath = path.join(
        LIVE, 'battle_session.json'
    );

    const output = path.join(
        LIVE, 'session_decision.json'
    );

    const teamData = readJSON(
        path.join(ROOT, 'data/dolphin/team_ai_input.json')
    );

    const session = readJSON(sessionPath);

    assert.ok(
        !fs.existsSync(output),
        'Decision already exists'
    );

    console.log('=== REQUEST VALIDATION ===');

    const request = buildRequest(session, teamData);

    console.table(
        request.side.pokemon.map(p => ({
            slot: p.slot,
            species: p.details,
            hp: p.condition,
            active: p.active
        }))
    );

    console.table(request.active[0].moves);

    const tests = [
        s => { s.execution_authorized = true; },
        s => { s.observation_count = 2; },
        s => { s.history.push({type: 'action'}); },
        s => { s.active = 'Unknown'; },
        s => { s.enemy.species = null; },
        s => { s.enemy.hp_percent = 50; },
        s => { s.party[s.active].current_hp = 0; },
        s => { s.party[s.active].max_hp = 999; },
        s => { s.party[s.active].hp_source = 'assumed_initial'; },
        s => { s.party[s.active].status = 'par'; }
    ];

    for (const mutate of tests) {
        const invalid = structuredClone(session);
        mutate(invalid);

        assert.throws(
            () => buildRequest(invalid, teamData)
        );
    }

    console.log('Negative tests:', tests.length + '/' + tests.length);

    const result = await evaluateSession(
        session, teamData
    );

    // Reject if the session changed during evaluation.
    assert.deepEqual(
        readJSON(sessionPath),
        session
    );

    const temporary = output + '.tmp';

    fs.writeFileSync(
        temporary,
        JSON.stringify(result, null, 2),
        {encoding: 'utf8', flag: 'wx'}
    );

    try {
        // Exclusive creation; never overwrite a decision.
        fs.copyFileSync(
            temporary,
            output,
            fs.constants.COPYFILE_EXCL
        );
    } finally {
        fs.unlinkSync(temporary);
    }

    console.log('\n=== AI CANDIDATES ===');

    console.table(
        result.decision.candidates.map(c => ({
            action: c.action,
            name: c.name,
            score: Number(c.score.toFixed(5))
        }))
    );

    console.log('\n=== SUMMARY ===');
    console.log('Own:', session.active);
    console.log('Enemy:', session.enemy.species);
    console.log('Approved:', result.decision.approved);
    console.log('Action:', result.decision.action);
    console.log('Chosen:', result.decision.chosen.name);
    console.log('Expected PP:', result.expected_pp);
    console.log('Decision time ms:', result.decision.elapsedMs);
    console.log('Decision saved: YES');
    console.log('Controller operations: 0');
    console.log('Execution authorized: False');
    console.log('STEP 247-T-5C-4: ALL TESTS PASS');
}

module.exports = {
    buildRequest,
    evaluateSession
};

if (require.main === module) {
    main().catch(error => {
        console.error(error);
        process.exitCode = 1;
    });
}