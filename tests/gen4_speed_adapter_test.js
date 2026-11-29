'use strict';

const assert=require('node:assert/strict');

const {
    effectiveSpeed,
    effectiveSpeedGen4,
    predictOrder,
    predictOrderGen4,
    predictOrderScenarios
}=require('../src/speed');

const garchomp={
    species:'Garchomp',
    level:50,
    nature:'Jolly',
    evs:{atk:252,spe:252}
};

const zapdos={
    species:'Zapdos',
    level:50,
    nature:'Timid',
    evs:{spa:252,spe:252}
};

const before=structuredClone({garchomp,zapdos});

const scenarios=[
    ['Base speed',garchomp,{},169],
    ['Zapdos speed',zapdos,{},167],
    ['Choice Scarf',
        {...garchomp,item:'Choice Scarf'}, {},253],
    ['Paralysis',
        {...garchomp,status:'par'}, {},42],
    ['Speed boost',
        {...garchomp,boosts:{spe:1}}, {},253],
    ['Iron Ball',
        {...garchomp,item:'Iron Ball'}, {},84],
    ['Tailwind',garchomp,{tailwind:true},338],
    ['Embargo',
        {...garchomp,item:'Choice Scarf'},
        {embargo:true},169],
    ['Klutz',
        {...garchomp,ability:'Klutz',item:'Choice Scarf'},
        {},169],
    ['Klutz suppressed',
        {...garchomp,ability:'Klutz',item:'Choice Scarf'},
        {gastroacid:true},253],
    ['Macho Brace with Klutz',
        {...garchomp,ability:'Klutz',item:'Macho Brace'},
        {},84],
    ['Swift Swim',
        {...garchomp,ability:'Swift Swim'},
        {weather:'Rain'},338],
    ['Swift Swim suppressed',
        {...garchomp,ability:'Swift Swim'},
        {weather:'Rain',gastroacid:true},169],
    ['Quick Feet',
        {...garchomp,ability:'Quick Feet',status:'par'},
        {},253],
    ['Quick Feet suppressed',
        {...garchomp,ability:'Quick Feet',status:'par'},
        {gastroacid:true},42]
];

for(const [name,config,context,expected] of scenarios){
    assert.equal(
        effectiveSpeedGen4(config,context),
        expected,
        name
    );
    console.log(name+': PASS');
}

const orderScenarios=[
    ['Normal',{}, {}, {},1,true],
    ['Trick Room',{}, {},{trickRoom:true},0,true],
    ['Stall',{ability:'Stall'}, {},{},0,false],
    ['Lagging Tail',{item:'Lagging Tail'}, {},{},0,false],
    ['Suppressed Stall',
        {ability:'Stall'}, {},
        {attackerContext:{gastroacid:true}},1,true],
    ['Quick Claw unknown',
        {},{item:'Quick Claw'},{},null,false],
    ['Quick Claw inactive',
        {},{item:'Quick Claw'},
        {defenderContext:{activation:'inactive'}},1,true],
    ['Quick Claw active',
        {},{item:'Quick Claw'},
        {defenderContext:{activation:'active'}},0,false],
    ['Suppressed Quick Claw',
        {},{item:'Quick Claw'},
        {defenderContext:{embargo:true}},1,true],
    ['Move priority',
        {item:'Lagging Tail'}, {},
        {attackerPriority:1},1,false],
    ['Defender Tailwind',
        {},{},
        {defenderContext:{tailwind:true}},0,true]
];

for(const [name,a,d,options,chance,evidence] of orderScenarios){
    const input={
        attacker:{...garchomp,...a},
        defender:{...zapdos,...d},
        ...options
    };

    const direct=predictOrderGen4(input);

    const routed=predictOrder({
        ...input,
        mechanics:'gen4'
    });

    assert.deepEqual(routed,direct,name);
    assert.equal(routed.firstChance,chance,name);
    assert.equal(routed.speedEvidence,evidence,name);

    console.log(name+': PASS');
}

const legacyInput={
    attacker:garchomp,
    defender:zapdos
};

assert.deepEqual(
    predictOrder(legacyInput),
    predictOrder({
        ...legacyInput,
        mechanics:'legacy'
    })
);

assert.equal(effectiveSpeed(garchomp),169);

const result=predictOrderScenarios({
    ...legacyInput,
    mechanics:'gen4',
    scenarios:[
        {name:'Normal',options:{}},
        {name:'Lagging Tail',options:{item:'Lagging Tail'}},
        {name:'Choice Scarf',options:{item:'Choice Scarf'}}
    ]
});

assert.deepEqual(
    result.map(r=>r.firstChance),
    [1,1,0]
);

assert.deepEqual({garchomp,zapdos},before);

assert.throws(()=>predictOrder({
    ...legacyInput,
    mechanics:'invalid'
}));

console.log('Speed adapter scenarios:',scenarios.length);
console.log('Order adapter scenarios:',orderScenarios.length);
console.log('Legacy compatibility: PASS');
console.log('Scenario routing: PASS');
console.log('Input immutability: PASS');
console.log('Invalid mechanics: PASS');
console.log('GEN4 SPEED ADAPTER: PASS');
