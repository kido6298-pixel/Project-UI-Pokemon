- Verified custom Generation IV singles 6-to-3 rules.
- Completed automated 3v3 battle.
- Verified forced switching and weather effects.
- Added local battle log output.

## Simulation framework
- Separated simulation and decision logic.
- Implemented 120 ordered team selections.
- Implemented random battle agent.
- Added voluntary switching.
- Added structured decision logs.
- Fixed duplicate stream cleanup error.
- Completed 100 battles without errors.
- Measured 139.4 battles per second.
- Verified seeded battle reproducibility.

## Player observation
- Added player-specific observation interface.
- Corrected HP reporting configuration.
- Fixed draw detection.
- Passed HP privacy and reproducibility tests.
- Passed 1000-battle stress test.

## Strategic AI v0.1
- Added structured battle state.
- Added Gen 4 damage and speed prediction.
- Added damage-based strategic decisions.
- Completed 4000-battle benchmark.
- Achieved 89.9% win rate against RandomAgent.
- Preserved v0.1 baseline and benchmark results.

## Strategic AI v0.2
- Added exact own Pokemon stat reconstruction.
- Added incoming damage and action order evaluation.
- Added pre-action knockout risk scoring.
- Completed 6000-battle benchmark without errors.
- Achieved 50.65% win rate against v0.1.
- Achieved 90.65% win rate against RandomAgent.
- Preserved v0.2 benchmark results.

## Strategic AI v0.3

- Added switch safety and entry hazard evaluation.
- Added offensive matchup evaluation.
- Added integrated switch value evaluation.
- Added strategic forced replacement.
- Tested 13,200 battles across switch policies.
- Selected forced replacement optimization as default.
- Preserved experimental voluntary switching.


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

- Added probabilistic enemy builds and ability candidates.
- Added move-order and damage-based inference.
- Added live evidence extraction and persistent enemy beliefs.
- Added HP display inversion and defensive inference.
- Added realistic-team validation and paired benchmarks.
- Fixed outgoing damage statistics aggregation.
- Completed 200 battles with zero processing errors.
- Improved paired realistic-team MAE by 69.77%.
- Prepared multi-build strategic integration for v0.5.

## Strategic AI v0.5 optimized

### Added
- Posterior build selection and live build refresh.
- Multi-build strategic agent v0.5.
- Exact calculation cache.
- HP dependency analysis and normalized damage cache.
- Lightweight cache implementation.
- Optimized attack-turn evaluation.
- Intermediate and optimized agent variants.
- Unit tests, integration tests and benchmark snapshots.

### Fixed
- Floating-point HP percentage precision in posterior refresh.

### Performance
- Original normal execution: 73.456s / 20 battles.
- Optimized execution: 34.847s / 20 battles.
- Approximately 2.108x speedup.
- Exact equivalence confirmed for tested decisions and scores.

### Remaining
- Parallel simulation.
- Larger strength benchmarks.
- Status moves and setup strategy.
- Strategic team selection.
- Opponent action prediction.
- Self-play learning.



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



## 2026-11-28 - STEP 184
- Preserve v0.6 party and switch prediction mechanics.
- Add entry ability sequencing and resolved damage.
- Add Pursuit interception and switching integration.
- Correct Gen 4 Pursuit eligibility and paralysis handling.
- Pass 34/34 regression tests.
- Preserve regression report and document limitations.
- Prepare independent Battle Revolution integration phase.
- Keep v0.5 and Project U.I. main application unchanged.

## STEP 185-242 - Dolphin integration checkpoint

Added:
- Dolphin capture, viewport and controller adapters.
- Battle screen and cursor recognition.
- Team stats, identity, move and PP recognition.
- Manual team data overrides and AI conversion.
- Dolphin-specific strategic agent and damage adapter.
- Hidden Power metadata and calculation support.
- Decision guard and screenshot replay validation.
- Local recognition template backup procedure.

Validation:
- Dolphin agent: 6/6.
- Decision guard: 10/10.
- Screenshot replay: 3/3.
- Enemy HP sensitivity confirmed.

Autonomous execution and Project U.I. integration remain pending.



## 2026-11-29 - STEP 243 through STEP 69N-EI-7

### Added

- Guarded live move execution and foreground checks.
- Dynamic cursor navigation.
- SQLite action ledger and duplicate prevention.
- Live HP and changing PP recognition improvements.
- Forced replacement and dynamic party mapping.
- Read-only next-turn session and decision generation.
- Robust selection for uncertain enemy HP.
- Enemy burn recognition and AI propagation.
- Burn residual integration into fast attack prediction.
- Heatproof and Magic Guard handling.
- Save-state restoration verification.
- Loss and battle-end recognition.
- Terminal execution blocking.
- Structured completed-battle record.

### Validation

- PP regression: 236 checks passed.
- Status negative tests: 12/12 passed.
- Result recognition: 90/90 passed.
- Legacy battle regression: 145 passed.
- Terminal execution blocking: 48/48 passed.
- AI determinism passed.

### Milestone

First guarded stepwise live offline battle completed.
Outcome: LOSS.
Nine reconciled actions and zero pending actions.

Final enemy Quick Claw activation was user-confirmed.
Final Crunch was submitted but did not execute.
Final PP consumption remains unknown.

### Next

Begin persistent battle information infrastructure.
Improve historical damage inference, event recognition,
opponent inference persistence and terminal strategy.

Full autonomous execution and victory recognition
remain pending.

## BI-003E - Mechanics Knowledge Foundation

### Added

- Typed battle information schema and records.
- Evidence provenance and certainty validation.
- Immutable battle events and deterministic hashing.
- Battle state reducer and replay support.
- Action verification separation.
- Generation IV mechanics inventory generators.
- Structural, effect and callback indexes.
- Engine source and event order indexes.
- Mechanics coverage registry.
- AI source and dependency audit tools.
- Mechanics runtime and interaction probes.
- Residual ordering regression probes.
- Battle information and mechanics specifications.

### Fixed

- Preserve all 17 Hidden Power definitions.
- Preserve original move IDs for typed variants.
- Discover Showdown generation inheritance directly
  inside the engine index generator.
- Remove generator dependence on temporary
  PowerShell environment variables.

### Verified

- Nine generators completed in an isolated workspace.
- All 79 generated files were byte-identical.
- Final regression commands completed successfully.
- Previously recorded regression baseline: 208 tests.
- Existing tracked files were unchanged before
  this documentation update.
- Completed battle action ledger remained unchanged.

### Known limitations

- Independent external mechanics validation is pending.
- Showdown behavior is not cartridge proof.
- Mechanics candidates are not verified legal definitions.
- Active AI mechanics integration remains incomplete.
- Paralysis rounding and toxic damage formulas
  require independent verification.

### Next

BI-004: SQLite battle information persistence.

## BI-004: Persistent Battle Information

Added:

- Versioned SQLite schema with eight STRICT tables.
- Explicit database initialization and schema validation.
- Immutable battle creation records.
- Evidence and observation persistence.
- Event persistence and deterministic replay.
- Idempotent record and event insertion.
- Atomic mixed-record transactions.
- Crash recovery and concurrent writer tests.
- State checkpoints and integrity verification.
- Read-only Python diagnostic exporter.
- Immutable Node.js diagnostic reader.
- Full 29-event synthetic battle integration tests.

Validation:

- 262 Python tests passed.
- 11 Node.js reader tests passed.
- 84 Gen4 regression tests passed in BI-004G.
- Cumulative total: 357 passed.

No existing Dolphin action ledger modification.
No production battle information database created.
No emulator input or AI decision integration.

Next development stage: BI-005.

## BI-005 Historical Battle Import

- Added observed active Pokemon identity events.
- Added unknown timestamp support.
- Added historical action conversion and evidence enrichment.
- Added completed Dolphin battle importer.
- Verified real battle persistence and duplicate prevention.
- Added historical importer regression tests.
- Preserved original sources and execution safety boundaries.
- Prepared BI-006 Bayesian inference requirements.

<!-- BI-006B-COMPLETION -->
## 2026-11-29 - BI-006B

### Added

- Expanded enemy build candidates and role-based priors.
- Gen IV Hidden Power candidate generation and adaptive exploration.
- Stable candidate identity and probability validation.
- Equivalent candidate compression and diagnostic restoration.
- Shared numeric/object HP percentage conversion.
- Scoped inference regression tests.

### Fixed

- Historical evidence replay across HP and known item changes.
- Zero-prior compatibility handling.
- Transactional belief updates.
- Contradiction diagnostic mismatch through direct fallback.

### Validated

- 26/26 scoped regression tests.
- Nine benchmark scenarios and 45 measured pairs.
- Maximum benchmark posterior error: 2.636779683484747e-16.
- Action ledger unchanged; no production database or emulator input.

### Deferred

- Full HP range inference.
- Unknown item and ability transitions.
- Remaining mechanics coverage.
- Live AI integration.
- Five pre-existing regression failures.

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
