## Singles 6-to-3 verification
- Custom Generation IV rules verified.
- Six Pokemon registered per player.
- Three Pokemon selected per player.
- Level 50 battle completed successfully.
- Forced switching, weather and abilities verified.
- Local battle log saved.
- Selection and move decisions are currently fixed.
- Full Battle Revolution compatibility remains unverified.

## Next development
- Separate simulator and decision logic.
- Implement legal action enumeration.
- Implement voluntary switching.
- Implement random and rule-based battle agents.
- Implement batch simulation and statistical analysis.

## Simulation framework
- src/actions.js: Generates candidate battle actions.
- src/agents/random_agent.js: Random decision agent.
- src/simulator.js: Independent battle simulation interface.
- src/test_teams.js: Temporary test teams.
- src/random.js: Seeded random number generator.

## Verified tests
- tests/battle_test.js
- tests/rules_test.js
- tests/battle_63_test.js
- tests/actions_test.js
- tests/simulator_test.js
- tests/batch_test.js
- tests/reproducibility_test.js

## Benchmark
- Battles: 100
- Completed: 100
- Errors: 0
- Elapsed: 0.717 seconds
- Speed: 139.4 battles/second
- Average turns: 16.38
- Average decisions: 38.34
- Turn limit reached: 0

## Reproducibility
- Battle engine seed and agent seeds are independent.
- Battle result, decisions and normalized battle logs matched.
- Timestamp lines are excluded from comparison.

## Known limitations
- Random agents have no strategic intelligence.
- Test teams are not competitively optimized.
- Action legality is not exhaustively verified.
- Hidden opponent information is not yet modeled.
- Full Battle Revolution compatibility is unverified.
- Turn limit and timeout paths require additional testing.
- Learning databases are not implemented.
- No integration with existing Project U.I.

## Next implementation
1. Structured player-visible battle state.
2. Opponent information tracking.
3. Generation IV damage prediction.
4. Rule-based strategic agent.
5. Seeded comparative evaluation.
6. Team selection and construction optimization.
7. Experience database and strategy improvement.

## Player-visible information and stability
- Added agent.observe() for player-specific battle events.
- Configured opponent HP percentage reporting.
- Preserved exact HP for the player's own Pokemon.
- Fixed bare tie event recognition.
- Added diagnostic logs for missing battle results.
- Passed 1000 seeded battles with zero errors.
- Benchmark: 187.6 battles/second.
- Next: implement structured battle state.
- Full hidden-information isolation and Battle Revolution fidelity remain unverified.

## Strategic AI v0.1 milestone
- Implemented player-visible battle state tracking.
- Added stat boosts, entry hazards, screens and field effects.
- Added Gen 4 damage prediction using @smogon/calc.
- Added defensive scenario evaluation.
- Added basic speed and move priority prediction.
- Implemented damage-based strategic agent.
- Preserved v0.1 as a baseline agent.

### Benchmark
- Total battles: 4000
- Strategic vs Random: 2000
- Strategic wins: 1798
- Strategic losses: 200
- Draws: 2
- Strategic win rate: 89.9%
- Team 1 improvement: +42.7 percentage points
- Team 2 improvement: +37.8 percentage points
- Errors: 0
- Turn limit results: 0
- Move evaluations: 70661
- Fallbacks: 0
- Benchmark file: benchmarks/strategic_v01.json

### Next
- Verify exact stat reconstruction.
- Verify damage predictions against simulator outcomes.
- Implement incoming damage and action order evaluation.
- Compare v0.2 against the frozen v0.1 baseline.

### Limitations
- Random team selection and forced switches.
- No strategic voluntary switching.
- No strategic status move evaluation.
- Opponent sets are hypothetical.
- Speed prediction is not yet integrated into decisions.
- Full Gen 4 mechanics and information isolation remain unverified.
- Benchmark uses only two test teams.

## Strategic AI v0.2 milestone

### Completed
- Exact stat reconstruction module.
- Stat reconstruction test: 5832 values, zero errors.
- Live stat verification: 22792 values, zero errors.
- Damaged Pokemon HP verification: 2378 checks.
- Incoming damage prediction.
- Speed and move priority integration.
- Pre-action knockout risk evaluation.
- Strategic AI v0.2 implementation.

### Benchmark
- Total battles: 6000
- Errors: 0
- Turn limits: 0
- V0.2 vs V0.1 wins: 1013
- Losses: 971
- Draws: 16
- Win rate: 50.65%
- Score rate: 51.05%
- V0.2 vs Random: 90.65%
- V0.1 vs Random: 89.90%
- Team 1 improvement: +0.3 percentage points
- Team 2 improvement: +1.4 percentage points
- Threat evaluations: 366850
- Risk decisions: 5590
- Fallbacks: 0
- Total runtime: 47.35 seconds

### Limitations
- Improvement is small and not statistically established.
- Opponent move prediction is limited to revealed moves.
- Opponent offensive scenarios are heuristic.
- No strategic voluntary switching.
- Forced switches and team selection remain random.
- Full Gen 4 damage accuracy remains unverified.
- Only two test teams have been benchmarked.

### Next: Strategic AI v0.3
- Evaluate incoming damage after switching.
- Evaluate defensive type compatibility.
- Evaluate entry hazards.
- Evaluate offensive pressure after switching.
- Improve forced switch decisions.
- Prevent unnecessary switching loops.
- Benchmark against frozen v0.1 and v0.2 agents.

## Strategic AI v0.3

Completed:
- Switch-in damage evaluation
- Generation 4 entry hazard evaluation
- Offensive matchup and speed evaluation
- Integrated switch value evaluation
- Strategic forced replacement
- Experimental voluntary switching
- Basic consecutive-switch suppression

Benchmark:
- Optimization: 5,200 battles
- Validation: 8,000 battles
- Total: 13,200 battles
- Turn-limit terminations: 0

Validation results against v0.2:
- Forced replacement only: 52.775% score
- Conservative switching A: 52.40%
- Conservative switching B: 52.35%
- Initial v0.3: 50.25%

Adopted policy:
- Keep v0.2 attack selection.
- Optimize forced replacement.
- Disable voluntary switching by default.
- Preserve experimental switching implementation.

Limitations:
- Fixed test teams only.
- General strength improvement is not established.
- Unknown enemy moves are not predicted.
- Switch-in abilities are not fully modeled.
- Multi-turn search is not implemented.
- Evaluation weights are heuristic, not learned.
- Entry hazard integration requires live battle verification.
- Voluntary switching requires a better evaluation model.

Next:
- Improve battle evaluation and material preservation.
- Implement multi-turn action comparison.
- Reintroduce strategic voluntary switching.
- Add status and setup move evaluation.
- Expand benchmark team diversity.
- Implement strategic team selection.
- Develop self-play learning.


## Strategic AI v0.4 - Two-turn search milestone

Implemented:
- Board value evaluation and partial-information board state.
- Probabilistic attack and switch prediction.
- Adaptive two-turn action search.
- Unknown enemy attack candidate estimation.
- Entry hazard normalization.
- Strategic voluntary switching.

Initial integration:
- 20 battles, 8 wins, 12 losses.
- 207444 search evaluations.
- Average decision time: 76.21 ms.
- Zero errors, fallbacks or turn limits.

Switch optimization:
- 700 training battles across seven variants.
- 1000 independent validation battles across five variants.
- Model E selected provisionally.
- Switch penalty: 0.30.
- Consecutive switch penalty: 0.50.
- Validation: 118 wins, 81 losses, 1 draw.
- Validation score: 59.25%.
- Baseline validation score: 52.50%.
- No-switch validation score: 52.75%.
- Model E consecutive switches: 0.
- Model E validation switch rate: 17.40%.

Reproducibility:
- Original v0.4 preserved as strategic_agent_v04_baseline.js.
- Optimization and validation scripts reference the frozen baseline.
- Aggregate benchmark results saved under benchmarks.

Limitations:
- Fixed test teams only.
- Enemy configuration uses a single estimated build.
- Enemy move probabilities are heuristic.
- Opponent switching and status moves are not modeled.
- No autonomous learning yet.
- Statistical significance has not been established.

Next:
- Improve enemy build and move estimation.
- Optimize risk weight and search discount.
- Validate across diverse team compositions.
- Complete v0.4 final benchmark.


## Enemy inference engine - Steps 57-85

### Completed
- Probabilistic enemy build generation.
- Multiple ability candidates.
- Enemy build selection and multi-build prediction.
- Bayesian-style updates from move order and received damage.
- Persistent per-Pokemon evidence and probability reconstruction.
- Live battle evidence extraction.
- Historical battle context capture.
- Life Orb observation and synchronization.
- Realistic test team generation.
- Exact HP display inversion.
- Defensive inference from outgoing damage.
- Integrated offensive, defensive and speed inference.
- Paired accuracy comparison and statistics validation.

### Validation
- 200 seeded battles completed.
- 2546 received damage observations.
- 2546 outgoing damage observations.
- 714 move order observations.
- Zero processing errors and battle limits.
- 80600 HP round-trip checks passed.

### Paired accuracy
Original test teams:
- 497 matched Pokemon records.
- MAE: 9.759 -> 4.988.
- Improvement: 48.89%.

Realistic test teams:
- 491 matched Pokemon records.
- MAE: 6.445 -> 1.949.
- Improvement: 69.77%.
- Improved: 437.
- Unchanged: 47.
- Worsened: 7.
- All 12 tested species improved on average.

### Remaining limitations
- Fixed teams do not establish generalization.
- Candidate EV spreads and unknown items remain incomplete.
- Ability priors are heuristic.
- Historical item consumption and ability changes remain incomplete.
- Critical hits, lethal damage and complex moves are excluded.
- Contradictions and inference runtime require further improvement.
- Current HP must be refreshed before strategic evaluation.
- Confidence calibration remains unverified.

### Next phase
Strategic AI v0.5:
1. Select representative builds from posterior probabilities.
2. Connect live inference to strategic decisions.
3. Evaluate actions across multiple possible enemy builds.
4. Preserve uncertainty and avoid excessive computation.
5. Benchmark against v0.4 using identical seeds.
6. Validate on additional teams.

The existing strategic AI v0.4 remains unchanged.
The original Project U.I. application and UserData remain untouched.

## Strategic AI v0.5 - STEP 88-113

### Current recommended agent

- src/agents/strategic_agent_v05_optimized.js
- Export: StrategicAgentV05Optimized
- Original and intermediate agents are retained for comparison.

### Enemy build inference integration

- Posterior build selection using probability and coverage.
- Maximum selected builds: 5.
- Target probability coverage: 0.95.
- Selected probabilities are renormalized.
- Current HP reconstructed from displayed HP percentage.
- Current status, boosts, known item and ability refreshed.
- Prior build estimation used when evidence is unavailable.
- Multiple enemy builds evaluated through adaptive two-turn search.
- Build risk weight: 0.25.
- Action risk weight: 0.5.
- Second-turn discount: 0.85.
- Switching penalties inherited from optimized v0.4.

### Performance optimization

1. Exact calculation caching.
2. HP-independent damage cache normalization.
3. Lightweight cloning for damage results.
4. Fast attack-turn outcome aggregation.

Important modules:

- calculation_cache.js
- cached_calculations.js
- hp_dependencies.js
- hp_cached_calculations.js
- fast_calculation_cache.js
- fast_hp_cached_calculations.js
- attack_turn_fast.js
- attack_prediction_fast.js
- adaptive_prediction_fast.js
- multi_build_prediction_fast.js

### Integration benchmark

Same 20 seeded battles against Strategic AI v0.4.

- Wins: 11
- Losses: 8
- Draws: 1
- Search decisions: 190
- Posterior uses: 142
- Prior uses: 48
- Selected builds: 661
- Average builds: 3.478947
- Average probability coverage: 82.6601%
- Search evaluations: 950938
- Voluntary search switches: 42
- Search errors: 0
- Inference errors: 0
- Fallbacks: 0
- Turn-limited battles: 0

Normal execution times:

- Original v0.5: 73.456 seconds
- Basic cache: 50.769 seconds
- HP-independent cache: 43.274 seconds
- Lightweight cache: 37.360 seconds
- Optimized integration: 34.847 seconds

Optimized version:

- Approximately 2.108x faster than original normal execution.
- Approximately 52.56% reduction in total runtime.
- Approximately 1.742 seconds per battle.
- Damage cache hit rate: 86.0579%.
- Speed cache hit rate: 98.8521%.
- No cache evictions in the integration benchmark.

### Exact equivalence verification

- Battles: 20
- Decision checks: 190
- Candidate checks: 680
- Build checks: 661
- Mismatches: 0

The equivalence report uses a profiled original run of
74.047 seconds and reports 2.125x speedup.
Normal execution comparison is approximately 2.108x.

### Unit verification

- HP independence: 63468 checks.
- HP cache equality: 93972 checks.
- Lightweight cache equality: 6000 checks.
- Lightweight cache microbenchmark: 5.994x.
- Attack-turn equality: 10000 cases.
- Attack-turn outcomes: 57096 checks.
- Attack-turn microbenchmark: 1.537x.
- Mutation protection and LRU behavior verified.

### Known limitations

- Integration equivalence covers only the tested teams and seeds.
- Competitive strength requires larger independent benchmarks.
- Posterior build probabilities may remain stale after newly
  revealed items or abilities until additional evidence is processed.
- Enemy HP uses a midpoint estimate.
- Consumed items and unknown items require better distinction.
- Candidate builds and move hypotheses are incomplete.
- Second-turn search can be optimistic across hidden builds.
- Status moves, setup moves and complex damage mechanics are incomplete.
- Team preview selection is not yet strategic.
- Full Battle Revolution rule compatibility is not verified.
- Parallel simulation and self-learning are not implemented.
- Some comparison tests require locally generated logs.

### Next development steps

1. Deterministic parallel battle simulation using worker_threads.
2. Compare sequential and parallel battle results.
3. Benchmark worker counts and memory consumption.
4. Expand v0.5 strength validation.
5. Implement v0.6 status moves, setup and board control.
6. Implement v0.7 team selection and selection pressure.
7. Implement v0.8 opponent action prediction.
8. Develop comprehensive strategic AI and self-play learning.
9. Integrate with Project U.I. after independent validation.



## STEP 116-135: Parallel simulation and isolated Pokemon knowledge

### Completed

- Parallel battle execution using worker threads.
- Default worker count: 8.
- Generic battle task and agent factory.
- Persistent JSONL battle results.
- Batch interruption and resume.
- Result integrity and duplicate protection.
- Battle statistics analysis.
- SQLite Pokemon knowledge database.
- Read-only research query interface.
- Knowledge quality and evidence management.
- Manual approval and revocation.
- Knowledge audit history.
- Optional chat gateway, disabled by default.

### Verified results

- Strategic batch: 100 battles.
- V05: 53 wins.
- V04: 47 wins.
- Draws: 0.
- Search and inference errors: 0.
- Fallbacks: 0.
- Limited battles: 0.
- Batch execution: approximately 45.4 seconds.
- Peak RSS: approximately 2134 MB.
- Initial knowledge database: 73728 bytes.
- Production approved claims: 0.
- Production chat gateway: OFF.

### Isolation policy

- Pokemon knowledge must remain independent of Project U.I.
- Never automatically copy Pokemon research into ui_memory.db.
- Research queries are not approved chat knowledge.
- Knowledge states: research, review, approved, revoked.
- Only manually approved claims may pass the chat gateway.
- Revoked claims cannot be retrieved through the gateway.
- The gateway defaults to OFF after process restart.
- Disabled gateway does not open the knowledge database.
- Database failures return no knowledge.
- Main Project U.I. integration remains deferred.

### Known limitations

- Manual approval actor is not authenticated.
- Knowledge correctness is not automatically verified.
- Gateway disconnection cannot erase previously retrieved data.
- Main chat memory-write restrictions are not yet enforced.
- Full battle task definitions are not persisted in the manifest.
- Engine version is supplied by the caller.
- Stale batch locks may require manual recovery.
- Enemy statistics describe decisions, not Pokemon win rates.
- The 100-battle result does not establish V05 superiority.
- Self-learning and team optimization remain unimplemented.

### Next development

1. Resume strategic AI development independently.
2. Improve status moves, setup moves and board control.
3. Develop strategic AI V06.
4. Benchmark against previous AI versions.
5. Improve team selection and opponent prediction.
6. Implement self-play learning and team optimization.
7. Integrate with Project U.I. only after explicit approval.



## STEP 137-163: Strategic AI v0.6 foundations

### Development status

- Strategic AI v0.5 remains the stable baseline.
- v0.6 foundation modules have been implemented separately.
- No v0.6 agent has been connected to the production simulator.
- All 17 v0.6 foundation test scripts passed.
- These results establish unit-level correctness only.
- Competitive strength improvement has not yet been measured.

### Implemented modules

#### Board evaluation and setup

- boost_value.js
- board_value_v06.js
- status_move_effects.js

Features:

- Gen IV stat stage multipliers and stage limits.
- HP-adjusted boost valuation.
- Physical and special attack profile adjustment.
- Calm Mind, Swords Dance, Dragon Dance.
- Nasty Plot, Bulk Up, Agility and non-Ghost Curse.
- Standard immediate recovery moves.
- Provisional board evaluation coefficients.
- Roost timing effects remain unsupported.

#### Turn prediction and status mechanics

- turn_prediction_v06.js
- status_residual.js
- status_action.js
- sleep_prediction.js
- status_action_v06.js
- status_switch_v06.js
- status_infliction.js
- turn_prediction_v06_integrated.js
- end_turn_v06.js
- turn_prediction_v06_full.js

Features:

- Probability-based action order and damage outcomes.
- Damage recalculation after stat changes.
- Recovery before or after incoming damage.
- Paralysis, freeze and sleep action probabilities.
- Normal sleep, Rest sleep duration and Early Bird.
- Gen IV Magic Guard paralysis behavior.
- Burn, poison and escalating toxic damage.
- Toxic counter reset on switching.
- Status infliction and basic immunity checks.
- Weather damage and weather-related abilities.
- Leftovers, Black Sludge and status orbs.
- Lum Berry and Chesto Berry.
- Shed Skin probability branches.
- Weather suppression.
- Corrected toxic rounding in end_turn_v06.js.

#### Field control and hazards

- field_control_v06.js
- hazard_value_v06.js
- hazard_removal_v06.js

Features:

- Stealth Rock, Spikes and Toxic Spikes.
- Hazard layer limits.
- Haze stat stage reset.
- Reserve Pokemon hazard pressure evaluation.
- Rapid Spin hazard removal.
- Grounded Poison Pokemon Toxic Spikes absorption.
- Provisional future entry probability of 0.7.

#### Move restrictions

- move_restriction_v06.js

Features:

- Gen IV Taunt duration branches: 3-5 turns.
- Gen IV Encore duration branches: 4-8 turns.
- Status move restriction.
- Encore move override.
- Last move and PP validation.
- Restriction expiration and switch reset.
- Oblivious does not prevent Taunt in Gen IV.
- Mental Herb does not cure Taunt or Encore in Gen IV.

#### Screens

- screen_control_v06.js

Features:

- Reflect and Light Screen.
- Standard duration of 5 turns.
- Light Clay duration of 8 turns.
- Item suppression and Klutz handling.
- Physical and special damage separation.
- Critical and fixed damage bypass.
- Screen expiration and removal.
- Damage calculator field adapter.

#### Switching and forced switching

- switch_control_v06.js

Features:

- Shared switch-out and switch-entry prediction.
- Roar and Whirlwind priority of -6.
- Uniform probability branches over eligible reserves.
- Stat stage and move restriction reset.
- Toxic counter reset.
- Natural Cure on switching out.
- Entry hazard damage and Toxic Spikes absorption.
- Entry status and immediate berry consumption.
- Suction Cups, Soundproof and Ingrain checks.
- Basic Mold Breaker interaction.
- Entry KO detection and pending action cancellation flag.

### Known limitations

- Individual mechanics are not yet fully integrated.
- Existing hazard evaluation requires Gen IV parity review.
- Magic Guard Toxic Spikes immunity needs correction.
- Toxic rounding differs between the legacy residual module
  and the corrected end-turn module.
- Exact inter-Pokemon residual event order is not implemented.
- Weather and screen duration tracking require integration.
- Accuracy and evasion stage effects remain incomplete.
- Critical hits and secondary attack effects remain incomplete.
- Confusion and several other volatile effects remain unsupported.
- PP consumption and Struggle transitions remain incomplete.
- Encore and Taunt interaction requires engine parity testing.
- Entry abilities such as Intimidate and Sand Stream
  are not implemented in the shared switch predictor.
- Entry KO replacement chains are not implemented.
- Brick Break screen removal timing is not integrated.
- Rapid Spin substitute and other special cases need review.
- Hazard entry order and absorption require engine validation.
- Opponent reserve information must remain observation-safe.
- Move legality and complete Battle Revolution rule parity
  are not yet established.
- Evaluation weights are provisional.
- No self-learning or knowledge approval is performed.

### Next development phase

1. Integrate field control into the v0.6 turn predictor.
2. Integrate move restrictions and screen timing.
3. Integrate voluntary and forced switching.
4. Correct identified Gen IV mechanics discrepancies.
5. Implement whole-team board evaluation.
6. Implement multi-action and two-turn prediction.
7. Connect a separate StrategicAgent v0.6.
8. Validate against Pokemon Showdown Gen IV engine.
9. Benchmark against frozen StrategicAgent v0.5.
10. Optimize performance and validate on held-out teams.

### Isolation policy

- Preserve v0.5 as a rollback baseline.
- Do not modify the main Project U.I. application.
- Do not modify the main conversation memory database.
- Keep Pokemon research data and approved knowledge separate.
- Pokemon chat gateway remains disabled by default.
- Do not commit local databases, logs or temporary backups.
- Do not approve knowledge automatically.



## STEP 164-184: Strategic AI v0.6 switch mechanics checkpoint (2026-11-28)

### Completed
- Field and hazard prediction integration.
- Reflect, Light Screen, Brick Break and Rapid Spin.
- Taunt, Encore and move restrictions.
- Party state and reserve management.
- Voluntary and forced switching.
- Fainted Pokemon replacement.
- Entry hazards and Toxic Spikes correction.
- Entry abilities and weather activation.
- Intimidate, Download and Trace handling.
- Entry ability ordering and speed ties.
- Weather suppression and effective weather.
- Resolved ability damage calculation.
- Pursuit interception before switching.
- Selected replacement preservation after Pursuit KO.
- Pursuit integration with entry abilities and hazards.
- Gen 4 Pursuit interception eligibility correction.
- Paralysis bypass during Pursuit interception.
- Sleep and freeze interception exclusion.
- Truant interception eligibility check.
- Pursuit interception accuracy correction.

### Latest implementation entry point
- src/turn_prediction_v06_pursuit_corrected.js
- src/turn_prediction_v06_pursuit_corrected_base.js
- src/pursuit_interception_v06_corrected.js
- src/pursuit_switch_v06_corrected.js
- src/pursuit_eligibility_v06.js

Earlier implementations are retained for regression comparison.

### Validation
- STEP 183-A: PASS.
- STEP 183-E: PASS.
- STEP 183-F: PASS.
- Regression tests: 34/34.
- Failed tests: 0.
- Regression duration: 9.7116084999999988 seconds.
- Report: benchmarks/v06_switch_regression.json.
- Gen 4 Pokemon Showdown source inspected.
- Full differential engine testing is not complete.

### Known limitations
- Pressure PP handling requires further engine verification.
- Choice item locking requires further verification.
- Sleep recovery and Truant turn lifecycle are incomplete.
- Simultaneous switch ordering remains approximate.
- Forced entry ability timing has unresolved edge cases.
- Weather duration and global residual ordering are incomplete.
- Full move, item and ability coverage is not complete.
- Strategic AI v0.6 is not yet a completed competitive agent.
- No v0.6 strength benchmark has been completed.
- Strategic AI v0.5 remains the established baseline.

### Isolation
- Project U.I. main application unchanged.
- Existing personal memory databases unchanged.
- Pokemon knowledge remains isolated.
- No automatic knowledge transfer.
- Previous local backup files remain untracked.

### Next development phase
Temporarily prioritize Battle Revolution integration.

Build a separate integration module for:
1. Dolphin environment verification.
2. Battle state acquisition.
3. Controller input.
4. Battle state normalization.
5. Strategic AI decision bridge.
6. Local battle automation.
7. Gemini decision and commentary integration.
8. Project U.I. voice commentary.
9. Controlled online friend battle verification.

Start with read-only state acquisition.
Do not assume real-game connectivity is already functional.
Keep the simulator and real-game adapter independent.
Preserve the ability to disable the Pokemon feature.

Resume v0.6 strategic development after the integration checkpoint.

## STEP 185-242: Dolphin integration checkpoint

### Objective
Connect the Generation IV strategic battle AI to Pokemon Battle
Revolution through Dolphin using visible game information only.

### Implemented
- Dolphin window capture and normalized 1000x800 viewport.
- Keyboard controller with foreground and enable guards.
- Battle command, move, switch and switch confirmation recognition.
- Move cursor navigation and execution.
- Battle screen transition observation.
- Preliminary own HP, enemy HP and Pokemon recognition.
- Pre-battle six-Pokemon stats and move image scanning.
- Stats, identity, ability, item, move and PP recognition.
- Team scan, manual overrides, resolution and AI input conversion.
- Dedicated Dolphin strategic agent generated from v0.5.
- Hidden Power type and power support.
- Decision guard and offline screenshot replay.

### Manual supplements
- Tyranitar actual level 50 stats.
- Hidden Power type and power for three team members.
- Unrecognized fields must not be silently guessed.

### Validation
- Hidden Power calculation and damage adapter: PASS.
- Dolphin strategic agent: 6/6 scenarios.
- Search errors, inference errors and fallbacks: zero in those tests.
- Average synthetic decision time: 522.9 ms.
- Decision guard: 10/10.
- Saved screenshot replay: 3/3.
- Average replay decision time: approximately 111 ms.
- Enemy HP sensitivity: five distinct Earthquake scores
  across five tested HP values.
- Controller operations during replay: zero.

### Local data
Runtime data is excluded from Git.
Recognition templates are backed up under:
data/dolphin/checkpoint_backups/

Restore template directories into data/dolphin/.
Screenshots, team data and manual overrides remain local.
Template backup alone does not reproduce all replay tests.

### Limitations
- Recognition is restricted to the current template library.
- Own battle HP digit coverage is incomplete.
- PP recognition is not fully validated for changing live PP.
- Enemy HP is approximate.
- Unknown Pokemon and nicknames require further handling.
- Status, boosts, weather and battle history are incomplete.
- Replay uses assumed bench HP and initial PP.
- Equal scores at 100 and 82 percent HP in the initial replay
  remain unexplained; later HP sensitivity was confirmed.
- Strategic AI v0.6 is not yet integrated.
- Autonomous execution is not authorized.
- No complete autonomous battle has been demonstrated.
- Main Project U.I. and its memory remain unchanged.

### Next work
1. Live screenshot to AI decision in read-only mode.
2. Complete battle-state and legal-action verification.
3. Guarded move and switch execution.
4. Turn progression and persistent battle state.
5. Forced replacement and battle-end handling.
6. Offline autonomous battle validation.
7. Team selection and commentary integration.
8. Consensual private online testing after offline validation.



## STEP 69N-EI-7 - First guarded live battle completed

Date: 2026-11-29

### Current milestone

The first guarded stepwise offline COM battle in Pokemon
Battle Revolution (RPBJ01) has been completed.

- Generation 4 singles, six-to-three, level 50.
- Battle outcome: LOSS, automatically verified.
- Nine action ledger entries reconciled.
- Pending actions: zero.
- No automatic retries.
- Controller disabled after execution.
- Full autonomous battle loop remains unimplemented.

### Completed integration

- Live screenshot acquisition with explicit PID and HWND.
- Strict viewport geometry and foreground verification.
- Dynamic battle cursor recognition and navigation.
- Own and enemy Pokemon recognition.
- Own HP digit recognition and approximate enemy HP.
- Move identity and changing PP recognition.
- Guarded move execution and duplicate prevention.
- Durable SQLite action ledger.
- Forced replacement and dynamic party-slot mapping.
- Read-only next-turn session generation.
- Robust action selection for uncertain enemy HP.
- Enemy burn recognition and AI status propagation.
- Gen 4 burn damage and residual calculation.
- Heatproof and Magic Guard residual handling.
- Save-state restoration and live board revalidation.
- Loss and battle-end screen recognition.
- Terminal screen execution blocking.
- Structured completed-battle record.

### Final battle record

Local evidence:
data/dolphin/live/step69nei6_battle_completed.json

Final own Pokemon: Tyranitar, 46/207 HP before action.
Final enemy: Bronzong, approximately 31.72% HP, burned.

AI selected Crunch:
- Crunch: 0.4106884386740891
- Fire Punch: 0.37195362957445
- Stone Edge: 0.2964061382824459

These scores are board evaluation values, not win rates.

Crunch was submitted but not executed.
Enemy Bronzong acted first with Gyro Ball.
Quick Claw activation was confirmed by the user.
Tyranitar fainted and the battle ended in defeat.
Final PP consumption remains unverified.

### Action ledger history

1. Outrage
2. Switch to Bronzong
3. Earthquake
4. Earthquake
5. Earthquake
6. Switch to Tyranitar
7. Crunch
8. Fire Punch
9. Crunch

All nine actions are RECONCILED.
Reconciliation does not imply successful move execution.

### Validation results

- PP execution verification: 12/12.
- PP negative tests: 6/6.
- PP regression: 236 checks.
- Burn calculation and residual regression: PASS.
- AI determinism: PASS.
- Status execution guard: 3/3.
- Status negative tests: 12/12.
- Restored live board: 3/3.
- Restored PP verification: 12/12.
- Loss recognition: 3/3.
- Battle-end recognition: 45/45.
- Other result frames: 42/42.
- Legacy battle regression: 145.
- Terminal execution blocking: 48/48.

### Known limitations

- Victory screen recognition is not implemented.
- Recognition is template-dependent.
- Other colosseums are not validated.
- Own status recognition is not implemented.
- Enemy exact HP remains unknown.
- Enemy ability, speed and build inference are incomplete.
- Quick Claw activation was user-confirmed, not recognized.
- Move events and action order are not fully recognized.
- Historical damage is not yet used for persistent inference.
- Opponent inference is rebuilt between live decisions.
- Terminal strategy evaluation requires validation.
- Burn residual support is not complete status simulation.
- Shared fast attack prediction modules were modified.
- Full simulation regression beyond tested cases is pending.
- Strategic AI v0.6 is not integrated into the live agent.
- Full autonomous execution remains unimplemented.

### Next phase: battle information infrastructure

Priority is persistent battle information, not immediate
expansion of controller automation.

1. Design a shared battle information schema.
2. Separate observed, confirmed and inferred information.
3. Preserve ordered battle events and their evidence.
4. Persist opponent inference across turns.
5. Infer ability and defensive stats from damage history.
6. Recognize move, item and ability activation events.
7. Track action order and speed constraints.
8. Track weather, boosts and field conditions.
9. Improve terminal strategy and win-condition evaluation.
10. Expose decision reasoning and uncertainty.

Specific investigation:
Fire Punch reduced enemy Bronzong from full HP to
approximately 31.72%, including possible residual damage.
Heatproof compatibility must be checked against damage
ranges, critical hits and other possible modifiers.

Do not treat Heatproof as excluded without validation.

### Resume instructions

The completed battle must not be resumed as a live battle.
Do not resubmit any of the nine reconciled actions.
Start the next development phase with read-only analysis.

Local screenshots, SQLite databases, team data, backups
and runtime JSON evidence must remain outside Git unless
explicitly reviewed and approved.

## BI-003E - Mechanics Knowledge Foundation

### Current checkpoint

BI-001, BI-002, BI-003 and the BI-003E knowledge
foundation have been implemented and locally validated.

The next implementation step is BI-004:
SQLite battle information persistence.

### Battle information foundation

New package: battle_information/

- Typed battle records and observations.
- Evidence provenance and certainty.
- Immutable event payloads.
- Deterministic event serialization and hashing.
- Event validation and context validation.
- Event-driven battle state reducer.
- Idempotent duplicate event handling.
- Conflicting event identity rejection.
- Separate action submission and execution verification.
- Enemy exact HP and PP privacy boundaries.

Specification:
docs/BATTLE_INFORMATION_SPEC.md

### Mechanics knowledge foundation

Specification:
docs/GEN4_MECHANICS_SPEC.md

Generators:
pokemon_knowledge/tools/generators/

Runtime probes:
pokemon_knowledge/probes/

Regeneration evidence:
pokemon_knowledge/reports/regeneration_comparison.json

Nine generators reproduced all 79 generated files
with byte-identical results.

Generated data remains under data/pokemon_knowledge/
and is excluded from Git.

### Validation baseline

Previously recorded regression counts:

- Battle information: 124 tests.
- Mechanics: 65 tests.
- Residual order: 19 tests.
- Total: 208 tests.

Final regression commands completed successfully
during BI-003E-7D-1.

The final output excerpt did not include individual
test counts, so the counts above refer to the
previously recorded baseline.

### Mechanics validation boundaries

- Structural records: 930.
- Effect occurrences: 2880.
- Callback occurrences: 1104.
- Coverage dimensions: 11.
- Coverage cells: 10230.
- Partial Showdown validation: 12 records.
- Fully verified records: 0.
- Independent external validation: NOT_ASSESSED.

Inventory coverage does not establish mechanics correctness.

Known issues include paralysis speed rounding,
inconsistent toxic damage formulas, incomplete active
residual processing and incomplete v0.6 integration.

Do not interpret Quick Claw activation as ordinary
speed-order evidence.

### Next step: BI-004

Implement a separate SQLite battle information store.

Required capabilities:

1. Schema versioning.
2. Battle record persistence.
3. Evidence and observation persistence.
4. Ordered event persistence.
5. Event-to-evidence relationships.
6. Transactional writes.
7. Idempotent duplicate handling.
8. Conflicting duplicate rejection.
9. Deterministic state replay.
10. State checkpoints and integrity validation.
11. Read-only export for future Node.js integration.
12. Isolated temporary database tests.

Reuse the existing battle_information package.

Do not modify the existing Dolphin action ledger.
Do not resume the completed live battle.
Do not authorize real-game input.

### Subsequent steps

BI-005: Historical completed-battle import.
BI-006: Typed evidence and Bayesian inference integration.
BI-006V: Independent mechanics verification.
BI-007 onward: Observation and mechanics integration.

Preserve the v0.5 optimized inference foundation
and review v0.6 mechanics for incremental reuse.

## BI-004: Persistent Battle Information

BI-004 implementation and integration verification are complete.

Next stage: BI-005, completed Dolphin battle import.

Read docs/BATTLE_INFORMATION_SPEC.md, BI-004 section,
before implementing the importer.

Confirmed regression results:

- Python battle information: 262 PASS.
- Node.js reader: 11 PASS.
- Gen4 mechanics and residual ordering: 84 PASS.
- Cumulative total: 357 PASS.

The existing action ledger is unchanged.
The production battle information database does not exist.
All database tests used temporary databases.

The existing completed battle must not be resumed or replayed
through emulator input.

Use the existing battle_information package and reducer.
Do not replace working inference or strategy modules.

The diagnostic exporter is not an AI-ready projection.
All execution and AI-readiness flags remain false.

The BI-005 importer must preserve evidence provenance,
uncertainty, historical observations and action verification.

The Git commit containing this section records the BI-004
implementation baseline. Verify HEAD and remote synchronization
before continuing.

## BI-005 Historical Battle Import

### Implementation

- Imported the completed offline Dolphin battle.
- Battle outcome: LOSS, verified.
- One battle, 62 events, 31 observations, 5 evidence records.
- Nine historical actions retained.
- Seventeen unique session history entries retained.
- Three cumulative session snapshots retained.
- Seven actions linked by decision ID.
- Operations 5 and 9 have no direct session history link.
- Final action was submitted but Crunch was not executed.
- Final PP consumption remains unknown.
- Three PP transitions explicitly verified.
- One additional PP transition recorded but not explicitly verified.
- Two own-side switches verified.
- Historical actions do not fabricate missing lifecycle events.

### Observed battle facts

- Own Garchomp: 0/184 HP, fainted.
- Own Bronzong: 0/174 HP, fainted.
- Own Tyranitar: 0/207 HP, fainted.
- Enemy Garchomp: last observed HP range 0-15%.
- Enemy Tyranitar: last observed HP range 0-15%.
- Enemy Bronzong: last observed HP 31.72%, burn.
- Enemy Bronzong item: Quick Claw, user confirmed.
- Enemy Bronzong move: Gyro Ball, manually verified.
- Enemy abilities and exact HP remain unknown.
- Enemy fainting is not inferred from disappearance.
- Quick Claw activation is not normal speed evidence.
- HP differences are not automatically direct damage.
- Last observed PP is not necessarily current PP.

### Storage and compatibility

- ACTIVE_POKEMON_OBSERVED represents observed active identity,
  without inventing a switch or faint event.
- Active identity changes invalidate stale observations.
- Unknown event, observation and evidence timestamps use None
  in Python, null in JSON and empty strings in SQLite columns.
- No fabricated timestamps are used.
- Battle record creation metadata uses the completed record time.
- Event sequence is independent of timestamps and turn numbers.
- Database table definitions remain unchanged.
- Database, schema and export versions remain 1 for this
  pre-production development stage.
- Older readers may reject new events or null timestamps.
- Backward compatibility with older readers is not guaranteed.
- Existing known-timestamp records remain supported.
- Version negotiation and migration policy must be finalized
  before production deployment.

### Validation

- Real battle saved and restored using temporary SQLite.
- Checkpoints at sequences 1, 31 and 62 verified.
- Duplicate imports do not change the database.
- Python and Node diagnostic exports matched.
- SQLite integrity and foreign key checks passed.
- Original action ledger and historical sources preserved.
- Production database not created.
- No emulator operations performed.

### Limitations

- Importer currently targets the recorded completed battle.
- General-purpose multi-battle import is not implemented.
- Raw historical observations are diagnostic, not AI-safe inputs.
- No inference or execution authorization is granted.
- Local real-battle regression tests require original fixtures.
- Missing local fixtures cause those tests to be skipped.
- Source files and frame evidence are not bundled into Git.
- Independent cartridge/PBR mechanics validation remains pending.

## BI-006 Opponent Inference Requirements

### Objective

Reuse the existing Bayesian opponent inference engine.
Integrate typed battle observations without exposing hidden
opponent information or treating uncertainty as confirmed fact.

### Candidate priors

- IV 31 is the baseline candidate for competitive builds.
- IV 30 and other near-perfect IVs must remain candidates.
- Lower IVs must not be excluded without valid evidence.
- Hidden Power may require deliberate IV adjustments.
- Gen4 Hidden Power type and power constraints must be evaluated
  jointly across all six IVs.
- Minimum Speed IVs, including 0 and 1, may be intentional.
- Low Speed can support Trick Room, Gyro Ball, Payback,
  slow pivoting and weather activation strategies.
- Low Attack IVs may be intentional for special attackers.
- Candidate priors must depend on species, role and moves.
- Do not assign arbitrary calibrated probabilities without data.
- Observations must be able to override initial priors.

### Evidence and Bayesian updates

- Infer ability, item, nature, IVs, EVs and stats jointly.
- Damage likelihood must consider random rolls, critical hits,
  abilities, items, weather, status, boosts and field effects.
- Preserve HP percentage precision and HP intervals.
- Separate direct damage from residual damage and recovery.
- PP consumption does not prove hit or move effect.
- Action order must consider priority, Trick Room,
  Quick Claw and other order-changing mechanics.
- Quick Claw activation must not constrain ordinary Speed order.
- Unknown observations must not become hard exclusions.
- Avoid double-counting repeated or overlapping observations.
- Preserve evidence identity and historical battle context.
- Contradictory evidence must remain diagnosable.
- Posterior confidence must not be presented as verified fact.

### Development sequence

- BI-006A: Audit existing inference engine and interfaces.
- BI-006B: Candidate priors and competitive IV assumptions.
- BI-006C: Hidden Power candidate constraints.
- BI-006D: Slow-build and Speed-order candidate handling.
- BI-006E: Damage-based ability and item inference.
- BI-006F: Action-order evidence and exception handling.
- BI-006G: Multi-observation Bayesian updates.
- BI-006H: Accuracy, performance and contradiction tests.
- BI-006V: Independent Gen4 mechanics verification.

No live execution integration is authorized by BI-006.

<!-- BI-006B-COMPLETION -->
## Latest handoff - BI-006B

Implementation checkpoint: BI-006B-6J-10C.

The expanded enemy inference foundation is implemented and
the scoped 26-test regression suite passes.

Read the BI-006B section of docs/BATTLE_INFORMATION_SPEC.md
for architecture, benchmark results, known limitations,
and deferred regression issues.

Do not repeat candidate generation, Hidden Power exploration,
compression, historical HP fixes or contradiction fallback
unless a new regression is found.

Resume by reviewing remaining BI-006 mechanics and evidence
integration requirements before BI-007.

The live AI still uses its existing inference path.
Do not enable the new estimator or compression globally
without an explicit integration validation step.

Preserve the action ledger and historical battle.
Do not resume the completed battle or send emulator inputs.

## BI-006D - Generation IV speed and action-order inference

### Status

Implementation and scoped regression validation completed.
Safe live inference is enabled by default.
Automatic live action-order probability updates remain deferred
until observation completeness and candidate coverage are verified.

### Mechanics implementation

- Generation IV effective Speed calculation.
- Integer rounding and stat-stage handling.
- Paralysis and Quick Feet.
- Choice Scarf, Iron Ball, Macho Brace and Power items.
- Swift Swim, Chlorophyll and weather suppression.
- Tailwind, Slow Start and Unburden.
- Embargo, Gastro Acid and Klutz interaction.
- Trick Room and move priority.
- Stall, Lagging Tail and Full Incense.
- Quick Claw and Custap Berry activation handling.
- Unresolved activation combinations are deferred.
- Legacy mechanics remain available explicitly.

### Reference validation

- 128,700 initial Speed reference comparisons.
- 795,600 extended Speed context comparisons.
- 819,000 additional suppression-context Speed comparisons.
- Total: 1,743,300 Speed comparisons against Pokemon Showdown.
- 210 suppression and 210 order-modifier comparisons.
- 890 action-order reference battles.
- 742 deterministic order comparisons.
- 100 Speed ties and 48 deferred reference cases.
- No reported mismatch in the validated deterministic cases.

Reference validation uses Pokemon Showdown Generation IV.
It is not independent cartridge or Battle Revolution verification.
Some mechanics probes use directly injected battle states
or artificial ability and species combinations.

### Observation and historical replay

- BattleState records relevant volatile effects.
- Item removal is represented by an empty item string.
- Item loss and order activation metadata are retained.
- Own and enemy observations are captured before moves.
- Historical item cache fallback has been removed.
- Item attribution distinguishes the affected Pokemon
  from another Pokemon's item effect.
- Historical HP, status, boosts and known item/ability
  are used during evidence replay.
- Deferred evidence is retained with diagnostic reasons.
- Adaptive Hidden Power inference exposes deferred diagnostics.
- Repeated equivalent observed-order conditions are deferred.
- Evidence IDs continue to prevent identical-ID duplication.

### Bayesian inference

- Generation IV observed-order candidate evaluation.
- Candidate-specific ability and item resolution.
- Candidate-specific weather suppression.
- Unresolved candidates prevent probability updates.
- Unconfirmed candidate coverage prevents probability updates.
- Contradictory evidence does not replace the previous distribution.
- Historical replay preserves deferred evidence diagnostics.
- Repeated equivalent conditions do not repeatedly multiply
  the posterior probability.

### Live integration and AI safety

LiveEnemyInference defaults to gen4-observed.

Legacy order inference requires explicit selection.

The current live input adapter deliberately sets:

- candidateCoverageConfirmed = false
- completeEffectHistory = false
- ownTailwind = null
- enemyTailwind = null
- trickRoom = null

Consequently, live order observations cannot currently authorize
a Bayesian probability update through the default path.

Damage inference remains available.

StrategicAgentDolphin uses the posterior evidence guard.
Stored evidence count alone does not authorize posterior use.
Deferred and contradictory evidence counts are excluded.

No Dolphin input authorization has been added.

### Final validation

BI-006D-9G-1:

- 37 JavaScript files passed syntax validation.
- 24/24 scoped regression scripts passed.
- Total elapsed time: 12.946 seconds.
- All six protected database and sidecar paths unchanged.

BI-006D-9G-2:

- Four additional mechanics scripts completed.
- Audit command reached its completion marker.
- Detailed audit output was not retained in the conversation.

BI-006D-9G-3:

- Safe default mode implemented.
- Explicit legacy compatibility preserved.
- 10/10 scoped regression scripts passed.
- StrategicAgentDolphin safe default verified.

These are scoped validations, not a complete repository test run.

### Known limitations

- Automatic candidate coverage verification is not implemented.
- Complete action-queue-time observation is not established.
- Live order inference therefore remains deferred by default.
- Unknown historical items and abilities may still depend on
  subsequently generated candidate configurations.
- Historical HP fallback remains limited when HP is unknown.
- Item and ability transitions are not fully modeled.
- Baton Pass volatile-effect transfer requires further validation.
- Quick Claw and Custap Berry historical activation handling
  is not complete.
- Repeated-order protection is conservative condition matching,
  not a complete statistical correlation model.
- Useful repeated random Speed-tie observations may be deferred.
- Legacy inference does not receive the same repetition protection.
- Different but correlated conditions may still over-update.
- Applied evidence is not necessarily informative evidence.
- Candidate probabilities are not empirically calibrated.
- Full AI decision quality and performance remain unverified.
- Previously identified baseline regression failures remain
  assigned to BI-010.
- No new Dolphin battle or autonomous operation was performed.

### Next development phase

BI-006E:

Review existing damage calculation and inference implementation.

Focus on:

- Ability and held-item damage modifiers.
- Weather, status, boosts and field modifiers.
- Critical hits and damage-roll distributions.
- Historical observation consistency.
- Candidate coverage and uncertainty.
- Reuse of existing Generation IV damage calculation modules.

Start with read-only source inspection.

Subsequent phases:

- BI-006F: remaining action-order exceptions and coverage.
- BI-006G: multi-observation consistency.
- BI-006H: inference accuracy, performance and conflict handling.
- BI-006V: independent mechanics validation.
- BI-007: HP ranges and damage decomposition.
- BI-008: observation and event recognition.
- BI-009: read-only AI input integration.
- BI-010: strategic AI and full regression validation.
- BI-011: persistence and documentation.
- BI-012: separate guarded offline integration.

Do not resume the previously completed Dolphin battle.
Do not modify the existing action ledger or production battle
information database during inference development.


---

## BI-006E Interim Checkpoint - Through E-7D-5

### Checkpoint status

- BI-006E-1 through E-7D-5 implemented.
- BI-006E-SAVE-1 validation completed.
- This is an interim checkpoint, not final BI-006E completion.
- Next development step: BI-006E-7E.
- Existing live damage inference remains on its previous route.
- No Dolphin execution or autonomous battle operation was enabled.

### Damage calculation foundation

- Gen IV damage mechanics investigated using existing calculation
  libraries and controlled reference fixtures.
- Ability and held-item effects investigated.
- Canonical ability and item names preserved for calculation.
- Embargo and Gastro Acid handled through explicit effect context.
- Unknown suppression state causes conservative deferral.
- Weather, Reflect, Light Screen, Gravity and Trick Room
  represented through explicit field context.
- Unsupported or incomplete calculation contexts are deferred.
- Damage distributions preserve repeated damage-roll frequencies.
- Single-hit, fixed-damage and immunity distribution modes supported.
- Multi-hit and unsupported mechanics remain outside current scope.

### New modules

- src/gen4_damage_effect_context.js
  - resolveDamageEffectContext
  - Explicit ability and item suppression handling.

- src/gen4_damage_field_context.js
  - resolveDamageFieldContext
  - Explicit weather and field state validation.

- src/gen4_damage_distribution.js
  - buildDamageDistribution
  - getDamageLikelihood
  - Damage-roll frequency and likelihood calculation.

- src/gen4_enemy_item_candidates.js
  - Staged held-item candidate generation.
  - Stage 0: common and role-relevant candidates.
  - Stage 1: broader species and move-related candidates.
  - Stage 2: Gen IV Dex item candidates and empty item.
  - Known empty item is distinct from unknown item.
  - Candidate priors are heuristic.

- src/gen4_item_build_expansion.js
  - expandItemBuilds
  - Joint build and item candidate expansion.
  - Base probability mass preserved.
  - Candidate budget enforced without silent truncation.

- src/gen4_observed_damage.js
  - predictObservedDamage
  - Explicit critical-hit and effect context.
  - Restricted supported move scope.

- src/gen4_observed_damage_inference.js
  - updateBuildsFromObservedDamage
  - Exact received-damage likelihood.
  - Candidate coverage and context guards.
  - Contradictions preserve the prior.

- src/gen4_adaptive_item_belief.js
  - AdaptiveItemBelief
  - Diagnostic exploration separated from formal posterior.
  - Stage 0 to Stage 2 expansion.
  - Default candidate budget: 20000.
  - Historical item and ability transition guard.
  - Unknown item coverage does not authorize formal updating.
  - Diagnostic success does not establish candidate completeness.

- src/gen4_historical_damage_context.js
  - resolveHistoricalHP
  - createHistoricalSnapshot
  - resolveHistoricalDamageContext
  - HistoricalStateTimeline
  - Integer displayed HP, exact HP and explicit HP ranges.
  - Historical item, ability, status and boosts restoration.
  - Unknown historical item and ability require explicit continuity.
  - Timeline distinguishes reveal, unknown and observed change.
  - Snapshots are copied to prevent caller-side mutation.

- src/gen4_historical_damage_inference.js
  - updateHistoricalDamage
  - Received and dealt damage inference.
  - Marginalization over possible historical HP values.
  - Received damage matched against damage distributions.
  - Dealt damage matched against displayed HP transitions.
  - Default evaluation budget: 20000 calculations.
  - Unknown context and exceeded budget defer the update.
  - Contradictions preserve prior probabilities.
  - Zero reliability is deferred before contradiction evaluation.

### EnemyBelief integration

- src/enemy_belief.js updated.
- Existing legacy inference routes preserved.
- mechanics=gen4-observed:
  - Explicit observed received-damage inference.
- mechanics=gen4-historical:
  - damage: historical received-damage inference.
  - dealtDamage: historical dealt-damage inference.
- Existing evidence replay and transaction mechanisms reused.
- Duplicate evidence identity handling preserved.
- Historical snapshots supplied through evidence options.
- Current live damage route not switched to these new modes.
- AdaptiveItemBelief remains a separate experimental adapter.

### Confirmed validation results

- Adaptive item belief: 22 scenarios passed.
- Adaptive expansion verification:
  - 7 diagnostic contradictions resolved by Stage 1.
  - 0 Stage 2 resolutions demonstrated.
  - Diagnostic results did not authorize formal posterior updates.
- Historical damage context: 30 scenarios passed.
- Displayed HP reconstruction: 72114 comparisons passed.
- Historical damage inference: 24 scenarios passed.
- Historical belief integration: 15 scenarios passed.
- Integration test also reran the 24 inference scenarios.
- Final checkpoint syntax validation: 11 source files passed.
- Final checkpoint regression: 32 of 32 scripts passed.
- Regression elapsed time: 9.2782481 seconds.
- Git diff validation passed.
- Six protected database and sidecar paths unchanged
  during the checkpoint regression.

### Protected runtime paths

- data/dolphin/live/action_ledger.db
- data/dolphin/live/action_ledger.db-wal
- data/dolphin/live/action_ledger.db-shm
- data/battle_information/battle_information.db
- data/battle_information/battle_information.db-wal
- data/battle_information/battle_information.db-shm

### Known limitations and unresolved risks

1. Candidate coverage is not exhaustive.
   Stage 2 item coverage does not establish complete nature,
   IV, EV, ability or legal-build coverage.

2. Item and ability priors remain heuristic.
   Posterior probabilities are not empirically calibrated.

3. Historical continuity is not automatically established.
   A later item reveal does not prove earlier possession.
   A later ability reveal does not prove earlier ability state.

4. HistoricalStateTimeline is not yet automatically connected
   to live battle events or evidence capture.

5. Historical damage inference and adaptive item exploration
   are not yet integrated into one production inference route.

6. Existing EnemyBelief historical preprocessing may replace
   unknown historical item or ability with candidate state.
   Audit this interaction before enabling the historical route
   in live inference.

7. Historical HP alternatives currently use uniform weights.
   Sequential HP posterior tracking is not implemented.

8. Displayed HP reconstruction follows the existing Showdown
   display model. Dolphin gauge uncertainty requires its own
   explicit observation model.

9. Dealt damage inference currently accepts non-KO integer
   percentage transitions only. Exact and range-based dealt
   damage transitions remain unsupported.

10. HP-incompatible candidates currently cause conservative
    deferral rather than automatic candidate elimination.

11. Critical-hit uncertainty, multi-hit moves, residual damage,
    unsupported variable-power moves and incomplete mechanics
    contexts require further handling.

12. Ability activation state and item suppression semantics
    require additional verification for broader mechanics.

13. Candidate and evaluation budgets are count limits,
    not wall-clock latency guarantees.

14. Replay cost grows with evidence count.
    End-to-end latency and cumulative replay budgets have
    not yet been validated.

15. Repeated or correlated damage evidence may overstate
    posterior confidence. Event identity alone is not a
    complete statistical independence guarantee.

16. Regression success does not establish full Gen IV
    mechanics equivalence, strategic quality or Dolphin
    execution correctness.

17. Applied evidence count does not necessarily establish
    that evidence was informative.

18. Existing baseline failures outside the scoped regression
    remain deferred to the broader BI-010 audit.

### Next development step: BI-006E-7E

Begin with read-only inspection of:

- src/enemy_belief.js
- src/gen4_adaptive_item_belief.js
- src/gen4_historical_damage_context.js
- src/gen4_historical_damage_inference.js
- src/evidence_context.js
- src/battle_state.js
- src/battle_evidence.js
- src/live_enemy_inference.js
- src/agents/strategic_agent_dolphin.js
- Relevant posterior selection and refresh modules.

Recommended implementation sequence:

E-7E-1:
- Audit current candidate state versus historical state.
- Verify evidence snapshots cannot be silently overwritten.
- Review item and ability continuity provenance.
- Verify candidate identity and posterior replay semantics.

E-7E-2:
- Connect historical snapshot construction to evidence capture.
- Preserve unknown fields explicitly.
- Distinguish observation from inferred continuity.
- Do not automatically confirm candidate coverage.

E-7E-3:
- Integrate adaptive item diagnostics with historical inference.
- Rebuild from the original prior when candidate space changes.
- Do not splice new candidates into an existing posterior.
- Keep unsupported evidence deferred.

E-7E-4:
- Add opt-in live inference routing.
- Keep the existing production route until validation succeeds.
- Verify deferred and contradictory evidence cannot influence
  AI posterior selection incorrectly.

E-7E-5:
- Benchmark realistic build counts and historical replay.
- Measure Stage 0, Stage 1 and Stage 2.
- Measure one, five, ten and twenty evidence records.
- Record median, tail latency and evaluation counts.
- Check budget behavior and deterministic replay.

E-7E-6:
- Validate AI input and posterior selection.
- Run scoped integration and regression tests.
- Do not enable Dolphin input execution.

E-8:
- Final BI-006E audit.
- Update documentation and save to GitHub.
- Record remaining limitations before advancing to BI-007.

### Development safety rules

- Repository: kido6298-pixel/Project-UI-Pokemon
- Branch: develop
- Do not modify Project U.I. main application.
- Do not use hidden opponent information.
- Do not modify protected runtime databases.
- Do not resume the completed Dolphin battle.
- Do not submit or retry controller input.
- Do not use git add . or git clean.
- Stage only explicitly approved files.
- Preserve unrelated untracked files.
- Keep execution_authorized and ready_for_execution false.
- Combine PowerShell operations where practical.
- Check command exit codes before reporting PASS.


## BI-006E-7E Completion Record

Date: 2026-11-29

Repository: kido6298-pixel/Project-UI-Pokemon
Branch: develop

Baseline commit:
378412736bf368c06db9b35187815d71e88bc20e

### Current development status

- BI-006E-7E-1: PASS
- BI-006E-7E-2: PASS
- BI-006E-7E-3: PASS
- BI-006E-7E-4: PASS
- BI-006E-7E-5: PASS
- BI-006E-7E-6: PASS
- BI-006E-8-A: PASS

Implementation and scoped regression validation are complete.

This completion record supersedes the earlier recommended
BI-006E-7E implementation sequence.

GitHub publication remains pending.

### BI-006E-7E-1: Historical replay audit

- Audited historical state restoration.
- Audited candidate identity changes.
- Reproduced historical item overwrite risk using a synthetic
  inconsistent-state fixture.
- The synthetic fixture does not prove the same inconsistency
  occurs during ordinary live battles.
- Established the historical replay isolation requirements.

### BI-006E-7E-2: Historical state integration

- Historical damage evaluation receives independent candidate
  copies instead of candidates overwritten by current state.
- Historical HP, item, ability, status and boosts are resolved
  using historical snapshots.
- Added opt-in historical observation tracking.
- Captured pre-move historical snapshots.
- Preserved unknown historical fields explicitly.
- Added item and ability continuity resolution.
- Observation endpoints alone do not prove continuity.
- Transition coverage must be confirmed separately.
- Item and ability reveals are treated conservatively.
- Recorded historical candidate identity sets.
- Candidate identity changes defer incompatible evidence.
- Deferred or contradictory evidence preserves the previous
  valid probability distribution.

Historical continuity does not automatically become confirmed
merely because no transition was observed.

### BI-006E-7E-3: Adaptive item inference

- Added formal historical received/dealt damage replay.
- Historical evidence does not automatically trigger diagnostic
  item expansion.
- Candidate expansion rebuilds the original prior.
- Existing posterior mass is not transferred into new candidates.
- Candidate lineage and deterministic identity are preserved
  where applicable.
- Stage transition metadata records retained, added and removed
  candidates and prior probability mass.
- Unknown item coverage remains unconfirmed.
- Candidate expansion does not establish complete coverage.
- Unsafe historical transitions defer formal evaluation.
- Candidate budget violations block formal evaluation.
- Oversized fallback candidates remain diagnostic only.
- Blocked formal evaluation does not expose a usable formal prior.

Default adaptive limits:

- maxCandidates: 20000
- maxStage: 2
- maxHistoricalReplayEvaluations: 20000

Historical replay budget metadata:

- limit
- used
- remaining
- deferredCount

The replay budget applies to each rebuild operation.
It is not a lifetime or wall-clock execution limit.

Individual evidence records can impose smaller evaluation limits.

### BI-006E-7E-4: Live historical inference

New module:

- src/gen4_live_historical_input.js

Modified modules:

- src/live_enemy_inference.js
- src/evidence_context.js

Historical tracking is explicitly opt-in.

Supported evidence:

- Received damage.
- Dealt damage.

The historical input builder validates evidence identifiers,
move information, historical snapshots and supported damage
observation formats.

The current live input builder does not confirm:

- Candidate coverage.
- Complete damage context.
- Item continuity.
- Ability continuity.

Consequently, eligible historical evidence is stored but
formal evaluation remains deferred.

The opt-in historical damage path does not fall back to the
legacy damage path for the same event.

The default legacy inference route remains unchanged.

Historical live counters distinguish stored, deferred and
skipped received/dealt damage evidence.

No automatic historical production activation was performed.

### BI-006E-7E-5: Performance and reproducibility

Benchmark environment:

- Node.js v26.13.1
- Intel Core i7-13700F
- Approximately 31.72 GB RAM

Permanent benchmark:

- tests/gen4_historical_performance_test.js
- 19 scenarios.

Extended benchmark:

- 25 scenarios including up to 100 evidence records.
- Mixed and dealt damage replay: 10/10 PASS.
- Real evaluation budget boundary: 7/7 PASS.

Historical replay benchmark:

| Evidence records | Median ms | P95 ms |
| --- | ---: | ---: |
| 1 | 0.193 | 0.420 |
| 5 | 1.436 | 3.798 |
| 10 | 4.510 | 4.972 |
| 20 | 16.397 | 17.656 |
| 50 | 88.955 | 93.050 |
| 100 | 341.888 | 347.507 |

Deferred live evidence benchmark:

| Evidence records | Median ms | P95 ms |
| --- | ---: | ---: |
| 1 | 0.322 | 0.956 |
| 5 | 1.551 | 1.705 |
| 10 | 4.130 | 4.744 |
| 20 | 13.413 | 13.970 |
| 50 | 70.300 | 71.575 |
| 100 | 263.004 | 270.525 |

These measurements include sequential evidence registration
and repeated rebuild operations.

They are not isolated per-turn strategy latency measurements.

Item expansion median latency:

| Species | Stage 0 ms | Stage 1 ms | Stage 2 ms |
| --- | ---: | ---: | ---: |
| Infernape | 0.389 | 1.110 | 9.569 |
| Bronzong | 0.716 | 2.058 | 19.257 |
| Garchomp | 0.336 | 0.918 | 9.492 |

Candidate expansion observations:

| Species | Base | Stage 0 | Stage 1 | Stage 2 |
| --- | ---: | ---: | ---: | ---: |
| Infernape | 13 | 117 | 312 | 2743 |
| Bronzong | 26 | 234 | 572 | 5486 |
| Garchomp | 13 | 117 | 286 | 2743 |
| Zapdos | 13 | 117 | 286 | 2743 |
| Suicune | 13 | 117 | 273 | 2743 |
| Tyranitar | 13 | 117 | 338 | 2743 |
| Heatran | 13 | 117 | 299 | 2743 |
| Metagross | 13 | 117 | 286 | 2743 |

All tested unknown-item stages retained unconfirmed coverage.

Stage 2 includes items that are not necessarily competitive
held-item choices.

The largest observed new prior mass during stage transitions
was approximately 57.52 percent.

Real damage evaluation budget boundary:

- 200 candidates.
- 100 historical HP alternatives per candidate.
- 20000 required evaluations.

| Limit | Result | Evaluations | Elapsed ms |
| --- | --- | ---: | ---: |
| 19999 | Deferred | 0 | 35.568 |
| 20000 | Applied | 20000 | 527.883 |
| 20001 | Applied | 20000 | 473.358 |

Budget deferral preserves the previous valid distribution.

Performance measurements were recorded before the final
prior-capture implementation.

They are historical benchmark observations, not guaranteed
production performance limits.

### BI-006E-7E-6: Guarded strategy integration

New module:

- src/gen4_strategy_posterior_guard.js

EnemyBelief captures priorBuilds before evidence replay.

AdaptiveItemBelief preserves the formal replay prior when
formal evaluation is available.

Prior and posterior distributions are independent copies.

Guard checks:

- Evidence accounting.
- Applied evidence count.
- Candidate identity uniqueness and consistency.
- Finite nonnegative probabilities.
- Normalized probability distributions.
- Unresolved contradictions.
- Unsafe historical replay deferral reasons.
- Historical replay budget.
- Diagnostic-only candidate metadata.
- Adaptive candidate coverage and budget metadata.
- Actual probability distribution change.

Probability comparison:

- Total variation distance.
- Numerical threshold: 1e-9.

The guard does not independently establish historical provenance
for every applied evidence record.

Ordinary deferred evidence can coexist with applied evidence
when the posterior remains valid and the guard permits it.

StrategicAgentDolphin configuration:

    new StrategicAgentDolphin(
        side,
        random,
        {guardedPosterior: true}
    )

Default guardedPosterior: false.

The option must be a boolean.

Enabling guardedPosterior also enables historical observation
tracking for its LiveEnemyInference instance.

AdaptiveItemBelief is not automatically connected.

resolveStrategyBuilds:

- Preserves legacy selection when guarded mode is disabled.
- Evaluates posterior against the captured prior.
- Checks species, level, item, ability and observed moves.
- Refreshes supported current battle state.
- Selects and normalizes retained candidates.
- Requires guarded posterior target coverage.
- Falls back to existing prior estimation when rejected.

Preserved strategy settings:

- buildLimit: 5
- targetCoverage: 0.95
- buildRiskWeight: 0.25

The legacy prior fallback is not guaranteed to reach the
same 95 percent coverage target.

lastPosteriorDecision records eligibility, rejection reasons,
selected coverage and posterior-use status.

The actual choose path was validated with synthetic posteriors.

Attack and switch evaluation were verified.

Changing posterior weights changed evaluation scores.

A final action change was not required.

Real historical damage inference was separately connected
to guarded strategy candidate selection.

A complete real live observation to final action-selection
pipeline has not yet been validated.

No improvement in battle win rate is claimed.

### Validation record

| Validation | Result |
| --- | --- |
| Historical audit | 17/17 PASS |
| Historical replay probe | 10/10 PASS |
| Historical continuity | 17/17 PASS |
| Historical observation | 20/20 PASS |
| Historical replay guard | 16/16 PASS |
| Adaptive historical replay | 16/16 PASS |
| Adaptive expansion audit | 36/36 PASS |
| Adaptive prior transition audit | 35/35 PASS |
| Adaptive stage transition | 16/16 PASS |
| Adaptive candidate budget | 18/18 PASS |
| Replay budget audit | 20/20 PASS |
| Historical replay budget | 25/25 PASS |
| Adaptive regression | 36/36 PASS |
| Cross-feature audit | 18/18 PASS |
| Multi-species audit | 8/8 PASS |
| Live historical input | 24/24 PASS |
| Live historical configuration | 20/20 PASS |
| Live received damage | 22/22 PASS |
| Live dealt damage | 32/32 PASS |
| Permanent performance benchmark | 19/19 PASS |
| Extended performance benchmark | 25/25 PASS |
| Real budget boundary | 7/7 PASS |
| Mixed and dealt replay | 10/10 PASS |
| Strategy guard audit | 29/29 PASS |
| Strategy prior capture | 19/19 PASS |
| Nested real evidence validation | 4/4 PASS |
| Guarded strategy selection | 28/28 PASS |
| Actual choose path | 15/15 PASS |
| Real inference integration | 17/17 PASS |
| Integrated regression | 23/23 PASS |
| Configuration safety | 8/8 PASS |
| Final regression | 24/24 PASS |

Counts refer to separate validation runs and must not be
added together as unique test counts.

Final regression includes 23 approved test files and the
legacy live inference test with its log-writing block
suppressed in memory.

The complete repository test suite was not executed.

### Regression expectation corrections

tests/live_enemy_inference_test.js:

- Corrected outdated acceptance expectations for unverified
  observed move-order evidence.
- Added deferred-order accounting.
- The original failure was reproduced against the baseline.

tests/enemy_build_selection_test.js:

- Corrected outdated candidate-count expectations.
- The original failure was reproduced against the baseline.
- Production candidate-selection behavior was not changed
  solely to satisfy the outdated test.

tests/gen4_historical_damage_belief_test.js:

- Added historical replay isolation tests.
- Added direct inference comparison.
- Added unconfirmed continuity and explicit historical item tests.

### Remaining limitations and next development

1. Historical live evidence qualification.

   Establish reliable provenance for candidate coverage,
   complete context and item/ability continuity.

   Do not simply set confirmation flags to true.

2. Historical observation completeness.

   Review repeated moves in the same turn, ability restoration,
   relevant volatile effects and incomplete event coverage.

3. Adaptive strategy integration.

   AdaptiveItemBelief is not automatically connected.
   Diagnostic candidate sets must not become formal posteriors
   without independently established coverage.

4. Candidate identity and replay.

   Candidate-set changes currently defer incompatible evidence.
   Justified replay migration remains future work.

5. Candidate merging.

   Review IV-dependent mechanics, including Hidden Power
   type and power, before extending candidate merging.

6. Strategy coverage.

   Evaluate rejection frequency under the five-candidate,
   95 percent guarded posterior requirement.

   Evaluate the quality of prior fallback.

7. Performance and memory.

   Prior capture introduces additional candidate copies.
   Serialized size sampling was completed.

   Exact byte counts were not supplied in the validation summary.

   Peak heap allocation, garbage collection impact and
   long-running memory retention remain unverified.

   Realistic mixed-evidence scaling requires further validation.

8. Battle quality.

   Validate the complete qualified historical evidence to final
   action-selection pipeline.

   Conduct controlled battle simulations before claiming
   improved battle performance.

9. Dolphin integration.

   No controller authorization is granted by BI-006E.

   Do not resume the completed battle or retry controller input.

### Safety status

- execution_authorized: false
- ready_for_execution: false
- Default guarded mode: disabled.
- Default historical tracking: disabled.
- Adaptive automatic connection: none.
- Hidden opponent information: not used.
- Protected runtime database access: none during validation.
- Dolphin execution: none.
- Completed battle: not resumed.
- Existing production inference route: preserved.

### Resume instructions

Current phase: BI-006E-8-B.

Implementation and scoped final regression are complete.

Next:

- BI-006E-8-C: stage the explicit publication allowlist,
  commit and push to develop.
- BI-006E-8-D: verify local and remote commit identity.
- Review unresolved limitations before defining BI-007.

Do not restart completed BI-006E-7E implementation steps.

The BI-007 implementation scope is not yet finalized.

The baseline commit is not the final publication commit.

Do not use git add . or git clean.

Preserve unrelated untracked files.

### Publication inventory

Modified implementation files:

- src/agents/strategic_agent_dolphin.js
- src/enemy_belief.js
- src/evidence_context.js
- src/gen4_adaptive_item_belief.js
- src/gen4_historical_damage_context.js
- src/live_enemy_inference.js
- tests/enemy_build_selection_test.js
- tests/gen4_historical_damage_belief_test.js
- tests/live_enemy_inference_test.js

New implementation and test files:

- src/gen4_live_historical_input.js
- src/gen4_strategy_posterior_guard.js
- tests/gen4_adaptive_candidate_budget_test.js
- tests/gen4_adaptive_historical_replay_test.js
- tests/gen4_adaptive_stage_transition_test.js
- tests/gen4_guarded_strategy_selection_test.js
- tests/gen4_historical_continuity_test.js
- tests/gen4_historical_observation_test.js
- tests/gen4_historical_performance_test.js
- tests/gen4_historical_replay_budget_test.js
- tests/gen4_historical_replay_guard_test.js
- tests/gen4_live_historical_config_test.js
- tests/gen4_live_historical_dealt_test.js
- tests/gen4_live_historical_input_test.js
- tests/gen4_live_historical_integration_test.js
- tests/gen4_live_historical_received_test.js
- tests/gen4_strategy_posterior_guard_test.js
- tests/gen4_strategy_prior_test.js

Updated documentation:

- HANDOFF.md
- PROJECT_STATUS.md
- CHANGELOG.md
- docs/BATTLE_INFORMATION_SPEC.md

Total intended publication files: 31.

Excluded unrelated untracked files: 16.

Excluded files are under pokemon_knowledge/tools/.

Only explicitly approved files may be staged.


## BI-007 Diagnostic Foundation Completion Record

### Scope and status

- Status: DIAGNOSTIC_FOUNDATION_COMPLETE
- Completed implementation and validation: BI-007-1 through BI-007-7-A.
- Production HP calibration: UNVERIFIED.
- Live event recognition: NOT_CONNECTED.
- EnemyBelief integration: NOT_CONNECTED.
- Formal evidence generation: DISABLED.
- Formal candidate elimination: DISABLED.
- Probability updates: DISABLED.
- execution_authorized: false
- ready_for_execution: false

This checkpoint completes the Python diagnostic foundation.
It does not establish production-ready HP inference or autonomous battle execution.

### Implemented modules

1. dolphin_adapter/hp_observation.py
   - Contiguous HP bar observation.
   - Deterministic color selection.
   - Disconnected column and mixed bar color detection.
   - Uncalibrated diagnostic percentage ranges.
   - Legacy recognition remains unchanged.

2. dolphin_adapter/hp_candidate_resolution.py
   - Integer current HP candidate enumeration.
   - Multiple maximum HP candidates.
   - Maximum HP input range: 1 through 714.
   - Formal candidate space remains unfiltered.
   - Diagnostic uniqueness does not verify actual HP.

3. dolphin_adapter/hp_observation_timeline.py
   - Battle, subject, species and appearance identity.
   - Strict sequence ordering.
   - Continuity and sequence gap protection.
   - Diagnostic increase, decrease and overlapping range classification.
   - Unknown observations are not bypassed.
   - Default history capacity: 1024 records.
   - Snapshot isolation and atomic failed append.

4. dolphin_adapter/hp_change_attribution.py
   - Direct damage, residual damage, recoil, entry hazard and recovery.
   - Multiple relevant events classified as mixed.
   - Duplicate event detection.
   - Conflicting duplicate protection.
   - Identity, interval and coverage checks.
   - External event labels are not independently verified.

5. dolphin_adapter/hp_inference_bridge.py
   - Diagnostic integer damage candidates per maximum HP.
   - Maximum HP identity preserved.
   - Mixed and unsupported damage causes held.
   - Low or unknown HP and possible fainting held.
   - Formal evidence remains null.
   - No EnemyBelief calls or probability changes.

### Added regression tests

- tests/dolphin_hp_observation_test.py
- tests/dolphin_hp_candidate_resolution_test.py
- tests/dolphin_hp_observation_timeline_test.py
- tests/dolphin_hp_change_attribution_test.py
- tests/dolphin_hp_inference_bridge_test.py

### Validation records

BI-007-2-B:
- Synthetic pixel observation tests: PASS.
- Legacy regression: 2/2 PASS.

BI-007-2-C:
- Saved images discovered: 483.
- Supported battle observations: 110.
- Legacy numeric observations: 89.
- New numeric observations: 89.
- Contiguous observations: 89.
- Ambiguous observations: 0.
- Low or unknown observations: 21.
- Low HP extension observations: 20.
- Legacy numeric observations newly held: 0.
- Numeric recognition rate: 80.91 percent.
- Assertions: 1960.
- Recognition errors: 0.
- Determinism and input integrity: PASS.

BI-007-3-A:
- Assertions: 23932.
- Hypothetical renderer combinations: 7953.
- Integer HP resolution: PASS.
- Multiple maximum HP resolution: PASS.
- Real image fixtures: 3/3 PASS.
- Formal candidate preservation: PASS.

BI-007-4-A:
- Timeline tests: PASS.
- Regression modules: 5/5 PASS.
- Identity, continuity and sequence protection: PASS.
- Unknown observation bridging: BLOCKED.
- Timeline capacity: PASS.

BI-007-5-A:
- Attribution tests: PASS.
- Regression modules: 6/6 PASS.
- Direct and mixed damage separation: PASS.
- Duplicate and incomplete context protection: PASS.

BI-007-6-A:
- Diagnostic bridge tests: PASS.
- Regression modules: 7/7 PASS.
- Brute force damage candidate cross check: PASS.
- Maximum HP identity: PRESERVED.
- Low HP and fainting protection: PASS.
- Authorization isolation: PASS.

BI-007-7-A:
- Assertions: 604.
- Synthetic integration scenarios: 10.
- Saved battle observations: 110.
- Unverified image pairs held: 109.
- End to end diagnostic pipeline: PASS.
- JSON compatibility: PASS.
- Deterministic results: PASS.
- Input integrity: PASS.
- Timeline capacity stress: PASS.
- Appended records: 4096.
- Retained records: 1024.
- Implementation integrity: 10/10 PASS.

### Performance measurements

HP observation:
- Legacy p50: 1.3839 ms.
- Legacy p95: 1.5123 ms.
- New p50: 1.6343 ms.
- New p95: 1.7434 ms.

Diagnostic bridge:
- 1 maximum HP: p50 0.2138 ms, p95 0.3359 ms.
- 10 maximum HP values: p50 2.1125 ms, p95 2.2938 ms.
- 50 maximum HP values: p50 11.6067 ms, p95 11.8626 ms.
- 100 maximum HP values: p50 26.1086 ms, p95 26.7631 ms.

Full synthetic diagnostic pipeline:
- p50: 4.882 ms.
- p95: 5.190 ms.

Measurements exclude live screen capture, JavaScript inference,
controller operations and full battle decision latency.
No production latency guarantee is established.

### Known limitations

- The nominal HP bar geometry is 227 pixels.
- The legacy excluded left region is 33 pixels.
- The nominal diagnostic range uses a plus/minus one pixel assumption.
- This is not a calibrated production error bound.
- The actual PBR rendering and quantization model remains unverified.
- Adjacent color noise and missing terminal pixels may be indistinguishable
  from valid contiguous observations.
- Mixed colors within a single column are not independently rejected.
- The low-level observation module does not independently verify screen type.
- The legacy low HP range of 0 through 15 percent is diagnostic only.
- Hypothetical renderer tests do not establish actual HP accuracy.
- Actual zero HP cannot be inferred from an empty visible bar.
- Maximum HP candidates are externally supplied, not generated from
  the actual EnemyBelief candidate distribution.
- Observation continuity is externally supplied and not independently proven.
- Event coverage and event labels are externally supplied.
- Duplicate event handling is local to an attribution call.
- Cross-interval event provenance and global deduplication are not established.
- Conflicting duplicate events are held; their diagnostic metadata may
  depend on which conflicting event was supplied first.
- Diagnostic damage ranges are not likelihood distributions.
- No calibrated damage evidence is submitted to EnemyBelief.
- Actual battle performance and win-rate improvements remain unverified.
- The final regression was scoped to seven Python test modules.
- A full project-wide regression was not performed at this checkpoint.

### Safety boundaries

- No database access during BI-007 implementation and validation.
- No Dolphin execution.
- No controller input.
- No completed battle resumed.
- No hidden opponent state accessed.
- No formal candidate elimination.
- No probability update.
- No unconditional historical inference connection.
- Existing tracked production implementation was not modified
  during the diagnostic foundation implementation.
- Unrelated untracked files must remain outside the BI-007 commit.

### Remaining development

- Establish independently verified HP rendering calibration.
- Establish actual event recognition and event coverage.
- Verify observation identity and continuity using battle observations.
- Connect diagnostic observations to the existing JavaScript inference
  architecture through an explicitly guarded interface.
- Preserve BI-006E historical candidate and replay budget protections.
- Preserve all existing execution safety boundaries.
- Review remaining BI-006F/G/H/V work before declaring the broader
  battle information system complete.
- BI-008: observation and event recognition.
- BI-009: read-only AI input integration.
- BI-010: strategic AI integration and full regression.
- BI-011: persistence and documentation.
- BI-012: separately guarded offline integration.

The remaining BI-007 production calibration and formal inference
integration requirements must not be silently marked complete.

Recorded at: 2026-11-29 15:36:49 +09:00

### Handoff instructions

Resume from the BI-007 diagnostic foundation checkpoint.

Read the existing historical inference and Dolphin observation
implementations before changing integration behavior.

Prioritize verified event recognition and observation provenance.
Do not repeat the completed synthetic pixel sweep without a reason.

Reuse the five new Python modules instead of duplicating their logic.

Run targeted tests during development and grouped regressions at
integration checkpoints.

Keep formal inference and execution disabled until the required
independent verification is available.


## BI-008 IMPLEMENTATION CHECKPOINT

Date: 2026-11-29
Branch: develop
Base commit: 27805c9424bb5003acec51f0175ba3a15f645511

Status:
- BI-008-1 through BI-008-7 completed.
- BI-008-8 documentation and repository checkpoint in progress.
- Runtime integration remains pending.
- No live Dolphin execution or controller input authorized.

### Implemented capabilities

- Diagnostic move-message recognition.
- Persistent move recognition templates.
- Diagnostic own/enemy actor recognition.
- Persistent actor recognition templates.
- Message timeline and duplicate suppression.
- Conservative command-screen boundary candidates.
- Adjacent HP/message temporal association.
- Multi-frame HP/message temporal association.
- HP observation availability gate.
- Stale HP reference retention and restoration.
- Hidden HP interval endpoint comparison.
- Stream, battle, subject, species, appearance and side isolation.
- Bounded diagnostic windows.
- Cross-module integration regression.

### Confirmed validation

- BI-008-5-A: 404 assertions.
- BI-008-5-B / 6-A: 534 assertions.
- BI-008-6-E: 1119 assertions.
- BI-008-6-F: 555 assertions.
- BI-008-7-A: 14/14 regression suites.
- BI-008-7-A elapsed: 24.592 seconds.
- BI-008-7-B: 17866 assertions.
- Negative integration scenarios: 9/9.
- Real image integration: 460/460.
- Message image HP protection: 10/10.
- Unordered message events: 0.
- Unordered boundary events: 0.
- Unordered HP restorations: 0.
- Existing implementation integrity: 318/318.
- Integration pipeline p50: 8.037 ms.
- Integration pipeline p95: 78.5834 ms.
- Integration test elapsed: 18.607 seconds.

### Important limitations

- Recognition templates currently cover earthquake and crunch.
- Template validation is not independent accuracy calibration.
- Arbitrary nicknames and full actor-prefix recognition remain unverified.
- Saved image order is not verified live capture continuity.
- Stream IDs and target identity are supplied by callers.
- HP rendering and diagnostic ranges remain uncalibrated.
- HP panels can disappear during attack animations.
- Unsupported screens and low_or_unknown HP observations are held.
- Some unknown screens contain visible HP panels and are conservatively excluded.
- Missing HP observations are never interpreted as zero HP.
- Stale HP references are not current HP measurements.
- Hidden interval comparison does not establish individual move damage.
- Multiple or unresolved message events prevent single-move association.
- Same-turn message transitions remain conservatively held.
- Maximum diagnostic interval: 120 frames, provisional.
- Stable command boundary threshold: 2 frames, provisional.
- Actual event coverage and damage cause remain unverified.
- No formal evidence generation.
- No probability updates or formal candidate elimination.
- No EnemyBelief integration.
- No automatic adaptive item expansion.
- No production database writes.
- No Dolphin execution or controller input.

### Authorization state

diagnostic_only: true
recognition_calibrated: false
event_coverage_confirmed: false
formal_event_authorized: false
usable_for_inference: false
execution_authorized: false
ready_for_execution: false

### Next development stage: BI-009

Implement a read-only runtime observation integration layer.

Required work:
1. Inspect existing battle snapshot and next-turn input contracts.
2. Establish a common observation envelope.
3. Bind message and HP observations to the same capture.
4. Separate current, stale and unavailable HP.
5. Maintain battle and appearance identity conservatively.
6. Reject unsupported screens, conflicts and discontinuities.
7. Export diagnostic observations without formal evidence.
8. Validate the Python-to-Node input boundary.
9. Preserve the existing strategic AI fallback.
10. Perform synthetic and saved-image regression.

Do not connect diagnostic HP changes directly to
EnemyBelief or historical damage likelihood updates.

Subsequent stages:
- BI-010: strategic AI integration and regression.
- BI-011: persistence and documentation.
- BI-012: separately guarded offline runtime integration.

Earlier unresolved BI-006 work must remain tracked,
including order exceptions, multi-observation inference,
independent mechanics validation and accuracy evaluation.

The completed offline COM battle must not be resumed.

Development workflow:
- Supply complete PowerShell commands.
- Avoid manual source-code editing.
- Preserve unrelated untracked files.
- Roll back only files belonging to the current step.
- Keep execution authorization disabled.

### BI-008 implementation manifest
- `dolphin_adapter/move_message_recognition.py`
- `dolphin_adapter/move_message_templates.py`
- `dolphin_adapter/move_message_templates.json`
- `dolphin_adapter/actor_message_recognition.py`
- `dolphin_adapter/actor_message_templates.json`
- `dolphin_adapter/message_event_timeline.py`
- `dolphin_adapter/message_boundary_recognition.py`
- `dolphin_adapter/message_hp_association.py`
- `dolphin_adapter/message_hp_window.py`
- `dolphin_adapter/hp_visibility_gate.py`
- `dolphin_adapter/hidden_hp_interval.py`
- `tests/dolphin_move_message_recognition_test.py`
- `tests/dolphin_move_message_templates_test.py`
- `tests/dolphin_actor_message_recognition_test.py`
- `tests/dolphin_message_event_timeline_test.py`
- `tests/dolphin_message_boundary_recognition_test.py`
- `tests/dolphin_message_hp_association_test.py`
- `tests/dolphin_message_hp_window_test.py`
- `tests/dolphin_hp_visibility_gate_test.py`
- `tests/dolphin_hidden_hp_interval_test.py`
- `tests/dolphin_message_hp_integration_test.py`

## BI009 - Diagnostic Observation and Strategy Gateway

### 1. Scope and development baseline

- Date: 2026-11-29.
- Branch: develop.
- Base commit: 4c2bc13d61c840e30fa0f828e3f3f2a00052f40a.
- Previous milestone: BI008 diagnostic message and HP observation foundation.
- Target: Generation IV singles, six Pokemon presented, three selected, level 50.
- BI009 adds a diagnostic observation boundary and an offline strategy evaluation gateway.
- Existing strategic AI, battle execution, controller and persistence implementations are not modified.
- Implementation files: 14.
- Test files: 20.
- Collected source files: 34.
- Source lines: 12338.
- Source bytes: 293293.
- Final audit report bytes: 326691.
- Existing unrelated Git entries: 16, excluded from BI009.
- This milestone does not authorize autonomous battle execution.

### 2. Architecture

Diagnostic data flow:

    Saved or supplied image
        -> ObservationPipeline
        -> ObservationIdentityTracker
        -> ObservationSession
        -> ObservationEventBridge
        -> TransactionalObservationProcessor
        -> Diagnostic observation envelope
        -> Strict JSON transport
        -> Strategy observation preparation
        -> Offline HP scenario evaluation
        -> Existing strategy AI
        -> Strategy fallback
        -> Strategy result guard
        -> Guarded diagnostic strategy result

This is a component architecture, not a continuously running live battle loop.

The Python observation components and Node.js strategy components have been tested separately and through language-boundary regression tests.

The offline strategy bridge invokes the existing AI evaluation interface using saved session and team fixtures.

No existing runtime entry point is intentionally connected to the new gateway.

### 3. Implementation inventory

#### Python observation layer

- dolphin_adapter/observation_envelope.py
  - Defines the common observation schema.
  - Validates required fields, types, HP ranges and authorization metadata.
  - Separates current observations from historical references.

- dolphin_adapter/observation_pipeline.py
  - Combines existing screen, species, HP and message recognition.
  - Produces diagnostic observation envelopes.
  - Protects against treating message-obscured HP as current HP.
  - Generates image fingerprints.

- dolphin_adapter/observation_session.py
  - Maintains bounded observation history.
  - Validates battle, stream and sequence consistency.
  - Manages historical HP references and reference age.
  - Prevents stale references from becoming current observations.

- dolphin_adapter/observation_identity_tracker.py
  - Tracks diagnostic enemy appearance episodes.
  - Maintains identity candidates only under supported continuity conditions.
  - Resets or withholds identity when continuity cannot be maintained.
  - Does not establish formal individual identity.

- dolphin_adapter/observation_event_bridge.py
  - Connects diagnostic message observations and HP transitions.
  - Maintains bounded hidden-HP intervals.
  - Separates message candidates, boundaries and HP associations.
  - Does not authorize formal damage evidence.

- dolphin_adapter/observation_transaction.py
  - Provides transactional observation processing.
  - Uses locking and state checkpoints.
  - Restores tracker and event state on processing failure.
  - Does not implement persistent database transactions.

#### Node.js validation and strategy layer

- dolphin_adapter/observation_input.cjs
  - Validates the common observation schema in Node.js.
  - Provides parsing and copying interfaces.
  - Rejects unauthorized evidence and invalid safety metadata.

- dolphin_adapter/observation_transport.cjs
  - Implements strict JSON transport validation.
  - Rejects duplicate keys, prohibited properties and malformed UTF-8.
  - Enforces input size, depth and node-count limits.

- dolphin_adapter/observation_strategy_input.cjs
  - Prepares diagnostic strategy inputs.
  - Rejects unsupported screens and unavailable current HP.
  - Separates observation availability from execution readiness.

- dolphin_adapter/observation_hp_strategy.cjs
  - Builds bounded HP scenarios.
  - Evaluates sampled HP assumptions.
  - Withholds a candidate when sampled actions disagree.

- dolphin_adapter/observation_strategy_bridge.cjs
  - Connects diagnostic inputs to existing offline AI evaluation.
  - Copies saved session and team context.
  - Validates context and scenario compatibility.
  - Does not invoke the existing command-line execution entry point.

- dolphin_adapter/observation_strategy_fallback.cjs
  - Determines diagnostic hold and review requirements.
  - Performs capture-context checks before offline evaluation.
  - Does not automatically retry, recapture or execute an action.

- dolphin_adapter/observation_strategy_result_guard.cjs
  - Validates strategy result structure and consistency.
  - Checks scenario counts, sampled action agreement and candidate scores.
  - Rejects unauthorized result metadata.

- dolphin_adapter/observation_strategy_gateway.cjs
  - Exposes the guarded diagnostic strategy interface.
  - Copies input and context before asynchronous evaluation.
  - Validates fallback results.
  - Projects approved diagnostic fields only.
  - Returns safe-stop results on detected failures.

### 4. Observation schema

Schema version: 1.

Observation mode: diagnostic_observation.

Primary groups:

- capture
- screen
- own
- enemy
- message
- diagnostics
- diagnostic_only
- formal_evidence
- safety flags

Capture fields:

- battle_id
- stream_id
- sequence
- image_sha256
- continuity_confirmed

The image fingerprint identifies supplied image content.

It does not authenticate the image source or prove live Dolphin capture provenance.

Own Pokemon fields:

- species
- current_hp
- max_hp

Enemy Pokemon fields:

- species
- subject_id
- appearance_id
- current_hp_range
- last_available_reference
- reference_is_stale

Message fields:

- actor_candidate
- move_candidate
- message_candidate

Diagnostic fields:

- hp_change
- temporal_association

The envelope is diagnostic only.

Formal evidence must remain null.

### 5. Observation safety contract

The following flags remain false:

- capture_provenance_verified
- continuity_verified
- identity_verified
- recognition_calibrated
- hp_calibrated
- event_coverage_confirmed
- formal_evidence_authorized
- probability_update_authorized
- formal_candidate_elimination_authorized
- usable_for_inference
- execution_authorized
- ready_for_execution

Diagnostic metadata must not be interpreted as verified battle evidence.

Caller-supplied continuity is not proof of actual continuity.

Matching species names do not prove individual identity.

Image recognition candidates do not establish formal event coverage.

### 6. HP observation rules

Current HP and historical HP references are distinct.

A historical reference must not be substituted for current enemy HP.

Supported HP observation screens include battle_command and battle_move.

Message recognition and unsupported screen states can prevent current HP availability.

Own HP requires valid numerical observations.

Enemy HP is represented as a diagnostic percentage range.

The percentage range is not a calibrated actual HP measurement.

A range that does not exclude zero HP is not suitable for ordinary strategy evaluation.

The current HP range must be available before a diagnostic action candidate can be produced.

### 7. Temporal observation management

Observation records are associated with a battle and stream.

Sequence values must increase.

Adjacent records may be linked only under the configured continuity and identity conditions.

Reference age and history size are bounded.

Identity candidates can be reset after discontinuity or unsupported observations.

A diagnostic appearance episode is not a verified persistent Pokemon identifier.

Hidden HP intervals may produce diagnostic transition information.

No formal damage attribution is authorized by BI009.

Saved image regression data is not treated as a continuous live capture stream.

### 8. Transaction behavior

Transactional observation processing protects tracker and event state.

Processing uses in-memory checkpoints and locking.

If a processing operation fails, affected in-memory state is restored.

The implementation does not guarantee recovery after process termination or power loss.

Persistent transaction durability is outside BI009.

### 9. Python and Node.js transport contract

The Node.js transport boundary accepts JSON text or Buffer input.

Configured limits:

- Maximum input bytes: 65536.
- Maximum JSON nesting depth: 16.
- Maximum JSON nodes: 4096.
- Maximum safe integer: 9007199254740991.

Strict transport rejects:

- Invalid JSON.
- Duplicate decoded property names.
- Invalid UTF-8.
- Prohibited prototype-related properties.
- Invalid integer representations for integer fields.
- Unsafe integer values.
- Non-finite numerical values.
- Resource limit violations.
- Invalid observation schema.
- Unauthorized safety metadata.

Direct object validation and strict serialized transport are different interfaces.

Untrusted serialized observations should use the strict transport boundary.

Cross-language compatibility has been tested with synthetic cases and saved image observations.

This does not prove compatibility for every possible floating-point or Unicode edge case.

### 10. Offline strategy context

The supported strategy evaluation context is:

    offline_diagnostic_fixture

The context contains saved session data, team data and capture metadata.

The capture metadata used for evaluation includes:

- battle_id
- stream_id
- sequence
- image_sha256

The fallback performs a capture-context precheck before invoking offline evaluation.

Missing or mismatched required capture fields result in a held diagnostic response.

The existing bridge also checks context compatibility.

Matching metadata does not establish actual live capture provenance.

Live execution and formal inference contexts are not authorized.

### 11. HP scenario evaluation

Maximum scenarios: 3.

The evaluator samples the lower bound, midpoint and upper bound of the diagnostic HP range.

Sampled percentages are converted to effective integer HP percentages.

Duplicate effective percentages are merged.

Each scenario uses a copied offline evaluation context.

The existing AI evaluates legal action candidates using the scenario assumption.

The result records diagnostic action information and finite scores.

A diagnostic candidate is available only when the required sampled actions agree.

Agreement includes action identity and action name.

Candidate score bounds describe sampled scores only.

Three-point sampling does not establish full-range robustness or optimality.

Integer rounding can affect boundary behavior.

### 12. Strategy fallback requirements

The fallback distinguishes diagnostic requirements including:

- safe_stop
- review_offline_context
- review_replacement_state
- wait_for_stable_screen
- review_screen_state
- revalidate_identity
- request_fresh_observation
- request_more_precise_hp_observation
- review_diagnostic_candidate

These requirements describe review or observation needs.

They are not commands to capture an image, retry evaluation or operate Dolphin.

Unsupported or invalid inputs are held.

HP-sensitive evaluation results do not authorize a candidate.

Exceptions and unsafe results are rejected or held.

### 13. Guarded strategy gateway

Public interface:

    resolveGuardedStrategy(input, context)

The gateway accepts a diagnostic observation and offline context.

Input Buffer and context are copied before asynchronous processing.

The gateway validates the prepared observation and fallback result.

Returned diagnostic candidates contain only approved action information:

- action
- name
- minimum_sampled_score
- maximum_sampled_score

Internal evaluation details, session and team objects are not exported as action commands.

A result_guard_passed value of true indicates the applicable result validation succeeded.

It is not an execution authorization.

A validated held evaluation may also pass the result guard.

All execution and formal inference authorization flags remain false.

### 14. Additional strategy safety metadata

The strategy layer retains false values for applicable flags including:

- posterior_update_authorized
- strategy_evaluation_authorized
- ready_for_ai
- recapture_authorized
- retry_authorized
- automatic_retry
- controller_operation_authorized
- live_context_verified
- context_binding_verified

Offline diagnostic evaluation is intentionally distinguished from authorization for production strategy execution.

No formal posterior update or candidate elimination is authorized.

### 15. Failure isolation

The gateway and its tests cover:

- Invalid observation input.
- Invalid offline context.
- Capture metadata mismatch.
- Evaluation exceptions.
- Malformed evaluation results.
- Unauthorized result flags.
- Partial scenario evaluation failure.
- HP-sensitive sampled actions.
- Asynchronous input mutation.
- Concurrent request isolation.
- Recovery after rejected requests.
- Repeated malformed and held inputs.

The context precheck prevents evaluator calls for tested invalid capture contexts.

The result guard prevents invalid results from becoming diagnostic action candidates.

Module mocking and instrumentation are restored after tests.

Saved session and team fixture contents are checked for preservation.

### 16. Test inventory

Python:

- tests/dolphin_observation_envelope_test.py
- tests/dolphin_observation_pipeline_test.py
- tests/dolphin_observation_session_test.py
- tests/dolphin_observation_identity_tracker_test.py
- tests/dolphin_observation_event_bridge_test.py
- tests/dolphin_observation_transaction_test.py
- tests/dolphin_observation_cross_language_test.py
- tests/dolphin_observation_transport_integration_test.py

Node.js:

- tests/dolphin_observation_input_test.cjs
- tests/dolphin_observation_transport_test.cjs
- tests/dolphin_observation_strategy_input_test.cjs
- tests/dolphin_observation_hp_strategy_test.cjs
- tests/dolphin_observation_strategy_bridge_test.cjs
- tests/dolphin_observation_strategy_fallback_test.cjs
- tests/dolphin_observation_strategy_integration_test.cjs
- tests/dolphin_observation_strategy_result_guard_test.cjs
- tests/dolphin_observation_strategy_gateway_test.cjs
- tests/dolphin_observation_execution_isolation_test.cjs
- tests/dolphin_observation_context_precheck_test.cjs
- tests/dolphin_observation_failure_isolation_test.cjs

### 17. Confirmed regression history

Results below are based on operator-provided execution logs.

BI009-2 through BI009-4:

- Saved image observations: 460.
- Cross-language synthetic cases: 115.
- Combined cross-language cases: 575.
- Accepted cases: 466.
- Rejected cases: 109.
- Validation disagreements: 0.
- Enemy current HP candidates: 89.
- Message image protection: 10/10.
- Strict transport deterministic round trips: 10000/10000.
- Strict transport assertions: 40092.

BI009-5:

- Real existing strategy AI connected in offline diagnostic mode.
- Sampled action agreement and disagreement paths tested.
- Held input evaluator bypass tested.
- Session and team fixture preservation tested.
- Automatic retry and recapture remain disabled.

BI009-6:

- Result guard structural mutation tests: 38.
- Result guard assertions: 10494.
- Gateway assertions: 12872.
- Execution isolation assertions: 11395.
- Monitored API entries: 88.
- Forbidden API attempts: 0 in the monitored test.
- Context precheck assertions: 14009.
- Invalid context cases: 16.
- Invalid context evaluator calls: 0.
- Concurrent context requests: 64.
- Invalid context stress repetitions: 10000.
- Failure isolation assertions: 356492.
- Exception recovery cycles: 100/100.
- Malformed result recovery cases: 10/10.
- Concurrent failure isolation requests: 64/64.
- Mixed malformed and held requests: 20000.
- Asynchronous input mutation isolation: PASS.
- Final real AI recovery: PASS.
- Module restoration: PASS.
- Session and team integrity: PASS.

BI009-6-D-FINAL:

- Regression suites: 12/12 PASS.
- Existing files preserved: 528/528.
- Elapsed seconds: 13.9071089.

BI009-7-A and BI009-7-A-R1:

- Python syntax checks: 14/14 PASS.
- Node.js syntax checks: 20/20 PASS.
- Node.js regression: 12/12 PASS.
- Initial Python test launch failed due to missing PYTHONPATH.
- Temporary PYTHONPATH correction resolved the launch failure.
- Python regression retry: 8/8 PASS.
- Combined regression: 20/20 PASS across two runs.
- Python retry elapsed seconds: 166.8349825.
- Protected files preserved: 532/532.
- Integrity failures: 0.
- Temporary environment restored.
- No implementation changes were required for the Python retry.

### 18. Final source audit

Audit report:

    BI009_7B_Final_Source_Audit_20261129_183728.txt

Collection results:

- Implementation files: 14/14.
- Test files: 20/20.
- Collected files: 34/34.
- Safety-related scan matches: 264.
- External reference scan matches: 0.
- Protected files preserved: 532/532.
- Unrelated Git entries preserved: 16.

The external reference scan covered the configured source directories and patterns.

Zero matches do not prove that every possible dynamic or external integration is absent.

Source collection and targeted review are complete for the recorded checks.

Exhaustive independent line-by-line review has not been completed.

The assistant has not independently rerun the complete local test environment.

Do not describe the audit as a formal security certification.

### 19. Known limitations

1. Live capture provenance is not authenticated.
2. Actual Pokemon identity continuity is not verified.
3. HP recognition and percentage ranges are not formally calibrated.
4. Diagnostic message recognition is not complete battle event coverage.
5. Three sampled HP points do not cover the full uncertainty range.
6. Offline fixture compatibility does not establish live battle state compatibility.
7. Strategy evaluation has no implemented cancellation or timeout guarantee.
8. A permanently pending evaluation may prevent a response.
9. API instrumentation is not an operating-system sandbox.
10. Native code and unmonitored APIs are outside the demonstrated isolation coverage.
11. In-memory transaction rollback does not provide crash durability.
12. Concurrent mock tests do not establish unrestricted real parallel AI safety.
13. Direct object validation is not a complete hostile-object security boundary.
14. Additional capture properties may require downstream validation.
15. Formal posterior inference remains disconnected.
16. Diagnostic action candidates must not be executed automatically.
17. Saved image tests do not establish continuous live recognition accuracy.
18. Existing battle AI performance and win rate are not established by BI009.
19. Full autonomous battle execution remains unverified.
20. Independent exhaustive source audit remains incomplete.

### 20. Operational restrictions

Until separately authorized and validated:

- Do not enable controller input from the diagnostic gateway.
- Do not automatically recapture or retry based on diagnostic requirements.
- Do not update production posterior state using diagnostic HP.
- Do not eliminate formal enemy build candidates using diagnostic observations.
- Do not treat sampled agreement as proof of the best action.
- Do not resume a completed battle using stale saved session data.
- Do not change production databases during diagnostic regression.
- Do not stage unrelated Pokemon knowledge history files.
- Do not use git add -A for the BI009 commit.

### 21. Reproduction environment

Repository:

    %USERPROFILE%\Documents\Project-UI-Pokemon

Branch:

    develop

Required runtime:

- Windows PowerShell.
- Existing Python environment with project dependencies.
- Existing Node.js environment with project dependencies.

Required saved fixtures:

    data/dolphin/live/next_turn_session.json
    data/dolphin/team_ai_input.json

Required saved image audit:

    Desktop\BI008_Message_Audit\integrated_observation_audit.json

Python regression requires the repository root on PYTHONPATH.

Set BI009_AUDIT_PATH to the saved image audit.

Set PYTHONDONTWRITEBYTECODE=1 during read-only regression.

Restore temporary environment variables after execution.

Do not invoke production battle operation entry points during regression.

### 22. Next development milestone

BI009-8-B:

- Validate the 34 approved source files.
- Validate the four updated management documents.
- Stage only those 38 approved files.
- Run staged diff validation.
- Confirm unrelated files remain unstaged.
- Commit the diagnostic observation and strategy gateway milestone.
- Push develop.
- Verify local and remote commit equality.

BI010 proposed scope:

- Integrate diagnostic observation contracts with strategic AI development.
- Review state compatibility and context binding.
- Add broader strategy fixtures and matchup coverage.
- Compare decision quality against existing AI baselines.
- Evaluate uncertainty-sensitive strategy decisions.
- Address evaluation timeout and cancellation requirements.
- Maintain separation between diagnostic and formal inference paths.

BI011 proposed scope:

- Persistence and documentation integration.
- Reproducible research records.
- Explicit evidence and authorization boundaries.

BI012 proposed scope:

- Separately guarded offline runtime integration.
- Live capture provenance and continuity validation.
- Controlled integration with existing battle execution safety gates.

These later milestones are planned work, not completed features.

### 23. Current handoff state

BI009 implementation: complete for the defined diagnostic scope.

BI009 regression: 20/20 PASS according to local execution records.

BI009 final source collection: complete.

BI009 exhaustive independent source review: incomplete.

BI009 documentation: updated by BI009-8-A, subject to successful document validation.

BI009 GitHub publication: pending BI009-8-B.

Real strategy AI: CONNECTED_OFFLINE.

Formal inference authorized: FALSE.

Posterior update authorized: FALSE.

Execution authorized: FALSE.

Dolphin operation: NONE for this milestone.

Controller input: NONE for this milestone.

The next operational step is document and source staging validation, not live battle execution.

## BI010-3-E-3 / ARCHIVE CHECKPOINT

### Checkpoint status

- Development branch: develop.
- Base commit: 1f698e64f7a62d6cbd29b8dc3ead1a62dd656d15.
- BI010-3-E-3-D: PASS.
- ARCHIVE-03-B-2: PASS.
- ARCHIVE-04 regression verification: PASS.
- Detailed specification: docs/BI010_STRATEGY_EVALUATION_SPEC.md.
- Production strategy replacement: not performed.
- Formal evidence authorization: false.
- Execution authorization: false.
- Dolphin/controller operation: not performed.

### Completed development

- Legal action inventory and diagnostic coverage tracking.
- Common strategic utility score.
- Conditional attack outcome scoring.
- Explicit terminal/residual resolution.
- Diagnostic attack inventory evaluation.
- Generation IV special move profile and power resolution.
- Variable-power and fixed-damage calculation.
- Effective speed integration.
- Conditional attack exchange prediction.
- Weighted enemy scenario scoring.

### Verified results

- Special move modules: 5/5.
- End-to-end integration cases: 320/320.
- Weighted scenario groups: 10/10.
- Deterministic integration replay: 3200/3200.
- Integration regression suites: 21/21.
- Post-archive regression suites: 21/21.
- Post-archive protected files: 1924/1924.
- Desktop archive verification: 20/20.
- Repository archive verification: 9/9.

### Archive policy

- Archive root: Documents/Project-UI-Pokemon_Archive.
- reports: historical source and audit reports.
- benchmarks: historical benchmark and diagnostic outputs.
- backups: historical checkpoints and pre-change backups.
- retired: future confirmed retired artifacts.
- manifests: archive records and SHA256 verification metadata.
- Desktop output is prohibited for future development reports.
- Do not remove dynamically referenced baseline logs.
- Preserve knowledge generation history and active data.
- Archive before removing any confirmed obsolete original.
- Verify archive extraction and SHA256 before removal.
- Preserve unrelated user files.

### Archive records

- manifests/ARCHIVE_02_20261129_214945.json
- manifests/ARCHIVE_03A_Dependency_Audit_20261129_215056.json
- manifests/ARCHIVE_03B_20261129_215305.json
- reports/BI007_BI010_reports_20261129_214945.zip
- benchmarks/BI007_BI010_benchmarks_20261129_214945.zip
- backups/Repository_backups_20261129_215305.zip
- benchmarks/Repository_benchmarks_20261129_215305.zip

### Next development

1. Integrate supported special attacks into the diagnostic action inventory.
2. Extend complex attack mechanics.
3. Implement status and support action evaluation.
4. Implement switch and position evaluation.
5. Calibrate common strategic score weights.
6. Extend uncertainty and opponent action prediction.
7. Run controlled battle benchmarks.
8. Verify safety before any production integration.

Do not interpret diagnostic test success as production authorization.
Do not replace the production AI at this checkpoint.

## BI010-3-E-4-A - Special attack inventory integration

### Scope and implementation

Added:

- src/strategic_special_attack_inventory.js
- tests/strategic_special_attack_inventory_test.js

The new diagnostic inventory uses the existing legal action
inventory and shared strategic utility evaluation.

Supported ordinary and special attacks are evaluated through
gen4_special_attack_score without replacing the existing
strategic_attack_inventory or production selection path.

Supported special mechanics:

- Gyro Ball
- Grass Knot
- Low Kick
- Hidden Power, including typed names
- Seismic Toss
- Night Shade
- Dragon Rage
- Sonic Boom

All four attack combinations are supported within the
existing conditional attack exchange coverage:

- simple_simple
- simple_special
- special_simple
- special_special

Legal action identity, slot, category, PP and ordering
are preserved.

Unsupported status moves, switches, team selection and
unsupported complex attacks remain in the inventory.

Positive-probability unresolved enemy scenarios prevent
the affected attack from receiving an evaluated score.
Zero-probability scenarios are excluded from evaluation.

An incomplete inventory must not produce a diagnostic
best action.

### Diagnostic API

evaluateSpecialAttackInventory(input)

Input fields:

- request
- own: {species, config}
- ownMoves
- scenarios
- weights (optional)

The evaluator reuses the existing common strategic
score and default weights.

Attack metrics include expected own and enemy HP,
HP loss, KO probabilities, firstChance, scenario count,
attack combinations and residual modes.

Scenario probabilities and state contexts are supplied
by the caller. They are not automatically inferred.

### Input binding

BI010-3-E-4-A-2 introduced validation of:

- Active Pokemon identity and species.
- Level.
- Current and maximum HP.
- Move count and slot identity.
- PP, maximum PP and disabled flags.
- Scenario probability and allowed input fields.

BI010-3-E-4-A-3 identified three additional binding gaps:

- Request-only status differences.
- Own-configuration-only status differences.
- Side move list differences.

BI010-3-E-4-A-4 added:

- Exact major status agreement.
- Validation of supported status identifiers.
- Optional side move list agreement.
- Move name and move ID agreement.
- Generic and typed Hidden Power alias comparison
  using IV-derived type.

Contradictory inputs are rejected before supported
attack evaluation.

Invalid individual attack calculations remain isolated
as failed inventory entries when appropriate.

Optional side move metadata may be omitted in
diagnostic fixtures. Transformed or otherwise changed
move configurations may require a future dedicated
binding policy.

This binding does not establish move learnset legality,
complete battle state validity or formal observation
authority.

### Verification history

BI010-3-E-4-A-1:

- Ordinary attack compatibility: 24/24 identical.
- Move classification audit: 12 cases.
- No source changes.

BI010-3-E-4-A-2:

- New integration module and test.
- Syntax validation: 2/2.
- Supported move names: 9/9.
- Attack combinations: 4/4.
- Legacy compatibility: 6/6.
- Invalid inputs: 20/20.
- Concurrent evaluations: 32/32.
- Reproducibility: 200/200.
- Existing regression suites: 21/21.
- Protected files: 1982/1982.

BI010-3-E-4-A-3:

- Integrated scenario matrix: 48/48.
- Individual attack evaluations: 160/160.
- Attack combinations: 4/4.
- Complete inventories: 16/16.
- Incomplete inventories: 32/32.
- Scenario uncertainty cases: 5/5.
- Switch retention: PASS.
- Deterministic tie break: PASS.
- Matrix reproducibility: 48/48.
- Mean matrix evaluation time: 1.303504 ms.
- Protected files: 1984/1984.
- Three input binding gaps identified.

The timing value applies only to the tested diagnostic
matrix and is not a full battle AI latency benchmark.

BI010-3-E-4-A-4:

- Binding rejection cases: 14/14.
- Valid binding compatibility: 8/8.
- Status binding: PASS.
- Side move binding: PASS.
- Move name and ID binding: PASS.
- Hidden Power alias binding: PASS.
- Failure recovery: PASS.
- Existing integration test: PASS.
- Targeted regression suites: 4/4.
- Protected files: 1982/1982.

### Safety boundary

The integrated evaluation remains diagnostic-only.

- diagnosticOnly: true
- executionAuthorized: false
- formalEvidenceAuthorized: false
- productionSelectionAuthorized: false

A successful diagnostic evaluation does not authorize
battle execution or production action selection.

Existing production agents, execution gateways,
Dolphin input handling and persistent inference
mechanisms have not been modified by this integration.

### Remaining limitations

The following remain outside the completed scope:

- Explosion and Self-Destruct.
- Recoil, drain and other HP-changing attack effects.
- Conditional attack success and action dependencies.
- Complete secondary effect and critical-hit resolution.
- Complete status action prevention and residual timing.
- Complete move legality and transient move-state binding.
- Status and support action scoring.
- Switch and position evaluation.
- Automatically inferred opponent scenario probabilities.
- Strategic utility weight calibration.
- Production integration and controlled battle benchmarks.

The special attack inventory integration is complete
within its tested diagnostic scope, not the complete
battle strategy AI.

## ARCHIVE-06 - Additional Desktop cleanup

Recorded from the previously completed ARCHIVE-06
operation and its user-provided verification results.

- Archived top-level items: 11/11.
- Internal files: 96.
- Internal directories: 11.
- Original size: approximately 25.873 MiB.
- Archived size: approximately 23.616 MiB.
- Archive restoration and SHA256 verification: PASS.
- Unrelated Desktop files preserved.
- Repository HEAD and Git status unchanged.

Archive root:

Documents/Project-UI-Pokemon_Archive

Archive:

reports/Desktop_remaining_BI006E_BI009_20261129_220047.zip

Manifest:

manifests/ARCHIVE_06_20261129_220047.json

This operation was completed after the previous Git
checkpoint. This section records that earlier result;
it does not represent a new archive operation.

Future development reports must not be written to
the Desktop.

## Next development - BI010-3-E-4-B

Audit and implement self-fainting attack mechanics,
starting with Gen 4 Explosion and Self-Destruct.

Required considerations:

- Generation-specific damage mechanics.
- Type and ability immunity.
- Damp and move prevention.
- Accuracy and action order.
- Fainting of the attacker.
- Opponent survival and fainting.
- Remaining party counts.
- Battle termination and residual processing.
- Replacement requirements.
- Compatibility with shared strategic utility.
- Unsupported conditions and incomplete evaluation.

Audit actual existing source and reference behavior
before implementing new mechanics.

Do not modify production selection or enable execution.

### Development procedure

- Minimize PowerShell paste operations.
- Automate complete source changes and validation.
- Do not require manual source replacements.
- Preserve unrelated and previously approved files.
- Validate exact patch anchors before writing.
- Use byte backups for modified source files.
- Check external command exit codes.
- Verify syntax, regression and deterministic behavior.
- Preserve all 16 knowledge generation history files.
- Archive obsolete material only after restoration
  and SHA256 verification.
- Commit only explicitly approved paths.
- Verify actual remote HEAD after pushing.
- Do not use force push or broad destructive cleanup.

## BI010-3-E-4-B - Self-faint attack development checkpoint

### Session checkpoint

Development date: 2026-11-29.

The previous special attack inventory integration
BI010-3-E-4-A is complete and saved.

Previous confirmed commit:

279a569a1f5f5fc4513226e4b2d3669afd1c43bd

This checkpoint saves the completed B-1 and B-2
work without implementing B-3.

### BI010-3-E-4-B-1 - Reference behavior audit

Audited Gen 4 Explosion and Self-Destruct using
Pokemon Showdown and @smogon/calc.

Verification:

- Move metadata: 2 cases.
- Conditional damage calculations: 12 cases.
- Reference battle scenarios: 16.
- Reference battles: 152.
- Noncritical damage comparisons: 16/16.
- Damage mismatches: 0.
- Protected audit files: 27/27.

Observed reference behavior:

- Explosion has base power 250.
- Self-Destruct has base power 200.
- Gen 4 damage calculation includes the
  generation-specific defense reduction.
- Successful execution causes user fainting.
- Ghost immunity does not prevent user fainting.
- Protect does not prevent user fainting.
- Missing the target does not prevent user fainting.
- Damp prevents execution and user fainting.
- Mold Breaker bypasses opposing Damp in the
  tested reference behavior.
- Focus Sash can preserve the target at one HP.
- A user fainted before its action cannot execute.
- An unavailable target can prevent execution.
- When both sides select Explosion, the surviving
  second actor does not necessarily self-faint
  after the first actor has fainted.

The damage calculator alone cannot determine
whether a self-fainting move is executable.

In the tested gen4customgame reference:

- Both active Pokemon faint with reserves:
  battle continues.
- Only own side has reserves:
  own side wins.
- Only enemy side has reserves:
  enemy side wins.
- Both final Pokemon faint:
  tie.

These observations do not establish the exact
Battle Revolution cartridge or tournament rule
for simultaneous final fainting.

### BI010-3-E-4-B-2 - Conditional action implementation

Added:

- src/gen4_self_faint_action.js
- tests/gen4_self_faint_action_test.js

Exports:

- SUPPORTED
- predictSelfFaintAction(input)

Supported move IDs:

- explosion
- selfdestruct

Input:

- own: {species, config}
- enemy: {species, config}
- move
- canAct
- targetProtected
- hitChance

Pokemon configuration includes level, current HP,
ability, item and optional supported stat fields.

The module validates species, generation,
move identity, HP, ability, item, nature,
major status, IVs, EVs and stat boosts.

Input objects are cloned before evaluation.

The action resolver distinguishes:

- user_already_fainted
- action_prevented
- no_target
- blocked_damp
- protected
- miss
- immune_or_zero_damage
- hit
- focus_sash_survival

Focus Band with a potentially lethal hit returns:

- status: held
- reason: focus_band_resolution_pending

No fabricated score is returned for held actions.

Existing predictDamage and damageDistribution
are reused.

Outputs include:

- Conditional outcome probabilities.
- Own and enemy remaining HP.
- Enemy damage.
- Self-faint probability.
- Enemy KO probability.
- Consumed enemy item.
- Faint ordering.
- Raw damage range.
- Whether damage was calculated.

This module resolves one conditional action,
not a complete battle turn.

### Verification

BI010-3-E-4-B-2 completed:

- New source module: 1/1.
- New test module: 1/1.
- Syntax validation: 2/2.
- Reference damage ranges: 10/10.
- Explosion mechanics: 15/15.
- Self-Destruct mechanics: 15/15.
- Conditional mechanics: 30/30.
- Invalid inputs: 24/24.
- Deterministic repetitions: 600/600.
- Targeted regression suites: 6/6.
- Protected files: 1984/1984.
- Target file preservation: PASS.
- Knowledge history: 16/16 preserved.
- Existing source modification: NONE.
- Production modification: NONE.
- Dolphin operation: NONE.

### Diagnostic safety boundary

The module remains diagnostic-only.

- diagnosticOnly: true
- executionAuthorized: false
- formalEvidenceAuthorized: false
- productionSelectionAuthorized: false
- turnOutcomeCalculated: false
- battleResultCalculated: false

No production selection or execution authority
is granted by successful conditional evaluation.

### Known limitations and integration requirements

Action prevention, protection and hit probability
are supplied explicitly by the caller.

Ability and item inputs assume effective states.

The current module does not accept field context.

The following require additional handling before
general turn integration:

- Weather and screens.
- Substitute.
- Ability suppression.
- Item suppression.
- Critical hits.
- Accuracy and evasion derivation.
- Status-dependent action prevention.
- Focus Band probability.
- Other unsupported damage modifiers.

Unsupported or uncertain conditions must not
silently produce fully evaluated turn outcomes.

Audit whether the reported action faint order
is sufficient for downstream terminal rules.

Enemy KO probability currently includes an
already-fainted target in no-target outcomes.
Distinguish pre-existing fainting from newly
caused KO when integrating strategic scoring.

Review the immunity and miss classification
when hitChance is less than one.

### NEXT: BI010-3-E-4-B-3

Status: design reviewed; implementation not started.

Implement conditional attack exchange with at
least one self-fainting attack.

Required combinations:

- Ordinary attack versus self-faint attack.
- Self-faint attack versus ordinary attack.
- Special attack versus self-faint attack.
- Self-faint attack versus special attack.
- Self-faint attack versus self-faint attack.

Reuse existing Gen 4 action order, speed,
ordinary damage and special damage foundations.

Required processing:

1. Resolve action order and its probability.
2. Resolve the first actor's action.
3. Update both active Pokemon HP and item state.
4. Determine whether the second actor can act.
5. Determine whether a valid target remains.
6. Recalculate the second action from the
   updated state where necessary.
7. Aggregate conditional outcome probabilities.

Do not execute the second attack against an
unavailable target.

Do not reuse stale full-HP item activation
conditions after damage has been applied.

Preserve incomplete evaluation when unsupported
conditions remain.

Inspect existing source before implementing.

### Remaining B-series development

B-1: Reference audit - COMPLETE.
B-2: Conditional action foundation - COMPLETE.
B-3: Attack exchange - NEXT.
B-4: Remaining party counts, battle termination,
     residual processing and replacement.
B-5: Shared strategic utility integration.
B-6: Legal action inventory integration.
B-7: Integrated verification and GitHub save.

B-3 through B-7 remain incomplete.

### Broader remaining development

- Other complex attack mechanics.
- Recoil and draining moves.
- Conditional attack success.
- Status and support action evaluation.
- Switch and position evaluation.
- Opponent scenario prediction integration.
- Uncertainty handling.
- Multi-turn strategic search.
- Strategic utility calibration.
- Controlled AI battle benchmarks.
- Production selection integration.
- Dolphin observation and execution integration.

The existing diagnostic foundations do not
constitute a complete production strategy AI.

### Development workflow requirements

The user executes Windows PowerShell commands
and returns their results.

- Minimize paste operations.
- Combine related work into one executable block.
- Do not require manual source edits.
- Inspect actual source before implementation.
- Prefer GitHub source inspection when available.
- Use exact repository and branch checkpoints.
- Use explicit approved file paths.
- Check external command exit codes.
- Use UTF-8 without BOM.
- Check patch anchors and file collisions.
- Back up modified files before writing.
- Preserve unrelated files using SHA256 checks.
- Roll back only changes introduced by the step.
- Preserve all 16 knowledge history files.
- Avoid repeated confirmation of completed work.
- Continue directly after successful verification.
- Commit only explicitly approved files.
- Verify remote HEAD after pushing.
- Do not use git add . or git add -A.
- Do not use destructive repository cleanup.
- Do not use force push.
- Do not write reports to the Desktop.
- Use the existing Documents archive location.
- Do not modify production execution or persistent
  inference data without explicit authorization.
- Do not operate Dolphin during diagnostic work.

At the next session, verify the latest saved
checkpoint and resume B-3.

Do not repeat B-1 or B-2 unless a specific
regression or unresolved defect requires it.

## BI010-3-E-4-B-3 - Conditional self-faint attack exchange

### Checkpoint

B-1 and B-2 remain complete and preserved.

Previous saved commit:

72b386d8b93a94ebd2e586fd03d54232633faa57

B-3 implementation and verification are complete
within the restricted diagnostic scope.

### Added files

- src/gen4_self_faint_attack_turn.js
- src/gen4_self_faint_turn_adapter.js
- tests/gen4_self_faint_attack_turn_test.js
- tests/gen4_self_faint_turn_adapter_test.js
- tests/gen4_self_faint_turn_reference_test.js

No previously existing source module was replaced.

### B-3-1 - Existing interface audit

Reviewed the existing Generation IV calculation
foundations before implementing the exchange.

Reused foundations include:

- predictOrderGen4
- predictDamage
- predictSpecialDamageWithSpeed
- predictSelfFaintAction
- isSimpleAttack

The existing static attack exchange evaluator was
not used as a substitute for state-dependent
second-action recalculation.

### B-3-2 - Conditional probability exchange core

Module:

src/gen4_self_faint_attack_turn.js

Export:

evaluateConditionalAttackExchange(input, resolveAction)

Input:

- own: species and configuration
- enemy: species and configuration
- ownMove
- enemyMove
- firstChance
- maxBranches, optional

The action resolver receives actor-oriented state.

Processing:

1. Expand the action-order probability.
2. Resolve the first action.
3. Validate the conditional outcome distribution.
4. Update both active Pokemon HP.
5. Remove consumed target items.
6. Determine whether the second actor remains alive.
7. Determine whether a valid target remains.
8. Resolve the second action using updated state.
9. Multiply conditional branch probabilities.
10. Aggregate complete exchange outcomes.

The second resolver is not invoked when the actor
has already fainted or the target is unavailable.

Action records distinguish:

- user_already_fainted
- no_target
- evaluated action reasons

Faint ordering is mapped from actor-oriented
coordinates to the original own/enemy coordinates.

The core validates HP changes, probabilities,
faint order, consumed item identity and branch
budget.

An unresolved positive-probability branch holds
the complete exchange.

Partial probability distributions must not be
presented as completed evaluations.

Inputs and resolver states are isolated.

Verification:

- Core tests: 18/18.
- Deterministic repetitions: 300/300.
- Targeted regression suites: 6/6.
- Protected tracked files: 619/619.

### B-3-3 - Generation IV calculation adapter

Module:

src/gen4_self_faint_turn_adapter.js

Export:

predictSelfFaintAttackTurn(input)

Input:

- own: {species, config}
- enemy: {species, config}
- ownMove
- enemyMove
- ownCondition
- enemyCondition
- trickRoom, optional
- maxBranches, optional

Action condition:

- canAct: boolean
- targetProtected: boolean
- hitChance: number between zero and one

Action conditions and hit probability are
explicitly supplied by the caller.

The adapter derives action order from the
existing Generation IV speed/order module.

External order and damage overrides are rejected.

Supported attack combinations:

- ordinary_vs_self_faint
- self_faint_vs_ordinary
- special_vs_self_faint
- self_faint_vs_special
- self_faint_vs_self_faint

Special refers to individual calculation mechanics,
not the physical/special damage category.

The self-faint action resolver is reused for
Explosion and Self-Destruct.

Ordinary and special damage calculations are
recomputed from the branch-specific state.

Focus Sash survival is evaluated using the current
target HP and maximum HP.

A consumed Focus Sash is removed before any
subsequent action calculation.

The adapter uses a restricted item and ability
allowlist.

Unsupported status, field context, items, abilities
and state-changing ordinary attacks are not
silently treated as fully evaluated actions.

Verification:

- Adapter tests: 24/24.
- Deterministic repetitions: 200/200.
- Targeted regression suites: 7/7.
- Protected files: 621/621.

### B-3-4 - Independent reference comparison

Reference engine:

Pokemon Showdown gen4customgame.

The initial reference matrix evaluated nine of
ten scenarios.

Results:

- Reference battles: 288.
- Noncritical comparisons: 271/271 matched.
- Critical exclusions: 17.
- Mismatches: 0.
- Held scenarios: 1.

The held fixture used Brick Break.

The existing isSimpleAttack classification accepted
Brick Break, but the adapter correctly rejected
its onTryHit callback.

The wall-removal mechanic is outside the current
restricted ordinary attack coverage.

The reference fixture was corrected to:

Metagross Earthquake versus Golem Explosion.

No source restriction was removed to make the
reference comparison pass.

Additional reference results:

- Reference battles: 32/32.
- Noncritical comparisons: 29/29 matched.
- Critical exclusions: 3.
- Second action executed: 29.
- Mismatches: 0.

Combined reference results:

- Scenarios: 10/10.
- Attack combinations: 5/5.
- Reference battles: 320/320.
- Noncritical comparisons: 300/300 matched.
- Critical exclusions: 20.
- Mismatches: 0.

These results establish sampled outcome support
agreement, not exact probability calibration.

### B-3-5 - Persistent reference regression

Added:

tests/gen4_self_faint_turn_reference_test.js

The reference regression independently reruns
all ten scenarios using deterministic seeds.

Scenarios:

- Ordinary attack first.
- Self-faint attack first.
- Fixed damage first.
- Self-faint versus fixed damage.
- Self-faint versus self-faint.
- Ghost immunity.
- Target Focus Sash.
- Focus Sash followed by Explosion.
- Damp.
- Equal-speed action order.

The comparison checks:

- Remaining own HP.
- Remaining enemy HP.
- Remaining own item.
- Remaining enemy item.
- First actor.
- Faint order.
- Actual executed actor sequence.

Critical-hit trials are explicitly excluded
from the current noncritical comparison.

Persistent regression results:

- Reference scenarios: 10/10.
- Attack combinations: 5/5.
- Reference battles: 320/320.
- Noncritical comparisons: 300/300 matched.
- Critical exclusions: 20.
- Mismatches: 0.
- Second action executed: 117.
- Second action prevented: 183.
- Focus Sash consumption observed: 56.
- Damp blocked comparisons: 29.
- Deterministic reference checks: 200/200.
- Syntax validation: 5/5.
- Existing regression suites: 8/8.
- Expanded protected files: 1990/1990.
- Knowledge history candidates: 17/17 preserved.
- Unexpected new files: none.

The expanded protection includes tracked and
untracked repository files, excluding dependency
directories, Git internals and reparse points.

### Diagnostic output and authority

The exchange exposes branch-specific HP, items,
action records, faint order and probabilities.

Aggregated metrics include:

- expectedOwnHP
- expectedEnemyHP
- ownKOChance
- enemyKOChance
- bothKOChance
- probabilitySum

Held exchanges must not receive fabricated scores.

Safety flags remain:

- diagnosticOnly: true
- executionAuthorized: false
- formalEvidenceAuthorized: false
- productionSelectionAuthorized: false
- turnOutcomeCalculated: false
- battleResultCalculated: false
- residualCalculated: false

Attack exchange completion does not establish
complete battle-turn resolution.

No production agent, Dolphin input handling or
persistent inference data was modified.

### Known limitations

The current adapter is intentionally restricted.

Remaining limitations include:

- Critical-hit probability and damage.
- Derived accuracy and evasion.
- Status-dependent action prevention.
- Weather and screen context.
- Substitute.
- Ability and item suppression.
- Focus Band probability.
- Recoil and draining attacks.
- State-changing attack effects.
- Complete move and ability legality.
- Complete item and ability coverage.
- Transient battle-state binding.
- Remaining party counts.
- Terminal battle result.
- Residual damage and recovery.
- Replacement requirements.
- Strategic utility integration.

Some unit-test fixtures use synthetic ability
and species combinations to isolate mechanics.

The custom-game reference does not establish
complete competitive team legality.

The restricted ability/item allowlist and ordinary
move callback checks are not proof of exhaustive
mechanics coverage.

Protection and action availability are supplied
conditions, not independently inferred observations.

The reference test compares sampled outcomes
against the predicted distribution support.

It does not prove the exact frequency of every
damage roll or action-order outcome.

The tested Showdown simultaneous-faint behavior
does not establish the exact Battle Revolution
cartridge or tournament rule.

### NEXT: BI010-3-E-4-B-4

Implement remaining-party and terminal-state
resolution for self-faint attack exchanges.

Begin with a read-only audit of the existing
attack_residual_resolution module and its tests.

Reuse existing terminal and residual foundations
where the interfaces and semantics are compatible.

Required considerations:

1. Explicit own and enemy remaining party counts.
2. Distinction between active and reserve Pokemon.
3. First and second action fainting.
4. Both active Pokemon fainting.
5. Battle termination before residual processing.
6. Residual damage and recovery ordering.
7. Replacement requirements.
8. Unknown or unsupported terminal rules.
9. Explicit separation of reference-engine rules
   and Battle Revolution-specific rules.
10. Preservation of branch probabilities.

Do not assume that simultaneous final fainting
always has the same result in every ruleset.

Do not repeat completed B-1, B-2 or B-3 work
without a specific regression or defect.

### Remaining B-series development

- B-1: COMPLETE.
- B-2: COMPLETE.
- B-3: COMPLETE within restricted diagnostic scope.
- B-4: NEXT.
- B-5: Shared strategic utility integration.
- B-6: Legal action inventory integration.
- B-7: Integrated verification and GitHub save.

### Development procedure

- Inspect existing source before implementation.
- Reuse existing verified calculation foundations.
- Minimize PowerShell paste operations.
- Combine related work and validation.
- Do not require manual source replacement.
- Validate exact checkpoints and patch anchors.
- Preserve unrelated files and knowledge history.
- Back up modified files before writing.
- Use UTF-8 without BOM.
- Verify external command exit codes.
- Verify syntax and deterministic behavior.
- Run targeted regression suites.
- Verify SHA256 protection.
- Roll back only step-specific changes.
- Commit only explicitly approved paths.
- Verify remote HEAD after pushing.
- Do not use force push or destructive cleanup.
- Do not write development reports to Desktop.
- Use the existing Documents archive location.
- Do not modify production execution or persistent
  inference data without explicit authorization.
- Do not operate Dolphin during diagnostic work.

## B-4 Interim Development Checkpoint

Checkpoint ID: B-4-INTERIM-CHECKPOINT-20261206

Date: 2026-12-06

### 1. Checkpoint status

This checkpoint records the accumulated diagnostic Gen 4
residual-mechanics development following the completed
BI010-3-E-4-B-3 self-faint attack exchange checkpoint.

Base branch: develop

Base commit:
0a1fb08cf7f44c254bc81e4b772bc50a4c4d0a78

The current checkpoint is an intermediate development save.
It is not a declaration that all B-4 mechanics are complete.

The implementation and test files listed in this checkpoint
were pending at the time of documentation generation.

Git commit and remote publication require separate verification.

### 2. Verified development inventory

- New diagnostic source files: 23.
- New persistent test files: 41.
- Total pending development files: 64.
- Source and test syntax checks: 64/64 PASS.
- Pending test suites: 41/41 PASS.
- Existing regression suites: 7/7 PASS.
- Total test suites: 48/48 PASS.
- Test suite failures: 0.
- Existing production dependency scan hits: 0.
- Source interface audits: 23/23 PASS.
- Test coverage audits: 41/41 PASS.
- Documentation baseline audits: 4/4 PASS.
- Protected repository files before documentation: 2055.
- Knowledge files preserved: 30/30.
- Local and remote base HEAD alignment: PASS.

These results were reported by B-4-INTERIM-SAVE-1 and
B-4-INTERIM-SAVE-2-A.

The source and test inventory below records the actual files
and SHA256 hashes present during documentation generation.

### 3. Development architecture

The B-4 work extends the diagnostic battle-mechanics layer
rather than replacing the existing production decision engine.

The development separates:

1. Attack exchange completion.
2. Terminal-state assessment.
3. Remaining-party and replacement requirements.
4. Residual event scheduling.
5. Individual residual effect calculation.
6. Residual ordering and state projection.
7. Berry eligibility and effect calculation.
8. Confirmed state transitions.
9. Reference comparisons and persistent regression tests.

These boundaries must remain separate unless a subsequent
integration step explicitly establishes their compatibility.

A diagnostic result is not an observed battle event.
A predicted state is not confirmed live battle information.
A reference-supported outcome is not automatically authorized
for production action selection.

### 4. Terminal and residual processing

The accumulated B-4 development includes diagnostic terminal
assessment and residual scheduling infrastructure.

The scheduler distinguishes individual events from atomic
events and must not continue applying ordinary residual
events to a branch after a terminal result has been reached.

The implementation includes development modules for:

- Terminal-state assessment after attack exchange.
- Weather-related residual processing.
- Burn, poison and toxic residual processing.
- Held-item residual effects.
- Flame Orb and Toxic Orb effects.
- Ingrain and Aqua Ring recovery.
- Leech Seed damage and recovery.
- Binding damage and duration management.
- Residual handler ordering.
- Residual Update boundary integration.
- Embargo-related residual handling.
- Ability-suppression compatibility.

The exact supported inputs and hold conditions are defined
by the individual source modules.

Do not infer complete mechanic coverage from this inventory.

Unknown or unsupported state must remain explicitly unresolved.
Do not silently substitute an assumed ability, item, duration,
remaining-party count, or event order.

### 5. Binding mechanics

Binding development includes damage calculation, duration
distribution, application, reapplication, switch restriction,
and lifecycle reconciliation.

Covered binding move identifiers include:

- bind
- wrap
- firespin
- whirlpool
- sandtomb
- magmastorm

The development distinguishes the binding source's identity
from species identity.

A same-species replacement must not be treated as the same
battle member.

Binding duration and source activity are separate state
requirements.

The diagnostic switch lifecycle boundary must not be confused
with exact internal Showdown event timing.

The implementation must not claim complete switch legality
from binding restriction alone.

Persistent reference coverage includes basic mechanics,
duration, switching, reapplication, lifecycle, and combined
residual interactions.

### 6. Berry mechanics

Berry processing is separated into eligibility, effect
calculation, and state/update-boundary integration.

The diagnostic development includes:

- HP recovery berries.
- Major-status recovery berries.
- Confusion-related recovery.
- Pinch stat-boost berries.
- Critical-rate and random-stat effects where supported.
- Item suppression and ability compatibility.
- Berry consumption boundaries.
- Confusion lifecycle handling.

Eligibility does not by itself establish successful
consumption or completed effect application.

Recovery amount calculation must remain distinct from
actual state mutation.

Confusion requests must remain distinct from successful
confusion application and subsequent confusion resolution.

Special-trigger berries must not be treated as ordinary
HP-threshold Update berries without separate verification.

The actual supported berry inventory and event boundaries
are defined by the corresponding source modules and tests.

### 7. Residual ordering and Update boundaries

The diagnostic implementation distinguishes residual
processing from subsequent Update handling.

Berry activation must not be inserted after every individual
HP change without evidence supporting that boundary.

Weather, continuous recovery, held-item recovery, status
damage, binding damage, and orb processing must retain
their verified ordering relationships.

Individual-event ordering and atomic-event handling must
remain distinguishable.

Where exact ordering probabilities are unavailable, do not
invent a probability distribution merely to obtain a
numerical prediction.

Terminal checks, fainted-target handling, replacement
requirements, and post-residual Update handling must be
explicitly represented.

### 8. Validation scope and limitations

The completed tests establish the tested behavior of the
diagnostic modules and their tested reference scenarios.

Showdown reference agreement is not independent validation
against a Generation IV cartridge or Pokemon Battle
Revolution.

Independent cartridge validation: NOT COMPLETED.

Dolphin operation during this checkpoint: NONE.

Production integration: NOT AUTHORIZED.

The following must not be inferred from this checkpoint:

- Complete B-4 mechanics coverage.
- Complete ability coverage.
- Complete held-item coverage.
- Complete volatile-condition coverage.
- Complete event-order probability calibration.
- Complete switch legality.
- Complete turn-outcome prediction.
- Complete battle-result prediction.
- Authorization to execute Dolphin input.
- Authorization to create formal live battle evidence.
- Authorization to modify production action selection.

Existing diagnostic authorization flags must be preserved.

A later integration step must verify every required state
field and adapter boundary before production use.

### 9. Development workflow

The established development workflow remains mandatory:

1. Verify the current branch and saved checkpoint.
2. Inspect existing implementation before creating modules.
3. Reuse existing validated functions where compatible.
4. Avoid duplicate implementation and duplicate test files.
5. Begin each uncertain mechanic with read-only investigation.
6. Validate reference behavior before implementation.
7. Implement narrowly scoped diagnostic functionality.
8. Preserve explicit unsupported-state handling.
9. Add deterministic tests and persistent reference tests.
10. Run relevant existing regression suites.
11. Protect all unrelated repository files by SHA256.
12. Back up approved existing files before modifying them.
13. Restrict rollback to files modified by the current step.
14. Do not overwrite existing knowledge or development history.
15. Use explicit file inventories for staging and commits.
16. Verify local and remote commit alignment after publication.

PowerShell operations should be consolidated where practical
to reduce manual paste operations.

The operator should not be required to edit implementation
source manually.

After a successful execution result, continue to the next
defined development step without redundant confirmation.

Do not rerun completed development steps unless a regression,
unresolved defect, or checkpoint inconsistency requires it.

Do not use broad staging commands, destructive repository
cleanup, force pushes, or uncontrolled source replacement.

Do not create Desktop output unless explicitly requested.

### 10. Resume instructions

At documentation generation time:

- B-4-INTERIM-SAVE-1: COMPLETE.
- B-4-INTERIM-SAVE-2-A: COMPLETE.
- B-4-INTERIM-SAVE-2-B: documentation update in progress.
- B-4-INTERIM-SAVE-3: pending save-preparation verification.
- B-4-INTERIM-SAVE-4: pending commit and remote publication.

After successful publication, verify the new saved HEAD
and resume from a remaining B-4 development gap review.

Do not assume that the remaining B-4 work is complete.
Do not restart the completed B-3 implementation.
Do not advance to B-5 merely because the intermediate
checkpoint has been saved.

The next implementation target must be selected from the
actual remaining coverage gaps and existing source inventory.


### Development file manifest

~~~text
src/gen4_berry_consumption.js | F40DEFB1DDF4E472E4E365FA8A5749C30F4E57DBDE8D3782EAB0066FA888B462
src/gen4_berry_effect.js | 00A851D10AAFEA819468EC4D135C21AFC0C4B8872482930F9AC04A8D075F594A
src/gen4_berry_eligibility.js | 001CDB86D804FB4804BF3D631E0CF7E443F434B417DB140CCB1BEDB59F304EF5
src/gen4_berry_stat_effect.js | 73F3710F1D2D33113B6FBF9266BC55470D7D42FA56A5A73B0CE85D76006430AF
src/gen4_berry_status_effect.js | 3AF0EC4DC73ED6A3DE901A3A0D338E1A3C4FD82563CA6081307D27D25203D797
src/gen4_berry_update_boundary.js | 1B3CC4AD8E2D5BF261CEA1673F3EE41008BA36309CB76B4C44AB47344EB8E5E7
src/gen4_binding_lifecycle.js | B743AD8A9846F92785F1814B1A722F46061C052316B6F68B814AB6A887401BEC
src/gen4_binding_state.js | 6A8E40D434C59632BD1E104CAC5DE45EB08B43C7EEDC64B8E859BF6CD33542B3
src/gen4_confusion_lifecycle.js | 3F21F4F2A54AF4BCD394EC2C0FE4E6E59DA205014305A5EEF8BD802FCE71AC28
src/gen4_residual_binding_event.js | E0077F5DC4CA575BEEE2D9183471FCD66BCEB402A91744F5D11BEAC27ECE6A88
src/gen4_residual_effective_ability.js | 9F8505FA2B727741042654F500C81D9F880A491B5C70D8A2E3918A7105074917
src/gen4_residual_embargo_event.js | D027FD64D511999EEA10FB47E48DA9AA0194308FD876C843BF8851F7A5DE4F09
src/gen4_residual_handler_order.js | 7ECB185563C73669D11C07E37524288F57A47604EE763E7506AE8C3AA2F773B1
src/gen4_residual_item_event.js | 0AE3B8E625A618FDA53382C8EBDD8723A11AF12A630F52F348506D147E564A64
src/gen4_residual_orb_event.js | B4B4E8A26BD9CC612C200449FDFFCEC9A1A0816B3013DD17A34D248D3E4B0E7D
src/gen4_residual_ordered_schedule.js | B3A9575B0E66E8CD82EE0425F58F34B737C91A236E0DB8297D16C071879B3A89
src/gen4_residual_recovery_event.js | A9C000283D604CB87698AC13CE78A41304CC1AD5F0DA0EE8245D5BF8E83981F1
src/gen4_residual_scheduler.js | FD0D2BAB530603BBDDBEE964424DEF9E9F5F972486F26B68F7928996CF0C18E3
src/gen4_residual_status_event.js | 99A1F917404F62F2B52EF663889386F98D777977D91CCF5FCCB7EB7589AEC63D
src/gen4_residual_update_integration.js | 5279BD1E08912932E239B840798DFC326364A9825BEFA4DDE1BBFF64DB0E2072
src/gen4_residual_update_projection.js | 29CEA955EA78022EE30C056F533A4C15296AA17586C3A319E5946323443E8F85
src/gen4_residual_weather_event.js | BC697AF6497B9E5FCA74A08AD3173ED7EAAAF01B84CB4DFF8F0D4062A74DB2EE
src/gen4_self_faint_terminal.js | 076842628DD75B9026A176A9E71A3EF4D48FBAFAC23E440121EB17940DA3F0B5
tests/gen4_berry_confusion_integration_reference_test.js | 941C8F1784CF884FA360CD536F1059BA99B4C524E8A91AFF24ECAA939052E76D
tests/gen4_berry_confusion_integration_test.js | 819B8294B6635D8629E7E5285E6F726C585498030B555E4897D9FF710F43D215
tests/gen4_berry_consumption_reference_test.js | 8B743FB176A5F97B550F788B783172A0455A0D332D627A95F7BF5E8C23CB597C
tests/gen4_berry_consumption_test.js | 13B909F6D7F129FE927A0AB708113F51D82F86944331479BB1386738D7F3C614
tests/gen4_berry_effect_test.js | B360470A7C24AF4213AF7E3371DD00937B5D92DE973C8FDBE9722684E4AF2508
tests/gen4_berry_eligibility_reference_test.js | 563156C5CFADBA3F5A74FCAACCB429386C7E10E62FF40237C44EC45E68A6167A
tests/gen4_berry_eligibility_test.js | A94505EEF21DEEA85457A4F2C12E1520AA4C14B3EA7B6A53D2818E6809202C79
tests/gen4_berry_recovery_reference_test.js | DFBAB6ECED36948DB28D76E0DF2A07C64FA28899F917E6D4CEAAD24601621B6B
tests/gen4_berry_stat_effect_test.js | 2576DB826598A93F9EAAAFB8291DBC78867C9C3844D4F567657B75E7B5E7375B
tests/gen4_berry_stat_reference_test.js | D635A41AF03C9C7BE13D0172B85F7E01ABA04229DD80FE6D5439D68689AD21DB
tests/gen4_berry_status_effect_test.js | F4CE20B03C3BFF1BE2CDB97CB6298BD2FD02E8F775B7B302D092821A972D2A48
tests/gen4_berry_status_reference_test.js | B558A580E92D9FA68FB530B8E4702961761D3151C1503152D91F86121F097295
tests/gen4_berry_update_boundary_test.js | AEA00FBB756FDC43C9E87DA49E42A4546B4DACCD004128F1F3FD1ECCAABD7577
tests/gen4_binding_complex_reference_test.js | 6ED02B3C4F469FFA9FBF1908D13FC542A76A813A0561964EFFFE72B441D2C9C1
tests/gen4_binding_complex_residual_test.js | 5F66505D9D221EA61D44B3C85D747C642A198337D44A700537DD55531AF84BB5
tests/gen4_binding_direct_lifecycle_reference_test.js | EDF764257A85E0C3724B9E9E78EFEDE1F5A5C6B3BB6D02E94E17CE3044160433
tests/gen4_binding_lifecycle_reference_test.js | FCD4D926CEF7F1BA3525E849D8F0254168E03451DC62E56701D3A46D05A40898
tests/gen4_binding_lifecycle_test.js | EAE15B8CDA5BDBCC542BD68C584D61DFDDC8F523D35F24FA4C74AB0CE450B859
tests/gen4_binding_mechanics_reference_test.js | FD49AC07E25517C9DF30D5A98CEB4482E542067E94B4760F20423248F68ECBD3
tests/gen4_binding_reapplication_reference_test.js | EBF038864EF31111AE2C774A2AFC6EF152792E24C34C3B7D862FA6492B2F1705
tests/gen4_binding_state_test.js | 55ADF432A4403511054A04ADA3C64A73BCEA9E74F86C8FE384366CE5439B0F96
tests/gen4_confusion_lifecycle_reference_test.js | 777C28701B080B2106FE5531D19A63F41510CA3EF8024E88B31EC6C10D5FA9EF
tests/gen4_confusion_lifecycle_test.js | 7D3B4E023A7B46D4FFB87584D668548E24876F75EA3CAC430985AD064152734E
tests/gen4_residual_ability_suppression_test.js | B921D4E495378A042645C7C99AF9C88EA2257124AE5F575F2A77E198F2BE5427
tests/gen4_residual_berry_compatibility_test.js | 489C17B94CEEC6AEAD2814C793D8EB0A24E0ECD9C53066F309410AC047299AA6
tests/gen4_residual_binding_event_test.js | 0F6FA611F345B1DBE69264304B3213CC256A70EFD27787FA23E2E8398174EAD9
tests/gen4_residual_embargo_event_test.js | 81BE7F9B5F7D358A0BB072A89009F7EF10BFA1807327912EA5E2D1F5D10BC038
tests/gen4_residual_embargo_reference_test.js | DFA74E822D5249F634BF3244AAAB575A20015A04410AF73CFD53C87DFC6C2416
tests/gen4_residual_handler_order_test.js | 8016DF43DB56342400381025DCEB28C9E5C880D173F2CE6D17978157FF04F0EF
tests/gen4_residual_item_event_test.js | 68F272512C087984EA2CDDE954E7925128597234F03418582796D54A88A663FA
tests/gen4_residual_orb_event_test.js | A6AC8CB4D744E43A9E332BFDD567E1BAB44BEBDAED696EF7C14A093AA2A25F07
tests/gen4_residual_ordered_schedule_reference_test.js | 3982ACE6B461088ABD8F2E2305231FE7ABCA823696C57EE8D37D2AFBDCCE02B1
tests/gen4_residual_ordered_schedule_test.js | BF6A4BE1B4459992E6579B8AC10A543EED5B83C2CF42BFAF417EB42D4AEF6B6A
tests/gen4_residual_recovery_event_test.js | F84541D94D6D19A06B60CCB7619AB608014349620FBC8AAFEB1F18C042F7C917
tests/gen4_residual_recovery_reference_test.js | 0E48DDF0A3A4A545FA73C5610BDE3675E672FC772B77FF39A4FDEBF95AC98207
tests/gen4_residual_scheduler_test.js | 5924C659B30BD487252E251138CC1380FD7E34D02A66FB348C17EB9CFF0DD6C1
tests/gen4_residual_status_event_test.js | CBB1FDFC289492BB8D6FC94FBF51B9B38F8866DF50D16C5FFF48077BDFB4EE36
tests/gen4_residual_update_integration_test.js | 992920AD68C342F48C22E6C0DED039CB8955AA126E296845190579A0940FDF20
tests/gen4_residual_update_projection_test.js | 1B9168A0131186CF8701A01475978AF4182A2F001D0505C7E100F9CCD088C6A7
tests/gen4_residual_weather_event_test.js | 8197677E857913C51104D0B04A0CC4549C33E16BA38E9E15364DCDF8D7D3E7AD
tests/gen4_self_faint_terminal_test.js | 7AD4B58DEEDF0A51254FB55DE12610AC936011B83BD56F0E7EECDD396F27FDB4
~~~

### Preserved knowledge manifest

~~~text
pokemon_knowledge/probes/gen4_interaction_probe.js | BE359D2261EAE1B2840AE89E79A4D576BDBD82BE7DCB069EDE90ECAEC6B205D9
pokemon_knowledge/probes/gen4_residual_order_probe.js | 7CB7F561A1C686AAF430D5B83D10A5362F667919560A8C03857D33DAFB5E42B3
pokemon_knowledge/probes/gen4_runtime_probe.js | 7A3260393E4A20A85530545D601047C4BCB0A55A2A38B6F925E1CE9D30376BF2
pokemon_knowledge/reports/regeneration_comparison.json | 0BEBA0B473946630DFE6498BB36B950499C1E282F8DCA2A82B1E2D919554C47D
pokemon_knowledge/tools/generators/01_inventory.js | 86A531F248BF8239A2DFD09F64D9930ED377A2996405116401E34844755EB0E4
pokemon_knowledge/tools/generators/02_structure.py | CC60F7B9C09EC50AA996790B4026BBF17E13F56F0053B1A5948D943AB5117F76
pokemon_knowledge/tools/generators/03_active_effects.py | 2796A433D844B0B4D7BED6A1F3A112AF6FD552010E3E66789C312B0F45AC8198
pokemon_knowledge/tools/generators/04_engine_index.py | CF8B47E8634DC7BAD34737F4911EC1BD6E2465C1DCB3DA4523A344521889BF19
pokemon_knowledge/tools/generators/05_effective_mechanics.py | 85A1F96D39AE5E31702F9A8C12C4658094AFF4281CFE96AFBDA73FF1425908A8
pokemon_knowledge/tools/generators/06_coverage.py | FED575E2BB3BA455D01F79BB65812340641770B98AF6DEBA7A7606CB60AC2314
pokemon_knowledge/tools/generators/07_event_order.py | 9C1C0AFAC4C6A5DF124C8F0475683ED0A7C6CC17A23834C1CB2D36ADEC8E0E45
pokemon_knowledge/tools/generators/08_ai_audit.py | 927133D7D07F671F5EEFACB9B70BB5342CA33125AD0E8C62D776D89F89AE768F
pokemon_knowledge/tools/generators/09_ai_dependencies.py | 2F1799C1F2A163AA5EC136291BE25B655631FD599AE479235A4777402827A536
pokemon_knowledge/tools/generators/manifest.json | 576C5B7A3A6FC34E44E6F675FA673B60C654C71F61FB5AF1856A9CBE9D534A9A
pokemon_knowledge/tools/generators/structure_repair_history.ps1.txt | ABC3C5836013EEFFA2C31B0E880442C1ED2A73CE71F543447C45E28A5DA034CD
pokemon_knowledge/tools/history/BI-003E-1_47.ps1.txt | 278F52D9912AFBE17615F87B7A573DFC0C1B80A9769F6686D570CD6651AEA756
pokemon_knowledge/tools/history/BI-003E-2_50.ps1.txt | 97C382BF6E36AEB610E3B243E90D8E01C6B23F86C01D61CEE46CED3238BBD887
pokemon_knowledge/tools/history/BI-003E-3A_51.ps1.txt | 7FBA367249FBDB6A56DA275613DC770712A6B6F2A8A4D483655665B04CA5BCCA
pokemon_knowledge/tools/history/BI-003E-3B-1_55.ps1.txt | 7DAC139799C8474EB2AACCDD739DB3A2D2CB252E5B738B43D0664A68FB97F69C
pokemon_knowledge/tools/history/BI-003E-3B-2_56.ps1.txt | 16E0944AA13DF6151455E3591D229B81C99823A526A066DACAC559F139DBE6B7
pokemon_knowledge/tools/history/BI-003E-3B-3_57.ps1.txt | 2615AF7DFC8124CC45639202B03B3A710D2F874305D24FDB5E6F51B153AA7254
pokemon_knowledge/tools/history/BI-003E-3C-1_59.ps1.txt | 11A260F2E06BCE36788076FFEA35652ABE84524F8553C65552BCF3072079895F
pokemon_knowledge/tools/history/BI-003E-3C-2_60.ps1.txt | E739E530947CD1A9C8B7AD862A28A2B0922BA85EA4A3D5629F013C8C10A51D51
pokemon_knowledge/tools/history/BI-003E-3C-3_61.ps1.txt | DFB2AB3E36940AD3005509B6A5AD9BCDEEDC44558B48DD7EAFA33022C3FB7657
pokemon_knowledge/tools/history/BI-003E-3D_63.ps1.txt | FEC0C991A5DEF7597A12A3F061CA64B04053D392AC3A710C4FB06EC5DF487768
pokemon_knowledge/tools/history/BI-003E-4A_64.ps1.txt | E51632D15B1FC65A079A1E034E179C5ED04F7012896D8729A742046D75E33EEF
pokemon_knowledge/tools/history/BI-003E-4B_65.ps1.txt | F046AC456DFB98786C911DE0256145288AC8787E850073877817FCE50C9423F9
pokemon_knowledge/tools/history/BI-003E-6A_67.ps1.txt | 36AF078D5D93B855E11988CDFD9106F31B6F61B5DE61B767827CFDFF828C912C
pokemon_knowledge/tools/history/BI-003E-6B_68.ps1.txt | 0A1D506F7DDAD65616486136A929B7FFF5E975B1160655FCE516A1C2A040BCBC
pokemon_knowledge/tools/history/manifest.json | E48D3F3A92B0000A1DEA3441CB62DF1383379182BABA7446EF519BB1EC10F25C
~~~

Detailed source and test interfaces are recorded in docs/BATTLE_INFORMATION_SPEC.md.

---

## C-4-D-7-CHECKPOINT-20261206

### Checkpoint identity

- Project: Project U.I. Pokemon
- Branch: develop
- Parent checkpoint: b0bc5e18f127dab2774950ddc14985378f9c68c4
- Scope: BI010-3-E-4-B-4 / C-4-D residual ability processing.
- Development and coverage audit: COMPLETE.
- Repository save: requires subsequent commit and remote verification.
- Overall B-4 completion: NOT CLAIMED.
- Production integration: NOT AUTHORIZED.

### Development objectives

Implement Generation IV residual ability processing as independent
diagnostic modules, while reusing the existing residual scheduler,
effective ability resolver, handler ordering and probability machinery.

Supported newly implemented residual abilities:

- Shed Skin (shedskin).
- Speed Boost (speedboost).
- Bad Dreams (baddreams).

Existing weather, status, held-item, recovery, binding, orb,
berry and replacement-related modules remain separate.

No existing production source was replaced or modified.

### Development history

#### C-4-D-1: Existing implementation inventory

- Target abilities: 3/3 identified.
- Reuse candidates: 8/8 identified.
- Integration inventory: 14 entries.
- Reference callbacks: 3/3 identified.
- New-file collisions: 0.

#### C-4-D-2: Showdown reference investigation

Natural residual ability reference:

- 47 scenarios.
- 1632/1632 reference comparisons passed.
- Shed Skin, Speed Boost and Bad Dreams covered.
- Both active-side orientations included where applicable.

Initial reference failures were corrected in the reference setup,
not by weakening the implementation.

Corrections included:

- Avoid poison-immune species when constructing poisoned states.
- Detect the actual Shed Skin activation and cure evidence.
- Account for replacement requests after weather-induced fainting.

Runtime handler order reference:

- 12 scenarios.
- 1536/1536 reference comparisons passed.
- Normal order, Trick Room, faster, slower and equal-speed cases.
- Observed Shed Skin cures: 511.
- Damage before cure: 172.
- Cure preventing damage: 339.

Handler ordering follows the investigated Showdown comparator:

1. Order ascending.
2. Priority descending.
3. Signed speed descending.
4. SubOrder ascending.
5. EffectOrder ascending.
6. Complete ties resolved through random ordering.

Speed evidence is a snapshot used for handler ordering.
Speed Boost does not retroactively reorder an already collected
residual handler sequence.

These findings are Showdown reference findings, not independent
cartridge or Battle Revolution certification.

#### C-4-D-3: Existing interface reuse

Reused modules:

- src/gen4_residual_effective_ability.js
- src/gen4_residual_scheduler.js
- Existing handler-order evaluator.
- Existing ordered residual schedule evaluator.

The public scheduler entry point is:

    evaluateHandlerOrderedResidualSchedule(input, resolveEvent)

The handler-ordered entry point must be used when actual handler
ordering differs from legacy order/subOrder sorting.

Legacy residual schedule interfaces remain unchanged.

#### C-4-D-4: Residual ability event implementation

New source:

    src/gen4_residual_ability_event.js

Public interfaces:

    createAbilityResidualEvents()
    resolveAbilityResidualEvent({event,state})

Event inventory:

| Event ID | Order | SubOrder | Mode |
|---|---:|---:|---|
| shed_skin_residual_own | 10 | 3 | individual |
| shed_skin_residual_enemy | 10 | 3 | individual |
| speed_boost_residual_own | 10 | 3 | individual |
| speed_boost_residual_enemy | 10 | 3 | individual |
| bad_dreams_residual_own | 10 | 10 | individual |
| bad_dreams_residual_enemy | 10 | 10 | individual |

The event side identifies the ability owner.
Bad Dreams applies its effect to the opposite active member.

State requirements:

- State contains own, enemy and field.
- HP values must be valid integers within supported bounds.
- Maximum HP must be within 1..714.
- Fainted flags, when supplied, must agree with HP.
- Effective ability is resolved through the existing helper.
- Unknown or conflicting required evidence causes a held result.
- Input objects are not modified.
- Outcome states are independently cloned.

Shed Skin:

- Requires an effective Shed Skin ability.
- A fainted or explicitly inactive owner does not activate.
- Supported major status IDs: brn, psn, tox, par, slp, frz.
- An owner without a major status does not activate.
- Cure probability: 0.33.
- Retention probability: 0.67.
- The Showdown probability is 33/100, not exactly one third.
- Cure clears major status, toxic counter and sleep state.
- Existing configuration mirrors are updated where supported.
- Confusion and held item are preserved.
- No berry consumption is implied by the ability event.

Speed Boost:

- Requires an effective Speed Boost ability.
- Requires valid activeTurns evidence.
- activeTurns equal to zero prevents activation.
- Speed stage must be a valid integer from -6 to +6.
- Increase speed stage by one.
- Cap the stage at +6.
- Preserve unrelated stat stages.
- Validate and update supported configuration mirrors.
- External boost modifiers are not comprehensively integrated.

Bad Dreams:

- Requires an effective Bad Dreams ability.
- Targets the opposite living active member.
- Requires confirmed sleep status.
- A non-sleeping or fainted target receives no damage.
- Effective Magic Guard prevents indirect damage.
- Damage uses max(1,floor(baseMaxHP/8)).
- Damage is clamped to the target's remaining HP.
- HP, fainted flag and supported HP mirrors are updated.
- Unknown target ability or required HP evidence is held.
- Complete target lifecycle validation remains outside this adapter.

Resolver contract:

- Evaluated result contains outcome states, probabilities and reasons.
- Held result is used when required evidence is unavailable.
- The event resolver does not authorize battle execution.
- Terminal classification is delegated to the residual scheduler.

#### C-4-D-5: Persistent unit and reference tests

New tests:

    tests/gen4_residual_ability_event_test.js
    tests/gen4_residual_effective_ability_test.js
    tests/gen4_residual_ability_reference_test.js

Effective ability helper verification:

- 35/35 core assertions.
- 108 suppression combinations.
- 300 deterministic repetitions.

Persistent ability reference:

- 1072/1072 comparisons passed.
- Shed Skin: 224 comparisons.
- Speed Boost: 624 comparisons.
- Bad Dreams: 224 comparisons.
- Controlled random checks included in the reference inventory.
- Two persistent executions passed.

Reference tests use Generation IV Showdown callbacks.
Controlled random outcomes are used to verify probability branches.

No unsupported reference result is silently converted into a pass.

#### C-4-D-6-A: Ability schedule integration

New source:

    src/gen4_residual_ability_schedule.js

Public interfaces:

    collectAbilityResidualEvents(state)
    evaluateAbilityResidualSchedule(input, resolveBaseEvent)

Collection rules:

- Inspect both active members.
- Omit fainted members.
- Require valid active-member evidence for living members.
- Resolve effective ability using the existing helper.
- Suppressed abilities do not register handlers.
- Unknown effective ability evidence causes a held result.
- Register only supported abilities currently present.

Schedule input:

- state
- ownBench
- enemyBench
- baseEvents
- abilityMetadata
- speeds
- trickRoom
- speedEvidenceConfirmed
- handlerMetadataConfirmed
- coverageConfirmed
- maxBranches

Base events contain event, priority and effectOrder.
Ability metadata is keyed by registered ability event ID.

Required evidence:

- speedEvidenceConfirmed must be true.
- handlerMetadataConfirmed must be true.
- coverageConfirmed must be true.
- Metadata must exist for every selected ability event.
- Unexpected ability metadata is rejected.
- Duplicate or reserved event IDs are rejected.

Execution:

1. Collect supported ability events.
2. Validate caller-supplied base events and metadata.
3. Combine base and ability handlers.
4. Delegate ordering and probability branching to the existing
   handler-ordered residual scheduler.
5. Dispatch ability events to the ability resolver.
6. Dispatch other events to the caller-supplied base resolver.
7. Recheck effective ability at event execution.
8. Preserve held results and branch-budget restrictions.

Ability acquisition or reactivation after initial handler collection
is not automatically registered.

The scheduler does not automatically obtain effective speed evidence
or complete runtime handler metadata.

Diagnostic result flags:

- abilityScheduleCalculated: true on evaluated results.
- diagnosticOnly: true.
- executionAuthorized: false.
- formalEvidenceAuthorized: false.
- productionSelectionAuthorized: false.
- turnOutcomeCalculated: false.
- battleResultCalculated: false.

New test:

    tests/gen4_residual_ability_schedule_test.js

Validation:

- 44/44 core assertions.
- 300 deterministic repetitions.
- Existing regression tests passed.

Equal-speed Shed Skin interaction:

- Two possible complete-tie handler orders.
- Each order has probability 0.5.
- Each order branches into cure and retention.
- Four outcomes in total.
- Aggregated cure probability remains 0.33.
- Aggregated retention probability remains 0.67.

The earlier incorrect two-branch test expectation was corrected.
The scheduler implementation was not weakened to satisfy the test.

#### C-4-D-6-B: Complex natural residual reference

Group A:

- 30 scenarios.
- 960/960 comparisons passed.
- Weather, status, held items and ability interactions.
- Burn, poison and toxic damage.
- Leftovers, Black Sludge and status orbs.
- Weather-induced fainting.
- Final faint and replacement cases.
- Magic Guard.
- Normal order and Trick Room.
- Both active members' terminal HP effects.

Group B:

- 24 scenarios.
- 768/768 comparisons passed.
- Ingrain and Aqua Ring.
- Big Root recovery.
- Leech Seed and Liquid Ooze.
- Binding residual damage.
- Binding source fainting.
- Shed Skin and Bad Dreams interactions.
- Speed Boost before later residual fainting.
- Magic Guard and multiple indirect damage effects.

Combined:

- 54 scenarios.
- 1728/1728 comparisons passed.
- Mismatches: 0.
- Held: 0.
- Errors: 0.

The comparison establishes that observed Showdown outcomes are
contained in the predicted outcome branches.

It does not independently establish exact empirical probabilities
for every combined scenario.

#### C-4-D-6-C: Persistent complex reference

New test:

    tests/gen4_residual_ability_complex_reference_test.js

Implementation process:

- Recover the original 30-scenario reference source.
- Recover the original 24-scenario extension.
- Recover three literal patch pairs.
- Merge the verified scenario arrays.
- Preserve original group-specific random seed indexes.
- Adjust module imports for the permanent tests directory.
- Validate syntax and reference results before creating the file.
- Create the file without replacing existing files.

Verification:

- Recovered patch pairs: 3/3.
- Unique scenarios: 54/54.
- In-memory reference: 1728/1728.
- Persistent run 1: 1728/1728.
- Persistent run 2: 1728/1728.
- Total verification executions at this step: 5184 battles.
- Output reproducibility: PASS.
- Protected files: 2061/2061.
- New files: 1.

Persistent complex reference SHA256:

    FF2FCA7EA7004B0DB1063486AE9CCBD84F1ED99E50EF4E8C3CB55AD197B4D53A

The original history search incorrectly counted non-scenario name
definitions. Recovery was corrected by selecting exact history IDs
and extracting only the scenario array boundaries.

No arbitrary recovered PowerShell command was executed.

#### C-4-D-7-A: Final regression

- Development file syntax: 7/7 PASS.
- Previously verified hashes: 4/4 PASS.
- Related regression suites: 32/32 PASS.
- Failed suites: 0.
- Elapsed regression execution: 9.72 seconds.
- Protected files: 2062/2062 PASS.
- Original unrelated untracked files: 16 preserved.
- Local and remote checkpoint alignment: PASS.
- File modifications during audit: NONE.

#### C-4-D-7-B: Coverage and safety audit

- Coverage assertions: 22/22 PASS.
- Coverage failures: 0.
- Existing top-level source references to the new modules: 0.
- Development files verified: 7/7.
- Protected files: 2062/2062 PASS.
- Documented limitations: 8.
- File modifications during audit: NONE.

Reference evidence summary:

| Reference category | Passed |
|---|---:|
| Natural ability reference | 1632/1632 |
| Runtime handler order reference | 1536/1536 |
| Persistent ability reference | 1072/1072 |
| Persistent complex reference | 1728/1728 |
| Total reference comparisons | 5968/5968 |

Repeated reproducibility runs are excluded from the total.
These are reference comparisons, not necessarily distinct natural
battles in every reference category.

### Known limitations and deferred work

1. Berry and ability combined update integration is incomplete.
2. Ability acquisition or reactivation during residual processing
   is not automatically registered.
3. Runtime handler metadata must still be supplied by the caller.
4. Effective speed evidence must still be supplied by the caller.
5. External boost modifiers are not comprehensively supported.
6. Complete volatile and status lifecycle integration is incomplete.
7. Independent cartridge and Battle Revolution verification is pending.
8. Production selection and Dolphin integration are not authorized.

Additional restrictions:

- Do not interpret branch-support matching as exact probability
  validation for every complex scenario.
- Do not interpret Showdown behavior as independently confirmed
  Battle Revolution behavior.
- Do not connect the diagnostic ability schedule to production
  selection merely because the regression suites passed.
- Existing berry update integration can require speed reconfirmation
  after item, status, ability or speed-stage changes.
- Do not bypass that guard to integrate Speed Boost.
- Do not register inactive synthetic handlers merely to fill a
  schedule, because that may create artificial ties and branches.
- Preserve unresolved mechanics and missing evidence as held.

### Development workflow requirements

- Begin each resumed session by verifying the latest saved checkpoint.
- Use existing modules and interfaces before creating replacements.
- Do not repeat completed development steps without a regression,
  changed evidence or unresolved defect.
- Prefer read-only audits before implementation.
- Provide complete PowerShell blocks that can be pasted directly.
- Do not require manual editing of executable source files.
- Do not require downloading separate PowerShell scripts.
- Combine compatible operations to reduce paste frequency.
- Keep execution summaries compact.
- Continue to the next safe development step after a passing result.
- Avoid redundant confirmation requests.
- Verify exact approved file inventories.
- Protect unrelated tracked and untracked files.
- Use SHA256 manifests and strict UTF-8 source/document handling.
- Create new files without overwriting existing files.
- Back up approved documents before modifying them.
- Append development knowledge rather than replacing history.
- Keep production, desktop output and Dolphin operation separate.
- Save explicit checkpoints to GitHub and verify remote alignment.

### Next development entry

After this checkpoint is committed and verified remotely:

    C-4-D: COMPLETE within documented diagnostic scope.
    B-4: INCOMPLETE.
    NEXT: B-4-POST-D-GAP-REVIEW

The next step is a read-only gap review of the existing B-4 inventory.

Review priorities:

- Existing berry update and ability schedule compatibility.
- Residual effects not yet covered by the integrated scheduler.
- Remaining volatile duration and terminal-event mechanics.
- Perish Song and other terminal residual effects.
- Replacement timing and lifecycle evidence.
- Runtime ordering and speed evidence acquisition.
- Probability coverage and held-result propagation.
- Existing modules that can be reused without replacement.

The next step identifier is a review entry point, not a claim that
the remaining implementation order has already been finalized.

Do not restart C-4-D-1 through C-4-D-7 unless new evidence or
a regression requires a targeted review.

### Development file SHA256 manifest

- `src/gen4_residual_ability_event.js` : `11C8BB215B322330489A527ABCAFDD8EB37B05679FFED0CEA5F4A3163E685B09`
- `src/gen4_residual_ability_schedule.js` : `E867615CD25AD7CA7EA9EC3614BE6A7FEC06BC582CDD575A95D0784B796CAA9A`
- `tests/gen4_residual_ability_event_test.js` : `F694256CA68FD62C8FDBCC34CAE46A7B893B4A21BC8923E20FA0FEBA4C923633`
- `tests/gen4_residual_effective_ability_test.js` : `EBEF3CD6F4245002DC87C4DD317E939C9F06AB89B8EABA4E6458A67DCCB96E6B`
- `tests/gen4_residual_ability_reference_test.js` : `A370F0284BEE549411AA5173FA1FDE81EB2E33BC0E382FC354FB6D01A079D259`
- `tests/gen4_residual_ability_schedule_test.js` : `DAE7B78370E577D627479CBD742EBFC2873A151E9DE1ABCAC8B155EDB28156AC`
- `tests/gen4_residual_ability_complex_reference_test.js` : `FF2FCA7EA7004B0DB1063486AE9CCBD84F1ED99E50EF4E8C3CB55AD197B4D53A`

### Final regression suite inventory

- `tests/gen4_berry_confusion_integration_test.js` : PASS
- `tests/gen4_berry_consumption_test.js` : PASS
- `tests/gen4_berry_effect_test.js` : PASS
- `tests/gen4_berry_eligibility_test.js` : PASS
- `tests/gen4_berry_stat_effect_test.js` : PASS
- `tests/gen4_berry_status_effect_test.js` : PASS
- `tests/gen4_berry_update_boundary_test.js` : PASS
- `tests/gen4_binding_complex_residual_test.js` : PASS
- `tests/gen4_binding_lifecycle_test.js` : PASS
- `tests/gen4_binding_state_test.js` : PASS
- `tests/gen4_residual_ability_event_test.js` : PASS
- `tests/gen4_residual_ability_schedule_test.js` : PASS
- `tests/gen4_residual_ability_suppression_test.js` : PASS
- `tests/gen4_residual_berry_compatibility_test.js` : PASS
- `tests/gen4_residual_binding_event_test.js` : PASS
- `tests/gen4_residual_effective_ability_test.js` : PASS
- `tests/gen4_residual_embargo_event_test.js` : PASS
- `tests/gen4_residual_handler_order_test.js` : PASS
- `tests/gen4_residual_item_event_test.js` : PASS
- `tests/gen4_residual_orb_event_test.js` : PASS
- `tests/gen4_residual_order_test.js` : PASS
- `tests/gen4_residual_ordered_schedule_test.js` : PASS
- `tests/gen4_residual_recovery_event_test.js` : PASS
- `tests/gen4_residual_scheduler_test.js` : PASS
- `tests/gen4_residual_status_event_test.js` : PASS
- `tests/gen4_residual_update_integration_test.js` : PASS
- `tests/gen4_residual_update_projection_test.js` : PASS
- `tests/gen4_residual_weather_event_test.js` : PASS
- `tests/gen4_self_faint_action_test.js` : PASS
- `tests/gen4_self_faint_attack_turn_test.js` : PASS
- `tests/gen4_self_faint_terminal_test.js` : PASS
- `tests/gen4_self_faint_turn_adapter_test.js` : PASS


## C4-E-RECOVERY-CHECKPOINT-20261209

### Checkpoint classification

- Date: 2026-12-09.
- Branch: develop.
- Parent checkpoint:
  87a8b20485065f468fe2642b1ae9a8f9cb4ce59e.
- Scope: BI010-3-E-4-B-4-C-4-E.
- Classification: intermediate development recovery checkpoint.
- C-4-E is not complete.
- B-4 is not complete.
- Production battle selection and Dolphin execution remain unauthorized.

### Nightmare and Curse residual implementation

The following diagnostic modules are preserved:

- src/gen4_residual_volatile_damage_event.js
- src/gen4_volatile_damage_lifecycle.js
- src/gen4_residual_volatile_damage_integration.js

Nightmare and Curse use generation-four residual damage
of one quarter of base maximum HP, with integer rounding
and a minimum damage of one when damage is applicable.

Magic Guard prevents applicable indirect damage.
Confirmed ability suppression disables that protection.

Nightmare status lifecycle and Curse transfer lifecycle
are handled separately from direct residual callbacks.

The raw Nightmare callback intentionally does not infer
sleep-state validity from the callback invocation alone.
Status transitions and lifecycle reconciliation are
separate evidence boundaries.

Normal switching removes Nightmare and Curse from the
incoming active state unless a supported transfer applies.
Curse can be transferred through confirmed Baton Pass.
Nightmare is not transferred through Baton Pass.

The implemented switch reconciliation does not constitute
complete outgoing bench-state lifecycle reconciliation.

Confirmed faint transitions clear the supported volatile
damage effects. Other volatile lifecycle effects require
their own validated reconciliation.

### Handler-ordered diagnostic integration

The integration reuses the existing handler-order scheduler,
effective-ability resolution and ability residual adapters.

The supported volatile events are collected from confirmed
initial active states.

The current implementation does not establish complete
dynamic registration of newly acquired residual effects
during a residual phase.

Handler ordering uses supplied speed and metadata evidence.
Neutral priority/effect-order values used by historical
comparison fixtures are test assumptions, not general
production metadata verification.

The integration remains diagnostic-only.

### Persistent test assets

The following test modules are included:

- tests/gen4_residual_volatile_damage_event_test.js
- tests/gen4_volatile_damage_lifecycle_test.js
- tests/gen4_residual_volatile_damage_integration_test.js
- tests/gen4_residual_volatile_damage_reference_test.js
- tests/gen4_volatile_damage_lifecycle_reference_test.js
- tests/gen4_residual_volatile_damage_complex_reference_test.js

Historical reference work included direct callback,
natural lifecycle, complex interaction and lethal
boundary comparisons against Pokemon Showdown Gen 4.

### Historical combined residual evidence

The historical combined reference inventory consisted of:

- Group A: 33 scenarios, 1056 observations.
- Group B: 42 scenarios, 1344 observations.
- Total: 75 scenarios, 2400 observations.

Historical comparisons covered weather, burn, poison,
toxic poison, held items, recovery effects, Leech Seed,
binding, Nightmare, Curse and selected ability effects.

The historical replay classified 224 observations as
requiring berry-boundary integration.

Of the remaining 2176 observations, 2112 initially matched
and 64 were held by older effective-ability adapters.

The 64 held observations consisted of:

- magic_guard_suppressed: 32.
- binding_magic_guard_suppressed: 32.

The historical in-memory candidate replay matched
2176 of 2176 non-berry observations after the adapter fix.

IMPORTANT:
The full 2400-observation runtime dataset and its original
PowerShell session objects were not recovered in the
current session. The historical 2176/2176 result has not
been independently replayed after session recovery.

The historical result must not be promoted to current
full integration acceptance evidence.

### Effective-ability adapter correction

The following existing modules were minimally corrected:

- src/gen4_residual_weather_event.js
- src/gen4_residual_binding_event.js

Both now reuse the shared effective-ability resolution
contract rather than treating confirmed suppression as
an unknown effective ability.

The shared contract distinguishes:

- A known active ability: normalized ability identifier.
- Confirmed suppression: empty string.
- Unknown or contradictory evidence: null.

Confirmed suppression must not be conflated with
missing ability evidence.

Unknown and contradictory suppression evidence continues
to require a held result.

The following existing tests were updated to reflect
the corrected contract:

- tests/gen4_residual_weather_event_test.js
- tests/gen4_residual_binding_event_test.js

The old tests required all confirmed suppression states
to be held. That obsolete requirement was replaced by
the validated suppression behavior.

### Recovery validation

RECOVERY-1 recovered the nine pending source/test files
and the existing related regression inventory.

RECOVERY-2 reconstructed the four minimal patch candidates.

RECOVERY-3 identified and corrected a UTF-8 BOM handling
defect in the PowerShell development harness.

A culture-sensitive StartsWith comparison treated
the BOM character as ignorable even when the file had
no BOM. Subsequent Substring(1) removed the first
double quote from the strict-mode directive.

The corrected process uses byte-level BOM detection
and ordinal string comparisons.

All four candidates were reconstructed from the original
file bytes and verified against their exact replacement
anchors.

RECOVERY-4 initially passed all on-disk implementation
tests but was rolled back because Git newline warnings
were treated as terminating PowerShell errors.

RECOVERY-4-R1 corrected native command handling.
Only recognized LF/CRLF warnings for approved files
were accepted. Git configuration was not changed.

Confirmed recovery results:

- Candidate verification: 4/4.
- On-disk syntax: 4/4.
- Shared ability guards: 10/10.
- Related regression suites: 50/50.
- Direct tests: 2/2.
- Direct reproducibility: 2/2.
- Unchanged protected files: 2067/2067.
- Pending new files preserved: 9/9.
- Unrelated untracked files preserved: 16/16.

### Development workflow requirements

1. Start each resumed session with read-only validation.
2. Verify branch, local HEAD, remote HEAD and file scope.
3. Reuse existing modules before introducing new modules.
4. Keep diagnostic evidence separate from production state.
5. Combine safe PowerShell operations into one paste.
6. Do not request repeated approval between routine steps.
7. Return the next executable development step after
   receiving the compact execution summary.
8. Capture native exit codes immediately.
9. Do not treat all native stderr output as a failure.
10. Accept only explicitly recognized benign warnings.
11. Never suppress genuine Git, Node or test failures.
12. Detect UTF-8 BOM by bytes, not culture-sensitive
    string comparison.
13. Preserve source encoding and newline convention.
14. Verify exact replacement anchors and candidate hashes.
15. Back up approved files before writing.
16. Do not modify unrelated files or untracked assets.
17. Never use blanket git add or destructive Git cleanup.
18. Persist important checkpoints outside volatile
    PowerShell session variables.
19. Preserve executable reference generators, inputs,
    outputs, hashes and scenario inventories when available.
20. Keep historical results distinct from current replayed
    results.
21. Do not claim completion from a historical test count
    alone.
22. Keep production execution and Dolphin disabled during
    diagnostic development.
23. Use compact FINAL SUMMARY output, with detailed
    diagnostics limited to the first relevant failures.

### Next development step

RECOVERY-SAVE is an intermediate preservation checkpoint.

NEXT: C-4-E-5-C-3-A-RECOVERY-REFERENCE.

Reconstruct and persist the original 75-scenario,
2400-observation reference inventory.

Recover the reference generators and conversion contracts
from persistent tests and available development evidence.

Verify the reconstructed inventory rather than assuming
that the previous session data is still available.

Revalidate the 2176 non-berry observations using the
corrected on-disk weather and binding adapters.

After successful replay:

- C-4-E-5-C-3-B: berry update-boundary integration.
- C-4-E-5-C-4: complete combined reference comparison.
- C-4-E-5-C-5: probability, terminal, replacement and
  invalid-evidence boundary verification.
- C-4-E-5-C-6: persistent combined regression tests.
- C-4-E-6: documentation and intermediate save.

The remaining residual mechanics and full B-4 integration
must be evaluated separately.
