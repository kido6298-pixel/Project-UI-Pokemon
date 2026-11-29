'use strict';

const {Dex}=require('pokemon-showdown');
const dex=Dex.mod('gen4');

const TYPE_ITEMS={
    Normal:'Silk Scarf',
    Fire:'Charcoal',
    Water:'Mystic Water',
    Electric:'Magnet',
    Grass:'Miracle Seed',
    Ice:'Never-Melt Ice',
    Fighting:'Black Belt',
    Poison:'Poison Barb',
    Ground:'Soft Sand',
    Flying:'Sharp Beak',
    Psychic:'Twisted Spoon',
    Bug:'Silver Powder',
    Rock:'Hard Stone',
    Ghost:'Spell Tag',
    Dragon:'Dragon Fang',
    Dark:'Black Glasses',
    Steel:'Metal Coat'
};

const RESIST_BERRIES={
    Fire:'Occa Berry',
    Water:'Passho Berry',
    Electric:'Wacan Berry',
    Grass:'Rindo Berry',
    Ice:'Yache Berry',
    Fighting:'Chople Berry',
    Poison:'Kebia Berry',
    Ground:'Shuca Berry',
    Flying:'Coba Berry',
    Psychic:'Payapa Berry',
    Bug:'Tanga Berry',
    Rock:'Charti Berry',
    Ghost:'Kasib Berry',
    Dragon:'Haban Berry',
    Dark:'Colbur Berry',
    Steel:'Babiri Berry'
};

const SPECIES_ITEMS={
    pikachu:['Light Ball'],
    cubone:['Thick Club'],
    marowak:['Thick Club'],
    clamperl:['Deep Sea Tooth','Deep Sea Scale'],
    latios:['Soul Dew'],
    latias:['Soul Dew'],
    dialga:['Adamant Orb'],
    palkia:['Lustrous Orb'],
    giratina:['Griseous Orb'],
    giratinaorigin:['Griseous Orb']
};

function canonicalItem(name){
    if(name==='') return '';

    if(typeof name!=='string'){
        throw new TypeError('Invalid item name');
    }

    const item=dex.items.get(name);

    if(!item.exists || item.gen>4 ||
       item.isNonstandard){
        throw new Error('Invalid Gen IV item: '+name);
    }

    return item.name;
}

function generateEnemyItemCandidates({
    observed,
    config={},
    stage=0
}={}){
    if(!observed || typeof observed!=='object'){
        throw new TypeError('Missing observed Pokemon');
    }

    if(![0,1,2].includes(stage)){
        throw new RangeError('Invalid item stage');
    }

    const species=dex.species.get(observed.species);

    if(!species.exists || species.gen>4 ||
       species.isNonstandard){
        throw new Error('Invalid Gen IV species');
    }

    if(observed.item!=null){
        return {
            stage,
            known:true,
            coverageConfirmed:true,
            candidates:[{
                item:canonicalItem(observed.item),
                weight:1,
                probability:1
            }]
        };
    }

    const weights=new Map();

    function add(item,weight){
        const name=canonicalItem(item);

        weights.set(
            name,
            Math.max(weights.get(name)||0,weight)
        );
    }

    const stats=species.baseStats;
    const evs=config.evs||{};

    const moves=(observed.moves||[])
        .map(name=>dex.moves.get(name))
        .filter(move=>
            move.exists &&
            move.gen<=4 &&
            move.category!=='Status'
        );

    const physical=stats.atk+
        (evs.atk||0)/4+
        moves.filter(m=>m.category==='Physical').length*25;

    const special=stats.spa+
        (evs.spa||0)/4+
        moves.filter(m=>m.category==='Special').length*25;

    const physicalShare=physical/(physical+special);
    const specialShare=1-physicalShare;

    const bulk=(
        stats.hp+stats.def+stats.spd
    )/3+(evs.hp||0)/8;

    const speed=stats.spe+(evs.spe||0)/4;

    add('',0.15);
    add('Life Orb',1.5);
    add('Choice Band',physicalShare*2);
    add('Choice Specs',specialShare*2);
    add('Choice Scarf',speed>=100?1.5:0.5);
    add('Leftovers',bulk>=100?2:0.8);
    add('Focus Sash',bulk<100?1.5:0.4);
    add('Lum Berry',0.8);
    add('Expert Belt',0.8);

    for(const item of SPECIES_ITEMS[species.id]||[]){
        add(item,3);
    }

    if(stage>=1){
        add('Muscle Band',physicalShare);
        add('Wise Glasses',specialShare);
        add('Sitrus Berry',0.8);
        add('Chesto Berry',0.5);
        add('Quick Claw',speed<90?1:0.3);
        add('Custap Berry',0.5);
        add('Salac Berry',0.5);
        add('Liechi Berry',physicalShare);
        add('Petaya Berry',specialShare);

        for(const type of new Set([
            ...species.types,
            ...moves.map(move=>move.type)
        ])){
            if(TYPE_ITEMS[type]){
                add(TYPE_ITEMS[type],0.6);
            }
        }

        for(const [type,item] of Object.entries(
            RESIST_BERRIES
        )){
            const immune=!dex.getImmunity(
                type,species
            );

            if(immune) continue;

            const effectiveness=dex.getEffectiveness(
                type,species
            );

            if(effectiveness>0){
                add(item,effectiveness>=2?1.5:0.8);
            }
        }
    }

    if(stage>=2){
        for(const item of dex.items.all()){
            if(item.exists &&
               item.gen<=4 &&
               !item.isNonstandard){
                add(item.name,0.05);
            }
        }
    }

    const total=[...weights.values()]
        .reduce((sum,w)=>sum+w,0);

    const candidates=[...weights.entries()]
        .map(([item,weight])=>({
            item,
            weight,
            probability:weight/total
        }))
        .sort((a,b)=>
            b.probability-a.probability ||
            a.item.localeCompare(b.item)
        );

    return {
        stage,
        known:false,
        coverageConfirmed:false,
        candidates
    };
}

module.exports={generateEnemyItemCandidates};
