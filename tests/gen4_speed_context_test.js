'use strict';

const assert=require('node:assert/strict');
const {calculateGen4Speed}=require('../src/gen4_speed_modifiers');

const cases=[
    ['Swift Swim rain',
        {ability:'Swift Swim',weather:'Rain'},150],
    ['Swift Swim dry',
        {ability:'Swift Swim'},75],
    ['Chlorophyll sun',
        {ability:'Chlorophyll',weather:'SunnyDay'},150],
    ['Chlorophyll rain',
        {ability:'Chlorophyll',weather:'Rain'},75],
    ['Suppressed rain',
        {ability:'Swift Swim',weather:'Rain',
         weatherSuppressed:true},75],
    ['Tailwind',
        {tailwind:true},150],
    ['Slow Start active',
        {ability:'Slow Start',slowStartActive:true},37],
    ['Slow Start inactive',
        {ability:'Slow Start'},75],
    ['Unburden active',
        {ability:'Unburden',unburdenActive:true},150],
    ['Unburden inactive',
        {ability:'Unburden'},75],
    ['Unburden with item',
        {ability:'Unburden',unburdenActive:true,
         item:'Leftovers'},75],
    ['Rain and Tailwind',
        {ability:'Swift Swim',weather:'Rain',
         tailwind:true},300],
    ['Rain Tailwind Scarf paralysis',
        {ability:'Swift Swim',weather:'Rain',
         tailwind:true,item:'Choice Scarf',
         status:'par'},112],
    ['Quick Feet Scarf Tailwind',
        {ability:'Quick Feet',status:'par',
         item:'Choice Scarf',tailwind:true},337],
    ['Slow Start and Iron Ball',
        {ability:'Slow Start',slowStartActive:true,
         item:'Iron Ball'},19],
    ['Slow Start and Tailwind',
        {ability:'Slow Start',slowStartActive:true,
         tailwind:true},75],
    ['Unburden and paralysis',
        {ability:'Unburden',unburdenActive:true,
         status:'par'},37],
    ['Unburden and Tailwind',
        {ability:'Unburden',unburdenActive:true,
         tailwind:true},300]
];

for(const [name,options,expected] of cases){
    const actual=calculateGen4Speed({
        baseSpeed:75,
        ...options
    }).speed;

    assert.equal(actual,expected,name);
    console.log(name+': PASS');
}

assert.throws(()=>calculateGen4Speed({
    baseSpeed:75,
    tailwind:'unknown'
}));

console.log('Context scenarios:',cases.length);
console.log('Context validation: PASS');
console.log('GEN4 SPEED CONTEXT TEST: PASS');
