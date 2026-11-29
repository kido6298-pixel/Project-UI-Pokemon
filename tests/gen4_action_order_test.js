'use strict';

const assert=require('node:assert/strict');

const {
    predictGen4ActionOrder
}=require('../src/gen4_action_order');

const cases=[
    ['Faster',150,100,{},{},false,1,true],
    ['Slower',100,150,{},{},false,0,true],
    ['Tie',100,100,{},{},false,0.5,true],
    ['Trick Room',150,100,{},{},true,0,true],
    ['Trick Room tie',100,100,{},{},true,0.5,true],
    ['Priority',50,150,{priority:1},{},false,1,false],
    ['Negative priority',150,50,{priority:-1},{},false,0,false],
    ['Stall',150,50,{ability:'Stall'},{},false,0,false],
    ['Stall Trick Room',50,150,{ability:'Stall'},{},true,0,false],
    ['Lagging Tail',150,50,{item:'Lagging Tail'},{},false,0,false],
    ['Full Incense',150,50,{item:'Full Incense'},{},false,0,false],
    ['Forced order priority',50,150,
        {item:'Lagging Tail',priority:1},{},false,1,false],
    ['Quick Claw unknown',50,150,
        {item:'Quick Claw'},{},false,null,false],
    ['Quick Claw inactive',50,150,
        {item:'Quick Claw',activation:'inactive'},
        {},false,0,true],
    ['Quick Claw active',50,150,
        {item:'Quick Claw',activation:'active'},
        {},false,1,false],
    ['Custap unknown',50,150,
        {item:'Custap Berry'},{},false,null,false],
    ['Custap inactive',50,150,
        {item:'Custap Berry',activation:'inactive'},
        {},false,0,true],
    ['Custap active',50,150,
        {item:'Custap Berry',activation:'active'},
        {},false,1,false],
    ['Both Quick Claw active',150,50,
        {item:'Quick Claw',activation:'active'},
        {item:'Quick Claw',activation:'active'},
        false,null,false],
    ['Both Stall',150,50,
        {ability:'Stall'},{ability:'Stall'},
        false,0,false],
    ['Stall versus Lagging Tail',50,150,
        {ability:'Stall'},{item:'Lagging Tail'},
        false,1,false],
    ['Stall negative priority',150,50,
        {ability:'Stall',priority:-1},{priority:-1},
        false,0,false],
    ['Both Stall Trick Room',150,50,
        {ability:'Stall'},{ability:'Stall'},
        true,0,false],
    ['Both Stall slower',50,150,
        {ability:'Stall'},{ability:'Stall'},
        false,1,false],
    ['Both Stall tie',100,100,
        {ability:'Stall'},{ability:'Stall'},
        false,0.5,false],
    ['Both Lagging Tail',150,50,
        {item:'Lagging Tail'},{item:'Lagging Tail'},
        false,0,false],
    ['Both Lagging Tail Trick Room',150,50,
        {item:'Lagging Tail'},{item:'Lagging Tail'},
        true,0,false],
    ['Full Incense versus Lagging Tail',50,150,
        {item:'Full Incense'},{item:'Lagging Tail'},
        false,1,false],
    ['Both forced order tie',100,100,
        {item:'Full Incense'},{item:'Lagging Tail'},
        true,0.5,false],
    ['Quick Claw active Trick Room',150,50,
        {item:'Quick Claw',activation:'active'},
        {},true,1,false],
    ['Custap active Trick Room',150,50,
        {item:'Custap Berry',activation:'active'},
        {},true,1,false],
    ['Quick Claw active versus priority',150,50,
        {item:'Quick Claw',activation:'active'},
        {priority:1},false,0,false],
    ['Quick Claw Stall interaction',50,150,
        {item:'Quick Claw',ability:'Stall',
         activation:'active'},
        {},false,null,false],
    ['Quick Claw versus Lagging Tail',50,150,
        {item:'Quick Claw',activation:'active'},
        {item:'Lagging Tail'},false,1,false],
    ['Custap versus active Quick Claw',50,150,
        {item:'Custap Berry',activation:'active'},
        {item:'Quick Claw',activation:'active'},
        false,null,false],
    ['Custap versus inactive Quick Claw',50,150,
        {item:'Custap Berry',activation:'active'},
        {item:'Quick Claw',activation:'inactive'},
        false,1,false],
    ['Unknown activation priority',50,150,
        {item:'Quick Claw',priority:1},{},
        false,1,false]
];

for(const [
    name,as,ds,a,d,tr,expected,evidence
] of cases){
    const input={
        attacker:{speed:as,...a},
        defender:{speed:ds,...d},
        trickRoom:tr
    };

    const before=structuredClone(input);

    const result=predictGen4ActionOrder(input);

    assert.equal(result.firstChance,expected,name);
    assert.equal(result.speedEvidence,evidence,name);
    assert.deepEqual(input,before,name+' mutation');

    console.log(name+': PASS');
}

assert.throws(()=>predictGen4ActionOrder({
    attacker:{speed:-1},
    defender:{speed:100}
}));

assert.throws(()=>predictGen4ActionOrder({
    attacker:{speed:100,activation:'invalid'},
    defender:{speed:100}
}));

console.log('Order scenarios:',cases.length);
console.log('Input validation: PASS');
console.log('GEN4 ACTION ORDER TEST: PASS');
