function normalizeCandidateWeights(builds, evaluate) {
    if (!builds.length) throw new Error('No candidates');
    const weighted = builds.map(b => {
        const weight = evaluate(b);
        if (!Number.isFinite(weight) || weight <= 0)
            throw new Error('Invalid weight');
        return {...b, weight};
    });
    const total = weighted.reduce((s,b)=>s+b.weight,0);
    if (!Number.isFinite(total)) throw new Error('Invalid total');
    return weighted.map(b=>({...b, probability:b.weight/total}))
        .sort((a,b)=>b.probability-a.probability);
}

module.exports = {normalizeCandidateWeights};
