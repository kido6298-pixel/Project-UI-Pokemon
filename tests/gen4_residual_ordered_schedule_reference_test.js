"use strict";

const assert=require("node:assert/strict");
const {Battle}=require("pokemon-showdown");

const {
    evaluateHandlerOrderedResidualSchedule
}=require("../src/gen4_residual_scheduler");

const {
    createHeldItemResidualEvents,
    resolveHeldItemResidualEvent
}=require("../src/gen4_residual_item_event");

const {
    createStatusResidualEvents,
    resolveStatusResidualEvent
}=require("../src/gen4_residual_status_event");

const SIDES=["own","enemy"];

const counts={
    battles:0,
    matched:0,
    mismatches:0,
    errors:0,
    terminal:0,
    replacement:0,
    tied:0,
    trickRoom:0,
    orderMatches:0,
    probabilityChecks:0,
    immutable:0,
    branches:0,
    deterministic:0
};

const failures=[];

const scenarios=[
    {name:"own_faster"},
    {name:"enemy_faster",reverse:true},
    {name:"equal_speed",tie:true},
    {name:"trick_room",trickRoom:true},
    {name:"equal_trick_room",tie:true,trickRoom:true},
    {name:"paralysis",ownStatus:"par"},
    {name:"choice_scarf",ownItem:"choicescarf",reverse:true},
    {name:"speed_plus_two",ownBoost:2,reverse:true},
    {name:"speed_minus_two",ownBoost:-2},
    {name:"own_lethal",ownHP:10,ownItem:""},
    {name:"enemy_lethal",enemyHP:10,enemyItem:"",reverse:true},
    {name:"both_lethal_own_first",ownHP:10,enemyHP:10,ownItem:"",enemyItem:""},
    {name:"both_lethal_enemy_first",ownHP:10,enemyHP:10,ownItem:"",enemyItem:"",reverse:true},
    {name:"both_lethal_tie",ownHP:10,enemyHP:10,ownItem:"",enemyItem:"",tie:true},
    {name:"both_lethal_trick_room",ownHP:10,enemyHP:10,ownItem:"",enemyItem:"",trickRoom:true},
    {name:"own_reserve",ownHP:10,ownItem:"",ownBench:1},
    {name:"enemy_reserve",enemyHP:10,enemyItem:"",enemyBench:1,reverse:true},
    {name:"both_reserves",ownHP:10,enemyHP:10,ownItem:"",enemyItem:"",ownBench:1,enemyBench:1},
    {name:"poison",ownStatus:"psn",enemyStatus:"psn"},
    {name:"toxic",ownStatus:"tox",enemyStatus:"tox",toxicStage:3},
    {name:"recovery_prevents_faint",ownHP:15},
    {name:"recovery_insufficient",ownHP:5},
    {name:"full_hp",ownHP:154,enemyHP:154},
    {name:"no_status",ownStatus:"",enemyStatus:""}
];

function team(speedIV,bench) {
    const set={
        species:"Blastoise",
        ability:"Torrent",
        item:"",
        nature:"Hardy",
        level:50,
        moves:["Splash"],
        evs:{hp:0,atk:0,def:0,spa:0,spd:0,spe:0},
        ivs:{hp:31,atk:31,def:31,spa:31,spd:31,spe:speedIV}
    };

    return Array.from(
        {length:bench+1},
        ()=>structuredClone(set)
    );
}

function snapshot(p,side) {
    return {
        species:p.species.name,
        memberId:side+"-1",
        currentHP:p.hp,
        maxHP:p.maxhp,
        baseMaxHP:p.baseMaxhp,
        types:p.getTypes(),
        ability:p.ability,
        item:p.item,
        status:p.status==="fnt"?"":p.status,
        toxicCounter:p.status==="tox"
            ? (p.statusState.stage||0):0,
        abilitySuppressed:false,
        itemSuppressed:false,
        embargo:false,
        active:true,
        activeTurns:p.activeTurns,
        fainted:p.hp===0,
        volatiles:{}
    };
}

function install(p,hp,item,status,boost,toxicStage) {
    p.hp=hp;
    p.item=item;
    p.itemState={id:item,target:p};
    p.status=status;
    p.statusState={
        id:status,
        target:p,
        stage:status==="tox"?toxicStage:0
    };
    p.boosts.spe=boost;
    p.updateSpeed();
}

function classify(own,enemy,ownBench,enemyBench) {
    const ownOut=own.hp===0&&ownBench===0;
    const enemyOut=enemy.hp===0&&enemyBench===0;

    if(ownOut&&enemyOut)return "draw";
    if(ownOut)return "loss";
    if(enemyOut)return "win";
    return "ongoing";
}

function buildEvents(state) {
    const events=[];
    const resolvers=new Map();

    const groups=[
        [
            createHeldItemResidualEvents(SIDES),
            resolveHeldItemResidualEvent,
            p=>p.item==="leftovers"
        ],
        [
            createStatusResidualEvents(SIDES),
            resolveStatusResidualEvent,
            p=>["brn","psn","tox"].includes(p.status)
        ]
    ];

    for(const [entries,resolver,active] of groups) {
        for(const event of entries) {
            if(!active(state[event.side]))continue;

            events.push({
                event,
                priority:0,
                effectOrder:0
            });

            resolvers.set(event.id,resolver);
        }
    }

    return {
        events,
        resolve(args) {
            return resolvers.get(args.event.id)(args);
        }
    };
}

function run(s,index) {
    const ownBench=s.ownBench??0;
    const enemyBench=s.enemyBench??0;

    const ownIV=s.reverse?0:31;
    const enemyIV=s.tie?ownIV:(s.reverse?31:0);

    const battle=new Battle({
        formatid:"gen4customgame",
        seed:[1,2,index+1,17]
    });

    try {
        battle.setPlayer("p1",{
            name:"Own",
            team:team(ownIV,ownBench)
        });

        battle.setPlayer("p2",{
            name:"Enemy",
            team:team(enemyIV,enemyBench)
        });

        battle.makeChoices("move 1","move 1");

        const own=battle.p1.active[0];
        const enemy=battle.p2.active[0];

        install(
            own,
            s.ownHP??90,
            s.ownItem??"leftovers",
            s.ownStatus??"brn",
            s.ownBoost??0,
            s.toxicStage??0
        );

        install(
            enemy,
            s.enemyHP??90,
            s.enemyItem??"leftovers",
            s.enemyStatus??"brn",
            0,
            s.toxicStage??0
        );

        if(s.trickRoom) {
            battle.field.addPseudoWeather("trickroom",own);
        }

        own.updateSpeed();
        enemy.updateSpeed();

        const originalFieldEvent=battle.fieldEvent;
        const originalSingleEvent=battle.singleEvent;

        let observed=null;
        let insideResidual=false;
        let residualCalls=0;
        const actualOrder=[];

        battle.singleEvent=function(
            eventid,effect,state,target,...rest
        ) {
            if(
                insideResidual&&
                eventid==="Residual"&&
                (target===own||target===enemy)
            ) {
                const side=target===own?"own":"enemy";

                if(effect.id==="leftovers") {
                    actualOrder.push(
                        "held_item_residual_"+side
                    );
                }

                if(["brn","psn","tox"].includes(effect.id)) {
                    actualOrder.push(
                        "status_residual_"+side
                    );
                }
            }

            return originalSingleEvent.call(
                this,eventid,effect,state,target,...rest
            );
        };

        battle.fieldEvent=function(eventid,...args) {
            if(eventid!=="Residual") {
                return originalFieldEvent.call(
                    this,eventid,...args
                );
            }

            residualCalls++;

            const state={
                own:snapshot(own,"own"),
                enemy:snapshot(enemy,"enemy")
            };

            const trickRoom=Boolean(
                battle.field.pseudoWeather.trickroom
            );

            const dispatcher=buildEvents(state);

            const input={
                ...state,
                field:{weather:"none",weatherSuppressed:false},
                ownBench,
                enemyBench,
                orderEvidence:{
                    events:dispatcher.events,
                    speeds:{
                        own:Math.abs(own.speed),
                        enemy:Math.abs(enemy.speed)
                    },
                    trickRoom,
                    speedEvidenceConfirmed:true,
                    handlerMetadataConfirmed:true
                },
                maxBranches:4096
            };

            const before=structuredClone(input);

            const prediction=
                evaluateHandlerOrderedResidualSchedule(
                    input,dispatcher.resolve
                );

            assert.deepEqual(input,before);
            counts.immutable++;

            assert.deepEqual(
                prediction,
                evaluateHandlerOrderedResidualSchedule(
                    input,dispatcher.resolve
                )
            );

            counts.deterministic++;

            insideResidual=true;
            let result;

            try {
                result=originalFieldEvent.call(
                    this,eventid,...args
                );
            } finally {
                insideResidual=false;
            }

            observed={
                prediction,
                ownHP:own.hp,
                enemyHP:enemy.hp,
                ownItem:own.item,
                enemyItem:enemy.item,
                classification:classify(
                    own,enemy,ownBench,enemyBench
                ),
                order:[...actualOrder],
                tied:input.orderEvidence.speeds.own===
                    input.orderEvidence.speeds.enemy,
                trickRoom
            };

            return result;
        };

        battle.makeChoices("move 1","move 1");

        assert.equal(residualCalls,1);
        assert.ok(observed);

        counts.battles++;

        const p=observed.prediction;

        assert.equal(
            p.status,"evaluated",
            JSON.stringify(p)
        );

        assert.ok(
            Math.abs(p.probabilitySum-1)<1e-9
        );

        counts.probabilityChecks++;
        counts.branches+=p.outcomes.length;

        if(observed.tied)counts.tied++;
        if(observed.trickRoom)counts.trickRoom++;

        const matched=p.outcomes.find(branch=>
            branch.state.own.currentHP===observed.ownHP&&
            branch.state.enemy.currentHP===observed.enemyHP&&
            branch.state.own.item===observed.ownItem&&
            branch.state.enemy.item===observed.enemyItem&&
            branch.classification===observed.classification&&
            JSON.stringify(
                branch.events.filter(
                    e=>e.resolverInvoked
                ).map(e=>e.id)
            )===JSON.stringify(observed.order)
        );

        if(!matched) {
            counts.mismatches++;

            if(failures.length<8) {
                failures.push({
                    scenario:s.name,
                    seed:index,
                    actual:{
                        ownHP:observed.ownHP,
                        enemyHP:observed.enemyHP,
                        classification:observed.classification,
                        order:observed.order
                    },
                    predicted:p.outcomes.slice(0,8).map(b=>({
                        ownHP:b.state.own.currentHP,
                        enemyHP:b.state.enemy.currentHP,
                        classification:b.classification,
                        order:b.events.map(e=>e.id)
                    }))
                });
            }

            return;
        }

        counts.matched++;
        counts.orderMatches++;

        if(matched.classification!=="ongoing") {
            counts.terminal++;
        }

        if(
            matched.replacementRequired.own||
            matched.replacementRequired.enemy
        ) {
            counts.replacement++;
        }

    } finally {
        battle.destroy();
    }
}

for(const scenario of scenarios) {
    for(let i=0;i<16;i++) {
        try {
            run(scenario,i);
        } catch(error) {
            counts.errors++;

            if(failures.length<8) {
                failures.push({
                    scenario:scenario.name,
                    seed:i,
                    error:error.message
                });
            }
        }
    }
}

console.log("Scenarios: "+scenarios.length);

for(const [key,value] of Object.entries(counts)) {
    console.log(key+": "+value);
}

console.log("Failure samples: "+JSON.stringify(failures));

if(
    counts.battles!==scenarios.length*16||
    counts.matched!==scenarios.length*16||
    counts.errors!==0||
    counts.mismatches!==0
) {
    process.exitCode=1;
} else {
    console.log("ORDERED_SCHEDULE_REFERENCE: PASS");
}
