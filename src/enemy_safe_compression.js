'use strict';

const {STATS}=require('./enemy_stat_candidates');
const {hiddenPower}=require('./enemy_hidden_power');

function getEquivalenceKey(build){
    const c=build.config;
    const hp=hiddenPower(c.ivs || {});

    return JSON.stringify([
        c.species,
        c.level ?? 50,
        STATS.map(s=>build.stats[s]),
        build.maxHP,
        c.curHP,
        c.ability || '',
        c.item || '',
        c.status || '',
        ['atk','def','spa','spd','spe','accuracy','evasion']
            .map(s=>c.boosts?.[s] ?? 0),
        hp.type,
        hp.power
    ]);
}

function compressCandidates(builds){
    const groups=new Map();
    const ids=new Set();

    for(const b of builds){
        if(!b.candidateId || ids.has(b.candidateId)){
            throw new Error('Invalid candidate identity');
        }

        ids.add(b.candidateId);

        if(!Number.isFinite(b.probability) ||
            b.probability<0){
            throw new Error('Invalid probability');
        }

        const key=getEquivalenceKey(b);

        if(!groups.has(key)){
            groups.set(key,{
                key,
                representative:b,
                probability:0,
                members:[]
            });
        }

        const group=groups.get(key);

        group.probability+=b.probability;
        group.members.push(b);
    }

    return [...groups.values()];
}

function restoreCandidates(groups){
    return groups.flatMap(g=>{
        const total=g.members.reduce(
            (s,b)=>s+b.probability,0
        );

        if(!Number.isFinite(g.probability) ||
            g.probability<0){
            throw new Error('Invalid group probability');
        }

        if(total===0 && g.probability!==0){
            throw new Error('Cannot restore zero mass group');
        }

        return g.members.map(b=>({
            ...b,
            probability:total===0
                ? 0
                : g.probability*(b.probability/total)
        }));
    });
}

module.exports={
    getEquivalenceKey,
    compressCandidates,
    restoreCandidates
};
