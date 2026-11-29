function getHiddenPowerSearchPowers(stage = 0) {
    const minimums = [68,65,30];
    if (!Number.isInteger(stage) || stage<0 || stage>2)
        throw new Error('Invalid search stage');

    return Array.from(
        {length:71-minimums[stage]},
        (_,i)=>70-i
    );
}

module.exports = {getHiddenPowerSearchPowers};
