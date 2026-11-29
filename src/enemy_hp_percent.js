'use strict';

function getHPPercent(hp){
    return typeof hp==='number'
        ? hp
        : hp?.percent;
}

module.exports={getHPPercent};
