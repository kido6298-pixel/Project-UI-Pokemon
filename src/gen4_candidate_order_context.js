'use strict';

const {
    buildObservedSpeedContext,
    readEffect
}=require('./gen4_observed_context');

const {
    predictOrderGen4
}=require('./speed');

function toID(value){
    return String(value ?? '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g,'');
}

function resolvePokemon(observed,config){
    const reasons=[];

    if(!observed || !config){
        return {
            ready:false,
            reasons:['missing-pokemon']
        };
    }

    for(const key of ['ability','item']){
        const actual=observed[key];
        const candidate=config[key];

        const known=typeof actual==='string' &&
            (key==='item' || actual.length>0);

        if(typeof candidate!=='string' ||
           (key==='ability' && !candidate.length)){
            reasons.push('unknown-candidate-'+key);
            continue;
        }

        if(known && toID(actual)!==toID(candidate)){
            reasons.push('candidate-'+key+'-conflict');
        }
    }

    if(reasons.length){
        return {ready:false,reasons};
    }

    return {
        ready:true,
        reasons:[],
        pokemon:{
            ...structuredClone(observed),
            ability:config.ability,
            item:config.item
        }
    };
}

function resolveWeatherSuppression({
    own,
    enemy,
    weather,
    completeEffectHistory
}){
    if(!weather){
        return false;
    }

    let unresolved=false;

    for(const pokemon of [own,enemy]){
        if(!['cloudnine','airlock'].includes(
            toID(pokemon.ability)
        )){
            continue;
        }

        const suppressed=readEffect(
            pokemon,'gastroacid'
        );

        if(suppressed===false ||
           (suppressed===null &&
            completeEffectHistory)){
            return true;
        }

        if(suppressed===null){
            unresolved=true;
        }
    }

    return unresolved ? null : false;
}

function evaluateCandidateOrder({
    own,
    enemy,
    ownObserved,
    enemyObserved,
    turn,
    weather,
    ownTailwind=null,
    enemyTailwind=null,
    trickRoom=null,
    ownPriority,
    enemyPriority,
    completeEffectHistory=false
}={}){
    if(typeof weather!=='string'){
        return {
            ready:false,
            reasons:['unknown-weather'],
            prediction:null
        };
    }

    if(typeof trickRoom!=='boolean'){
        return {
            ready:false,
            reasons:['unknown-trick-room'],
            prediction:null
        };
    }

    if(!Number.isInteger(ownPriority) ||
       !Number.isInteger(enemyPriority)){
        return {
            ready:false,
            reasons:['unknown-move-priority'],
            prediction:null
        };
    }

    const a=resolvePokemon(ownObserved,own);
    const d=resolvePokemon(enemyObserved,enemy);

    const reasons=[
        ...a.reasons.map(r=>'own:'+r),
        ...d.reasons.map(r=>'enemy:'+r)
    ];

    if(reasons.length){
        return {
            ready:false,
            reasons,
            prediction:null
        };
    }

    const weatherSuppressed=
        resolveWeatherSuppression({
            own:a.pokemon,
            enemy:d.pokemon,
            weather,
            completeEffectHistory
        });

    const common={
        turn,
        weather,
        weatherSuppressed,
        completeEffectHistory
    };

    const ownContext=buildObservedSpeedContext({
        ...common,
        pokemon:a.pokemon,
        tailwind:ownTailwind
    });

    const enemyContext=buildObservedSpeedContext({
        ...common,
        pokemon:d.pokemon,
        tailwind:enemyTailwind
    });

    reasons.push(
        ...ownContext.reasons.map(r=>'own:'+r),
        ...enemyContext.reasons.map(r=>'enemy:'+r)
    );

    if(reasons.length){
        return {
            ready:false,
            reasons,
            prediction:null
        };
    }

    const prediction=predictOrderGen4({
        attacker:own,
        defender:enemy,
        attackerPriority:ownPriority,
        defenderPriority:enemyPriority,
        trickRoom,
        attackerContext:ownContext.context,
        defenderContext:enemyContext.context
    });

    if(prediction.firstChance===null){
        return {
            ready:false,
            reasons:['unresolved-action-order'],
            prediction:null
        };
    }

    return {
        ready:true,
        reasons:[],
        prediction,
        ownContext:ownContext.context,
        enemyContext:enemyContext.context
    };
}

function evaluateCandidateOrders({
    builds,
    ...options
}={}){
    if(!Array.isArray(builds) || !builds.length){
        throw new Error('Missing candidates');
    }

    const ids=new Set();
    const results=[];
    let mass=0;

    for(const build of builds){
        if(typeof build.candidateId!=='string' ||
           !build.candidateId ||
           ids.has(build.candidateId)){
            throw new Error('Invalid candidate identity');
        }

        ids.add(build.candidateId);

        if(!Number.isFinite(build.probability) ||
           build.probability<0){
            throw new Error('Invalid candidate probability');
        }

        mass+=build.probability;

        if(build.probability===0){
            continue;
        }

        results.push({
            candidateId:build.candidateId,
            ...evaluateCandidateOrder({
                ...options,
                enemy:build.config
            })
        });
    }

    if(!Number.isFinite(mass) || mass<=0){
        throw new Error('No positive candidate mass');
    }

    const unresolved=results.filter(r=>!r.ready);

    return {
        ready:unresolved.length===0,
        evaluatedCount:results.length,
        unresolvedCount:unresolved.length,
        results
    };
}

module.exports={
    resolvePokemon,
    resolveWeatherSuppression,
    evaluateCandidateOrder,
    evaluateCandidateOrders
};
