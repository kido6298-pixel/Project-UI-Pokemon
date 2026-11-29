const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const {
    StrategicAgentDolphin
} = require('../src/agents/strategic_agent_dolphin');

const { decideSafely } = require('./decision_guard');
const { getActions } = require('../src/actions');

const ROOT = path.resolve(__dirname, '..');
const LIVE = path.join(ROOT, 'data/dolphin/live');

const ORDER = [
    'Garchomp',
    'Bronzong',
    'Tyranitar'
];

const MOVES = [
    ['Gyro Ball', 8],
    ['Earthquake', 16],
    ['Hypnosis', 32],
    ['Explosion', 5]
];

const HP_SCENARIOS = [1, 5, 10, 15];

function validateSession(s) {
    assert.equal(s.schema_version, 1);
    assert.equal(s.mode, 'continuation_read_only');
    assert.equal(s.execution_authorized, false);
    assert.equal(s.ready_for_ai, false);
    assert.equal(s.forced_switch, false);
    assert.equal(s.active, 'Bronzong');
    assert.equal(s.observation_count, 3);

    assert.equal(s.previous_action.action, 'switch 2');
    assert.equal(s.previous_action.name, 'Bronzong');
    assert.equal(
        s.previous_action.ledger_state,
        'CONFIRM_SUBMITTED'
    );
    assert.equal(s.previous_action.switch_verified, true);

    assert.deepEqual(Object.keys(s.party), ORDER);
    assert.deepEqual(s.available_slots, [3]);

    const expected = [
        [0, 184, true, 'fnt'],
        [174, 174, false, null],
        [207, 207, false, null]
    ];

    ORDER.forEach((species, i) => {
        const p = s.party[species];
        const [hp, max, fainted, status] = expected[i];

        assert.equal(p.slot, i + 1);
        assert.equal(p.current_hp, hp);
        assert.equal(p.max_hp, max);
        assert.equal(p.fainted, fainted);
        assert.equal(p.status, status);
    });

    assert.equal(
        s.party.Bronzong.hp_source,
        'observed_battle_command'
    );

    assert.equal(s.enemy.species, 'Garchomp');
    assert.equal(s.enemy.currently_observed, true);
    assert.equal(s.enemy.hp_percent, null);
    assert.equal(s.enemy.hp_color, 'red');
    assert.deepEqual(s.enemy.hp_range, [0, 15]);

    assert.equal(
        s.enemy.hp_extension.exact_hp_verified,
        false
    );

    assert.equal(s.history.length, 5);

    assert.equal(
        s.history[3].type,
        'switch_confirmed'
    );

    assert.equal(
        s.history[3].decision_id,
        s.previous_decision_id
    );

    assert.equal(s.history[4].type, 'observation');
    assert.equal(s.history[4].active, s.active);
    assert.equal(s.history[4].current_hp, 174);
    assert.deepEqual(s.history[4].enemy, s.enemy);
}

function buildRequest(session, team) {
    validateSession(session);

    assert.equal(team.generation, 4);
    assert.equal(team.format, 'singles_6_to_3');

    const roster = team.team_preview_request.side.pokemon;

    const party = ORDER.map((species, i) => {
        const matches = roster.filter(
            p => p.details.split(',')[0] === species
        );

        assert.equal(matches.length, 1);

        const p = structuredClone(matches[0]);
        const member = session.party[species];

        assert.equal(
            Number(p.condition.split('/')[1]),
            member.max_hp
        );

        p.slot = i + 1;
        p.active = species === session.active;

        p.condition = member.fainted
            ? '0 fnt'
            : `${member.current_hp}/${member.max_hp}`;

        return p;
    });

    const active = party.find(p => p.active);

    assert.equal(active.move_data.length, 4);

    MOVES.forEach(([name, pp], i) => {
        const move = active.move_data[i];

        assert.equal(move.move, name);
        assert.equal(move.pp, pp);
        assert.equal(move.maxpp, pp);
        assert.equal(move.disabled, false);
    });

    const request = {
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

    assert.deepEqual(getActions(request), [
        'move 1',
        'move 2',
        'move 3',
        'move 4',
        'switch 3'
    ]);

    return request;
}

async function evaluate(session, team, hp) {
    assert(HP_SCENARIOS.includes(hp));

    const request = buildRequest(session, team);

    const agent = new StrategicAgentDolphin(
        'p1', () => 0.5
    );

    const active = request.side.pokemon.find(
        p => p.active
    );

    const nickname = active.ident
        .split(': ').slice(1).join(': ');

    // Reconstruct current board only.
    // Do not invent previous attacks or damage events.

    agent.observe(
        `|switch|p1a: ${nickname}|${active.details}|${active.condition}`
    );

    agent.observe(
        `|switch|p2a: Opponent|Garchomp, L50|${hp}/100`
    );

    // Synthetic evaluation turn, not actual battle turn.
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

    assert.notEqual(decision.action, 'switch 1');
    assert.notEqual(decision.action, 'switch 2');

    if (decision.action.startsWith('move ')) {
        const slot = Number(decision.action.split(' ')[1]);

        assert.equal(
            decision.chosen.name,
            MOVES[slot - 1][0]
        );
    } else {
        assert.equal(decision.action, 'switch 3');
        assert.equal(decision.chosen.name, 'Tyranitar');
    }

    return {
        assumed_enemy_hp: hp,
        decision,
        evaluations: agent.searchEvaluations,
        execution_authorized: false
    };
}

async function main() {
    console.log('=== STEP 247-T-5C-43 ===');

    const sessionPath = path.join(
        LIVE, 'continuation_session.json'
    );

    const output = path.join(
        LIVE, 'continuation_decision.json'
    );

    assert(!fs.existsSync(output));

    const original = fs.readFileSync(sessionPath);
    const session = JSON.parse(original);

    const team = JSON.parse(fs.readFileSync(
        path.join(ROOT, 'data/dolphin/team_ai_input.json'),
        'utf8'
    ));

    const request = buildRequest(session, team);

    console.log('\n=== LEGAL ACTIONS ===');
    console.log(getActions(request));

    console.table(request.side.pokemon.map(p => ({
        slot: p.slot,
        species: p.details,
        condition: p.condition,
        active: p.active
    })));

    console.log('\n=== NEGATIVE TESTS ===');

    const tests = [
        s => { s.execution_authorized = true; },
        s => { s.active = 'Garchomp'; },
        s => { s.forced_switch = true; },
        s => { s.party.Garchomp.current_hp = 1; },
        s => { s.party.Garchomp.fainted = false; },
        s => { s.party.Bronzong.current_hp = 0; },
        s => { s.party.Tyranitar.slot = 1; },
        s => { s.enemy.hp_percent = 5; },
        s => { s.enemy.hp_color = 'green'; },
        s => { s.enemy.currently_observed = false; },
        s => { s.enemy.hp_range = [0, 100]; },
        s => { s.previous_action.switch_verified = false; },
        s => { s.previous_action.ledger_state = 'UNCERTAIN'; },
        s => { s.history.pop(); }
    ];

    tests.forEach((mutate, i) => {
        const invalid = structuredClone(session);
        mutate(invalid);

        assert.throws(
            () => buildRequest(invalid, team)
        );

        console.log('Negative', i + 1, 'PASS');
    });

    console.log('\n=== HP SCENARIO EVALUATION ===');

    const scenarios = [];

    for (const hp of HP_SCENARIOS) {
        const result = await evaluate(session, team, hp);
        scenarios.push(result);

        console.log('\nEnemy assumed HP:', hp + '%');

        console.table(
            result.decision.candidates.map(c => ({
                action: c.action,
                name: c.name,
                score: Number(c.score.toFixed(6))
            }))
        );

        console.log(
            'Chosen:',
            result.decision.action,
            result.decision.chosen.name
        );
    }

    console.log('\n=== DETERMINISM TEST ===');

    const repeated = await evaluate(session, team, 5);
    const baseline = scenarios[1];

    assert.equal(
        repeated.decision.action,
        baseline.decision.action
    );

    assert.equal(
        repeated.decision.chosen.score,
        baseline.decision.chosen.score
    );

    console.log('Determinism: PASS');

    const actions = [...new Set(
        scenarios.map(s => s.decision.action)
    )];

    const unanimous = actions.length === 1;
    const selected = unanimous
        ? scenarios[0].decision.chosen
        : null;

    const moveSlot = selected?.action.startsWith('move ')
        ? Number(selected.action.split(' ')[1])
        : null;

    const result = {
        schema_version: 1,
        mode: 'continuation_read_only',
        decided_at: new Date().toISOString(),
        previous_decision_id: session.previous_decision_id,
        session,
        scenarios,
        unanimous,
        decision: {
            approved: unanimous,
            action: unanimous ? actions[0] : null,
            chosen: selected,
            executionAuthorized: false
        },
        move_slot: moveSlot,
        expected_pp: moveSlot
            ? MOVES[moveSlot - 1][1]
            : null,
        assumptions: [
            'enemy_hp_scenarios_not_observed_values',
            'pp_from_initial_team_with_archived_diagnostic',
            'status_and_boosts_unknown',
            'item_consumption_unknown',
            'weather_and_field_unknown',
            'trapping_unknown',
            'synthetic_turn_number',
            'agent_inference_not_persistent',
            'status_moves_not_evaluated',
            'live_reverification_required'
        ],
        ready_for_execution: false,
        execution_authorized: false
    };

    assert(
        fs.readFileSync(sessionPath).equals(original)
    );

    fs.writeFileSync(
        output,
        JSON.stringify(result, null, 2),
        {flag: 'wx'}
    );

    console.log('\n=== SUMMARY ===');
    console.log('Negative tests:', tests.length, '/', tests.length);
    console.log('HP scenarios:', scenarios.length);
    console.log('Selected actions:', actions);
    console.log('Unanimous:', unanimous);
    console.log('Chosen:', selected);
    console.log('Expected PP:', result.expected_pp);
    console.log('Enemy exact HP: UNKNOWN');
    console.log('Determinism: PASS');
    console.log('Decision saved:', output);
    console.log('Session modified: NO');
    console.log('Ledger modified: NO');
    console.log('Controller operations: 0');
    console.log('Ready for execution: False');
    console.log('Execution authorized: False');
    console.log('STEP 247-T-5C-43: COMPLETE');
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