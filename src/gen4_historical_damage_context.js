'use strict';

const {
    possibleHP,
    displayHP
}=require('./hp_inference');

function normalize(value){
    return String(value??'')
        .toLowerCase()
        .replace(/[^a-z0-9]/g,'');
}

function resolveHistoricalHP({
    hp,
    maxHP,
    mode='percent-ceil'
}={}){
    if(!Number.isSafeInteger(maxHP)||maxHP<=0){
        throw new RangeError('Invalid maximum HP');
    }

    if(!['percent-ceil','exact','range'].includes(mode)){
        throw new Error('Invalid HP observation mode');
    }

    function unresolved(reason){
        return {
            ready:false,
            reason,
            values:[]
        };
    }

    let values=[];

    if(mode==='exact'){
        if(!hp||
           !Number.isSafeInteger(hp.current)||
           hp.max!==maxHP||
           hp.current<0||
           hp.current>maxHP){
            return unresolved('exact-hp-unresolved');
        }

        values=[hp.current];

    }else if(mode==='range'){
        if(!hp||
           !Number.isSafeInteger(hp.min)||
           !Number.isSafeInteger(hp.max)||
           hp.min<0||
           hp.max>maxHP||
           hp.min>hp.max){
            return unresolved('hp-range-unresolved');
        }

        for(let n=hp.min;n<=hp.max;n++){
            values.push(n);
        }

    }else{
        const percent=typeof hp==='number'
            ? hp
            : hp?.percent;

        if(!Number.isSafeInteger(percent)||
           percent<0||percent>100){
            return unresolved('displayed-hp-unresolved');
        }

        values=possibleHP(percent,maxHP);
    }

    if(!values.length){
        return unresolved('hp-incompatible-with-candidate');
    }

    return {
        ready:true,
        reason:null,
        values,
        min:values[0],
        max:values[values.length-1]
    };
}

function createHistoricalSnapshot(observed){
    if(!observed||typeof observed!=='object'){
        throw new TypeError('Invalid observed state');
    }

    return {
        hp:structuredClone(observed.hp??null),
        itemKnown:typeof observed.item==='string',
        item:typeof observed.item==='string'
            ? observed.item
            : null,
        abilityKnown:
            typeof observed.ability==='string'&&
            !!normalize(observed.ability),
        ability:observed.ability||null,
        status:observed.status??null,
        boosts:structuredClone(observed.boosts??null),
        volatileEffects:structuredClone(
            observed.volatileEffects??null
        )
    };
}

function resolveHistoricalDamageContext({
    build,
    snapshot,
    hpMode='percent-ceil',
    itemContinuityConfirmed=false,
    abilityContinuityConfirmed=false
}={}){
    if(!build?.config||!snapshot){
        throw new TypeError('Missing historical context');
    }

    if(typeof itemContinuityConfirmed!=='boolean'||
       typeof abilityContinuityConfirmed!=='boolean'){
        throw new TypeError('Invalid continuity flag');
    }

    const reasons=[];
    const config=structuredClone(build.config);

    if(snapshot.itemKnown===true){
        if(typeof snapshot.item!=='string'){
            reasons.push('invalid-historical-item');
        }else{
            config.item=snapshot.item;
        }
    }else if(!itemContinuityConfirmed||
             typeof config.item!=='string'){
        reasons.push('historical-item-unknown');
    }

    if(snapshot.abilityKnown===true){
        if(!normalize(snapshot.ability)){
            reasons.push('invalid-historical-ability');
        }else{
            config.ability=snapshot.ability;
        }
    }else if(!abilityContinuityConfirmed||
             !normalize(config.ability)){
        reasons.push('historical-ability-unknown');
    }

    if(typeof snapshot.status!=='string'){
        reasons.push('historical-status-unknown');
    }else{
        config.status=snapshot.status;
    }

    if(!snapshot.boosts||
       typeof snapshot.boosts!=='object'||
       Array.isArray(snapshot.boosts)){
        reasons.push('historical-boosts-unknown');
    }else{
        config.boosts=structuredClone(snapshot.boosts);
    }

    const hp=resolveHistoricalHP({
        hp:snapshot.hp,
        maxHP:build.maxHP,
        mode:hpMode
    });

    if(!hp.ready){
        reasons.push(hp.reason);
    }else if(hp.values.includes(0)){
        reasons.push('historical-fainted-state');
    }

    if(reasons.length){
        return {
            ready:false,
            reasons,
            configs:[]
        };
    }

    return {
        ready:true,
        reasons:[],
        hpValues:hp.values,
        configs:hp.values.map(curHP=>({
            ...structuredClone(config),
            curHP
        }))
    };
}

class HistoricalStateTimeline {
    constructor(){
        this.entries=[];
    }

    append({
        sequence,
        turn=null,
        observed,
        source
    }={}){
        if(!Number.isSafeInteger(sequence)||sequence<1){
            throw new Error('Invalid sequence');
        }

        if(turn!==null&&
           (!Number.isSafeInteger(turn)||turn<0)){
            throw new Error('Invalid turn');
        }

        if(typeof source!=='string'||!source.trim()){
            throw new Error('Missing observation source');
        }

        const previous=this.entries.at(-1);

        if(previous&&sequence<=previous.sequence){
            throw new Error('Non-monotonic sequence');
        }

        const snapshot=createHistoricalSnapshot(observed);

        const changes=[];

        if(previous){
            for(const key of ['item','ability']){
                const known=key+'Known';
                const old=previous.snapshot;

                let kind=null;

                if(!old[known]&&snapshot[known]){
                    kind='revealed';
                }else if(old[known]&&!snapshot[known]){
                    kind='unknown';
                }else if(old[known]&&snapshot[known]&&
                    normalize(old[key])!==
                    normalize(snapshot[key])){
                    kind='observed-change';
                }

                if(kind){
                    changes.push({
                        field:key,
                        kind,
                        before:old[key],
                        after:snapshot[key]
                    });
                }
            }
        }

        const entry={
            sequence,
            turn,
            source,
            snapshot,
            changes
        };

        this.entries.push(entry);

        return structuredClone(entry);
    }

    at(sequence){
        if(!Number.isSafeInteger(sequence)||sequence<1){
            throw new Error('Invalid sequence');
        }

        const entry=this.entries.findLast(
            e=>e.sequence<=sequence
        );

        return entry
            ? structuredClone(entry)
            : null;
    }


    // Observation continuity is not proof of mechanical
    // continuity unless the caller confirms complete
    // coverage of relevant state transitions.
    resolveContinuity({
        fromSequence,
        toSequence,
        itemCoverageConfirmed=false,
        abilityCoverageConfirmed=false
    }={}){
        if(!Number.isSafeInteger(fromSequence)||
           !Number.isSafeInteger(toSequence)||
           fromSequence<1||
           toSequence<fromSequence){
            throw new RangeError(
                'Invalid continuity interval'
            );
        }

        if(typeof itemCoverageConfirmed!=='boolean'||
           typeof abilityCoverageConfirmed!=='boolean'){
            throw new TypeError(
                'Invalid continuity coverage flag'
            );
        }

        const from=this.entries.find(
            e=>e.sequence===fromSequence
        );

        const to=this.entries.find(
            e=>e.sequence===toSequence
        );

        const interval=this.entries.filter(
            e=>e.sequence>fromSequence&&
               e.sequence<=toSequence
        );

        function resolve(field,coverageConfirmed){
            const reasons=[];

            const changes=interval.flatMap(entry=>
                entry.changes
                    .filter(change=>change.field===field)
                    .map(change=>({
                        sequence:entry.sequence,
                        ...structuredClone(change)
                    }))
            );

            if(!from||!to){
                reasons.push(
                    'observation-endpoint-missing'
                );
            }

            if(!coverageConfirmed){
                reasons.push(
                    'transition-coverage-unconfirmed'
                );
            }

            if(changes.length){
                reasons.push(
                    'historical-state-transition'
                );
            }

            return {
                confirmed:reasons.length===0,
                coverageConfirmed,
                reasons,
                changes
            };
        }

        const item=resolve(
            'item',
            itemCoverageConfirmed
        );

        const ability=resolve(
            'ability',
            abilityCoverageConfirmed
        );

        return {
            fromSequence,
            toSequence,
            itemContinuityConfirmed:item.confirmed,
            abilityContinuityConfirmed:ability.confirmed,
            item,
            ability
        };
    }

    snapshot(){
        return structuredClone(this.entries);
    }
}

module.exports={
    resolveHistoricalHP,
    createHistoricalSnapshot,
    resolveHistoricalDamageContext,
    HistoricalStateTimeline
};
