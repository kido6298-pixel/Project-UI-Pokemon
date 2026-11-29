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


function verifiedStatus(member) {
    const status = member.status;
    const verified = member.status_verified;

    if (verified === true) {
        assert.equal(status, 'brn');
        return status;
    }

    assert(
        status === undefined ||
        status === null ||
        status === 'unknown',
        'Unverified or unsupported status'
    );

    return '';
}

function validateSession(s) {
    assert.equal(s.schema_version, 1);
    assert.equal(s.mode, 'next_turn_read_only');
    assert.equal(s.execution_authorized, false);
    assert.equal(s.ready_for_ai, false);
    assert.equal(s.forced_switch, false);

    assert(Number.isInteger(s.observation_count));
    assert(s.observation_count > 0);

    assert.equal(
        s.previous_action.ledger_state,
        'RECONCILED'
    );

    const members = Object.entries(s.party)
        .sort((a,b) => a[1].slot - b[1].slot);

    assert.equal(members.length, 3);
    assert.deepEqual(
        members.map(([,p]) => p.slot),
        [1,2,3]
    );

    for (const [species,p] of members) {
        assert(species.length > 0);
        assert(Number.isInteger(p.current_hp));
        assert(Number.isInteger(p.max_hp));
        assert(p.max_hp > 0);
        assert(p.current_hp >= 0);
        assert(p.current_hp <= p.max_hp);
        assert.equal(p.fainted, p.current_hp === 0);

        if (p.fainted) {
            assert.equal(p.status, 'fnt');
        } else {
            verifiedStatus(p);
        }
    }

    const active = s.party[s.active];

    assert(active);
    assert.equal(active.fainted, false);
    assert(active.current_hp > 0);

    const available = members
        .filter(([name,p]) =>
            name !== s.active && !p.fainted
        )
        .map(([,p]) => p.slot);

    assert.deepEqual(s.available_slots, available);

    assert.equal(s.enemy.currently_observed, true);
    verifiedStatus(s.enemy);
    assert(/^[A-Za-z][A-Za-z0-9 -]*$/.test(
        s.enemy.species
    ));

    assert(Number.isFinite(s.enemy.hp_percent));
    assert(s.enemy.hp_percent > 0);
    assert(s.enemy.hp_percent <= 100);

    assert(Array.isArray(s.history));
    assert(s.history.length > 0);

    const last = s.history.at(-1);

    assert.equal(last.type, 'observation');
    assert.equal(last.active, s.active);
    assert.equal(last.current_hp, active.current_hp);
    assert.deepEqual(last.enemy, s.enemy);

    const pp = s.pp_state[s.active];

    assert.equal(pp.current_pp_verified, true);
    assert.equal(Object.keys(pp.moves).length, 4);
    assert.deepEqual(last.moves, pp.moves);

    assert.deepEqual(
        Object.values(pp.moves)
            .map(m => m.slot)
            .sort((a,b) => a-b),
        [1,2,3,4]
    );

    for (const m of Object.values(pp.moves)) {
        assert.equal(m.observed, true);
        assert(Number.isInteger(m.current_pp));
        assert(Number.isInteger(m.max_pp));
        assert(m.max_pp > 0 && m.max_pp <= 64);
        assert(m.current_pp >= 0);
        assert(m.current_pp <= m.max_pp);
    }

    return members;
}

function buildRequest(session, team) {
    const members = validateSession(session);

    assert.equal(team.generation, 4);
    assert.equal(team.format, 'singles_6_to_3');

    const roster = team.team_preview_request.side.pokemon;

    const party = members.map(([species,member]) => {
        const matches = roster.filter(
            p => p.details.split(',')[0] === species
        );

        assert.equal(matches.length, 1);

        const p = structuredClone(matches[0]);

        assert.equal(
            Number(p.condition.split('/')[1]),
            member.max_hp
        );

        p.slot = member.slot;
        p.active = species === session.active;

        p.condition = member.fainted
            ? '0 fnt'
            : `${member.current_hp}/${member.max_hp}` + (verifiedStatus(member) ? ' ' + verifiedStatus(member) : '');

        const observed = session.pp_state[species];

        if (observed?.current_pp_verified === true) {
            assert.equal(p.move_data.length, 4);

            p.move_data.forEach((move,i) => {
                const m = observed.moves[move.move];

                assert(m);
                assert.equal(m.slot, i+1);
                assert.equal(m.max_pp, move.maxpp);
                assert.equal(m.observed, true);
                assert(Number.isInteger(m.current_pp));
                assert(m.current_pp >= 0);
                assert(m.current_pp <= m.max_pp);

                move.pp = m.current_pp;
                move.disabled = m.current_pp === 0;
            });
        }

        return p;
    });

    const active = party.find(p => p.active);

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

    const expected = [
        ...active.move_data.flatMap((m,i) =>
            m.pp > 0 && !m.disabled
                ? [`move ${i+1}`]
                : []
        ),
        ...session.available_slots.map(
            slot => `switch ${slot}`
        )
    ];

    assert.deepEqual(getActions(request), expected);
    assert(expected.length > 0);

    return request;
}

async function evaluate(session,team) {
    const request = buildRequest(session,team);

    const agent = new StrategicAgentDolphin(
        'p1', () => 0.5
    );

    const active = request.side.pokemon.find(
        p => p.active
    );

    const nickname = active.ident
        .split(': ').slice(1).join(': ');

    const hp = Math.max(
        1,Math.round(session.enemy.hp_percent)
    );

    agent.observe(
        `|switch|p1a: ${nickname}|${active.details}|${active.condition}`
    );

    agent.observe(
        `|switch|p2a: Opponent|${session.enemy.species}, L50|${hp}/100${verifiedStatus(session.enemy) ? ' ' + verifiedStatus(session.enemy) : ''}`
    );

    agent.observe('|turn|1');

    assert.equal(
        agent.state.pokemon.p2.Opponent.status,
        verifiedStatus(session.enemy) || null
    );

    assert.equal(
        agent.state.pokemon.p1[nickname].status,
        verifiedStatus(session.party[session.active]) || null
    );

    assert.equal(agent.inferenceErrors, 0);

    const decision = await decideSafely(
        agent,request
    );

    assert.equal(
        decision.approved,true,decision.reason
    );

    assert.equal(decision.executionAuthorized,false);
    assert.equal(agent.posteriorUses,0);
    assert(getActions(request).includes(decision.action));

    const [type,index] = decision.action.split(' ');
    const slot = Number(index);

    if (type === 'move') {
        const move = active.move_data[slot-1];

        assert(move);
        assert(move.pp > 0);
        assert.equal(move.disabled,false);
        assert.equal(decision.chosen.name,move.move);

    } else {
        assert.equal(type,'switch');
        assert(session.available_slots.includes(slot));

        const member = request.side.pokemon[slot-1];

        assert.equal(
            decision.chosen.name,
            member.details.split(',')[0]
        );
    }

    return {
        decision,
        evaluations: agent.searchEvaluations,
        execution_authorized:false
    };
}

async function main() {
    console.log('=== STEP 247-T-5C-64 ===');

    const sessionPath = path.join(
        LIVE,'next_turn_session.json'
    );

    const output = path.join(
        LIVE,'next_turn_decision.json'
    );

    const ledgerPath = path.join(
        LIVE,'action_ledger.db'
    );

    assert(!fs.existsSync(output));

    const original = fs.readFileSync(sessionPath);
    const ledgerOriginal = fs.readFileSync(ledgerPath);

    const session = JSON.parse(original);

    const team = JSON.parse(fs.readFileSync(
        path.join(ROOT,'data/dolphin/team_ai_input.json'),
        'utf8'
    ));

    const request = buildRequest(session,team);

    console.log('\n=== OBSERVED PP ===');

    console.table(
        request.active[0].moves.map((m,i) => ({
            slot:i+1,
            move:m.move,
            pp:m.pp,
            maxpp:m.maxpp,
            disabled:m.disabled
        }))
    );

    console.log('Legal actions:',getActions(request));

    console.log('\n=== NEGATIVE TESTS ===');

    const tests = [
        s => {s.execution_authorized = true;},
        s => {s.ready_for_ai = true;},
        s => {s.forced_switch = true;},
        s => {s.active = 'Garchomp';},
        s => {s.party.Garchomp.fainted = false;},
        s => {s.party.Bronzong.current_hp = 0;},
        s => {s.party.Tyranitar.slot = 1;},
        s => {s.enemy.currently_observed = false;},
        s => {s.enemy.hp_percent = null;},
        s => {s.enemy.hp_percent = 101;},
        s => {s.available_slots = [1,3];},
        s => {s.previous_action.ledger_state = 'UNCERTAIN';},
        s => {s.pp_state[s.active].current_pp_verified = false;},
        s => {s.pp_state[s.active].moves.Earthquake.current_pp = 17;},
        s => {s.pp_state[s.active].moves.Earthquake.observed = false;},
        s => {s.pp_state[s.active].moves.Earthquake.slot = 1;},
        s => {s.history.pop();}
    ];

    tests.forEach((mutate,i) => {
        const invalid = structuredClone(session);
        mutate(invalid);

        assert.throws(
            () => buildRequest(invalid,team)
        );

        console.log('Negative',i+1,'PASS');
    });

    console.log('\n=== ZERO PP TEST ===');

    const depleted = structuredClone(session);

    depleted.pp_state[depleted.active]
        .moves.Earthquake.current_pp = 0;

    depleted.history.at(-1).moves =
        structuredClone(
            depleted.pp_state[depleted.active].moves
        );

    const depletedRequest = buildRequest(
        depleted,team
    );

    assert.equal(
        depletedRequest.active[0].moves[1].disabled,
        true
    );

    assert(!getActions(depletedRequest).includes(
        'move 2'
    ));

    console.log('Zero PP exclusion: PASS');

    console.log('\n=== AI EVALUATION ===');

    const first = await evaluate(session,team);
    const second = await evaluate(session,team);

    assert.equal(
        first.decision.action,
        second.decision.action
    );

    assert.equal(
        first.decision.chosen.score,
        second.decision.chosen.score
    );

    console.table(
        first.decision.candidates.map(c => ({
            action:c.action,
            name:c.name,
            score:Number(c.score.toFixed(6))
        }))
    );

    const selected = first.decision.chosen;

    const moveSlot = selected.action.startsWith('move ')
        ? Number(selected.action.split(' ')[1])
        : null;

    const result = {
        schema_version:1,
        mode:'next_turn_read_only',
        decided_at:new Date().toISOString(),
        previous_decision_id:session.previous_decision_id,
        session,
        decision:first.decision,
        evaluations:first.evaluations,
        move_slot:moveSlot,
        expected_pp:moveSlot
            ? request.active[0].moves[moveSlot-1].pp
            : null,
        expected_max_pp:moveSlot
            ? request.active[0].moves[moveSlot-1].maxpp
            : null,
        assumptions:[
            'enemy_hp_from_observed_bar',
            'enemy_level_assumed_50',
            'active_pp_from_observation',
            'unobserved_reserve_pp_from_initial_team',
            'status_and_boosts_unknown',
            'item_consumption_unknown',
            'weather_and_field_unknown',
            'trapping_unknown',
            'synthetic_turn_number',
            'agent_inference_not_persistent',
            'status_moves_not_evaluated',
            'live_reverification_required'
        ],
        ready_for_execution:false,
        execution_authorized:false
    };

    assert(fs.readFileSync(sessionPath).equals(original));
    assert(fs.readFileSync(ledgerPath).equals(ledgerOriginal));

    fs.writeFileSync(
        output,
        JSON.stringify(result,null,2),
        {flag:'wx'}
    );

    console.log('\n=== SUMMARY ===');
    console.log('Active:',session.active);
    console.log('Enemy:',session.enemy.species);
    console.log('Negative tests:',tests.length,'/',tests.length);
    console.log('Zero PP exclusion: PASS');
    console.log('Determinism: PASS');
    console.log('Chosen:',selected);
    console.log('Expected PP:',result.expected_pp);
    console.log('Expected max PP:',result.expected_max_pp);
    console.log('Decision saved:',output);
    console.log('Session modified: NO');
    console.log('Ledger modified: NO');
    console.log('Controller operations: 0');
    console.log('Execution authorized: False');
    console.log('STEP 247-T-5C-64: ALL TESTS PASS');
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