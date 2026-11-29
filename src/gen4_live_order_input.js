'use strict';

function buildLiveOrderInput({
    event,
    side,
    ownMove,
    enemyMove
}={}){
    const c=event?.context;

    if(!c ||
       event.type!=='order' ||
       !['p1','p2'].includes(side) ||
       !Number.isInteger(event.turn) ||
       event.turn<1 ||
       typeof event.ownFirst!=='boolean' ||
       !ownMove?.exists ||
       !enemyMove?.exists ||
       !Number.isInteger(ownMove.priority) ||
       !Number.isInteger(enemyMove.priority) ||
       !c.own ||
       !c.ownObserved ||
       !c.enemy){
        return null;
    }

    const ownObserved=structuredClone(c.ownObserved);

    if(ownObserved.item==null &&
       typeof c.own.item==='string'){
        ownObserved.item=c.own.item;
    }

    if(!ownObserved.ability &&
       typeof c.own.ability==='string'){
        ownObserved.ability=c.own.ability;
    }

    const weather=typeof c.weather==='string'
        ? c.weather
        : null;

    return {
        mechanics:'gen4-observed',
        own:structuredClone(c.own),
        ownObserved,
        enemyObserved:structuredClone(c.enemy),
        ownFirst:event.ownFirst,
        turn:event.turn,
        weather,
        ownPriority:ownMove.priority,
        enemyPriority:enemyMove.priority,

        // Missing field entries are not proof of absence.
        ownTailwind:null,
        enemyTailwind:null,
        trickRoom:null,

        // Never authorize inference from incomplete live logs.
        completeEffectHistory:false,
        candidateCoverageConfirmed:false,

        reliability:0.90
    };
}

module.exports={buildLiveOrderInput};
