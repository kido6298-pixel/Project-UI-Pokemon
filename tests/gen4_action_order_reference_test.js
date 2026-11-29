'use strict';

const assert=require('node:assert/strict');
const {Battle}=require('pokemon-showdown');

const {
    predictGen4ActionOrder
}=require('../src/gen4_action_order');

const scenarios=[
    {name:'Normal faster',as:150,ds:50},
    {name:'Normal slower',as:50,ds:150},
    {name:'Speed tie',as:100,ds:100},
    {name:'Trick Room',as:150,ds:50,tr:true},
    {name:'Priority',as:50,ds:150,am:'Quick Attack'},
    {name:'Stall',as:150,ds:50,aa:'Stall'},
    {name:'Stall Trick Room',as:50,ds:150,
     aa:'Stall',tr:true},
    {name:'Lagging Tail',as:150,ds:50,
     ai:'Lagging Tail'},
    {name:'Full Incense',as:150,ds:50,
     ai:'Full Incense'},
    {name:'Lagging Tail Trick Room',as:50,ds:150,
     ai:'Lagging Tail',tr:true},
    {name:'Lagging Tail priority',as:50,ds:150,
     ai:'Lagging Tail',am:'Quick Attack'},
    {name:'Stall versus Lagging Tail',as:50,ds:150,
     aa:'Stall',di:'Lagging Tail'},
    {name:'Stall negative priority',as:150,ds:50,
     aa:'Stall',am:'Vital Throw',dm:'Vital Throw'},
    {name:'Both Stall',as:150,ds:50,
     aa:'Stall',da:'Stall'},
    {name:'Both Lagging Tail',as:150,ds:50,
     ai:'Lagging Tail',di:'Lagging Tail'},
    {name:'Both Lagging Tail Trick Room',as:150,ds:50,
     ai:'Lagging Tail',di:'Lagging Tail',tr:true},
    {name:'Quick Claw slower',as:50,ds:150,
     ai:'Quick Claw'},
    {name:'Quick Claw Trick Room',as:150,ds:50,
     ai:'Quick Claw',tr:true},
    {name:'Quick Claw versus priority',as:150,ds:50,
     ai:'Quick Claw',dm:'Quick Attack'},
    {name:'Both Quick Claw',as:50,ds:150,
     ai:'Quick Claw',di:'Quick Claw'},
    {name:'Quick Claw and Stall',as:50,ds:150,
     ai:'Quick Claw',aa:'Stall'},
    {name:'Custap low HP',as:50,ds:150,
     ai:'Custap Berry',lowHP:true},
    {name:'Custap full HP',as:50,ds:150,
     ai:'Custap Berry'},
    {name:'Custap Trick Room',as:150,ds:50,
     ai:'Custap Berry',lowHP:true,tr:true},
    {name:'Custap versus priority',as:150,ds:50,
     ai:'Custap Berry',lowHP:true,dm:'Quick Attack'},
    {name:'Custap versus Quick Claw',as:50,ds:150,
     ai:'Custap Berry',di:'Quick Claw',lowHP:true}
];

function simulate(s,index){
    const battle=new Battle({
        formatid:'gen4customgame',
        seed:[1,2,index+1,4]
    });

    try{
        battle.setPlayer('p1',{
            name:'Own',
            team:[{
                species:'Snorlax',
                ability:s.aa || 'Immunity',
                item:s.ai || '',
                moves:[s.am || 'Tackle'],
                nature:'Hardy',
                level:50
            }]
        });

        battle.setPlayer('p2',{
            name:'Enemy',
            team:[{
                species:'Snorlax',
                ability:s.da || 'Immunity',
                item:s.di || '',
                moves:[s.dm || 'Tackle'],
                nature:'Hardy',
                level:50
            }]
        });

        const a=battle.sides[0].active[0];
        const d=battle.sides[1].active[0];

        a.storedStats.spe=s.as;
        d.storedStats.spe=s.ds;

        if(s.lowHP){
            a.hp=Math.floor(a.maxhp/4);
        }

        if(s.tr){
            battle.field.addPseudoWeather(
                'trickroom',
                a,
                battle.dex.moves.get('trickroom')
            );
            assert.ok(
                battle.field.pseudoWeather.trickroom,
                'Trick Room setup failed'
            );
        }

        const orderInput={
            attacker:{
                speed:a.getStat('spe'),
                priority:battle.dex.moves.get(
                    s.am || 'Tackle'
                ).priority,
                item:s.ai,
                ability:s.aa
            },
            defender:{
                speed:d.getStat('spe'),
                priority:battle.dex.moves.get(
                    s.dm || 'Tackle'
                ).priority,
                item:s.di,
                ability:s.da
            },
            trickRoom:!!s.tr
        };

        const prediction=predictGen4ActionOrder(
            orderInput
        );

        const start=battle.log.length;

        battle.makeChoices('move 1','move 1');

        const logs=battle.log.slice(start);

        const moves=logs.filter(
            line=>line.startsWith('|move|')
        );

        assert.ok(moves.length>=1,'No move log');

        const first=moves[0].startsWith('|move|p1a:');

        const activations=logs.filter(line=>
            /Quick Claw|Custap Berry/i.test(line)
        );

        function activationState(side,item){
            if(!['Quick Claw','Custap Berry'].includes(item)){
                return undefined;
            }

            const prefix='|-activate|'+side+'a:';

            const active=logs.some(line=>
                line.startsWith(prefix) &&
                line.includes('|item: '+item)
            );

            if(active){
                return 'active';
            }

            // Missing activation logs are not sufficient
            // when the Pokemon never executed its move.
            const executed=moves.some(line=>
                line.startsWith('|move|'+side+'a:')
            );

            return executed ? 'inactive' : 'unknown';
        }

        const observedInput=structuredClone(orderInput);

        observedInput.attacker.activation=
            activationState('p1',s.ai);

        observedInput.defender.activation=
            activationState('p2',s.di);

        const observedPrediction=
            predictGen4ActionOrder(observedInput);

        return {
            first,
            prediction,
            observedPrediction,
            observedInput,
            activations
        };

    }finally{
        battle.destroy();
    }
}

let checked=0;
let deterministicChecks=0;
let observedChecks=0;
let observedMismatches=0;
let observedDeferred=0;
let observedTies=0;
let activeChecks=0;
const observedErrors=[];
let mismatches=0;

for(const scenario of scenarios){
    const randomCase=
        scenario.name.includes('Quick Claw') ||
        scenario.name.includes('tie');

    const runs=randomCase ? 100 : 10;

    let first=0;
    let activationCount=0;
    let scenarioMismatch=0;
    const activationExamples=new Set();

    for(let i=0;i<runs;i++){
        const r=simulate(scenario,i);

        checked++;

        if(r.first){
            first++;
        }

        if(r.activations.length){
            activationCount++;

            for(const line of r.activations){
                activationExamples.add(line);
            }
        }

        const op=r.observedPrediction.firstChance;

        if(op===0 || op===1){
            observedChecks++;

            if(
                r.observedInput.attacker.activation==='active' ||
                r.observedInput.defender.activation==='active'
            ){
                activeChecks++;
            }

            if(Number(r.first)!==op){
                observedMismatches++;

                if(observedErrors.length<20){
                    observedErrors.push({
                        scenario:scenario.name,
                        input:r.observedInput,
                        prediction:r.observedPrediction,
                        actualFirst:r.first,
                        activations:r.activations
                    });
                }
            }
        }else if(op===0.5){
            observedTies++;
        }else{
            observedDeferred++;
        }

        const p=r.prediction.firstChance;

        if(p===0 || p===1){
            deterministicChecks++;

            if(Number(r.first)!==p){
                mismatches++;
                scenarioMismatch++;
            }
        }
    }

    console.log(JSON.stringify({
        name:scenario.name,
        runs,
        first,
        second:runs-first,
        activationCount,
        mismatches:scenarioMismatch,
        activationExamples:[...activationExamples].slice(0,4)
    }));
}

console.log('Scenarios:',scenarios.length);
console.log('Simulated battles:',checked);
console.log('Deterministic checks:',deterministicChecks);
console.log('Mismatch count:',mismatches);

console.log('=== OBSERVED ACTIVATION COMPARISON ===');
console.log('Deterministic checks:',observedChecks);
console.log('Active item checks:',activeChecks);
console.log('Speed ties:',observedTies);
console.log('Deferred cases:',observedDeferred);
console.log('Mismatch count:',observedMismatches);

if(observedErrors.length){
    console.log(JSON.stringify(observedErrors,null,2));
}

assert.equal(
    observedChecks+observedTies+observedDeferred,
    checked
);

assert.ok(activeChecks>0,'No active item comparisons');
assert.equal(mismatches,0);
assert.equal(observedMismatches,0);

console.log('GEN4 ACTION ORDER REFERENCE: PASS');
