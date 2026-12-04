# Battle Information Specification

## Version

Schema version: 1
Implementation stage: BI-003D
Generation: 4
Initial target: Level 50 singles, 6 choose 3

## Purpose

Provide a shared information layer for Dolphin and Showdown.
Reuse existing EnemyBelief and strategic agents.

## Architecture

- Python owns the information storage layer.
- SQLite persistence will be introduced in BI-004.
- Node.js receives read-only normalized information.
- Existing action ledger remains independent.
- No emulator control is authorized by this layer.

## Planned storage entities

- battles
- observations
- evidence
- events
- event_evidence
- state_checkpoints
- inference_checkpoints
- decisions

## Identity

Pokemon IDs are stable within a battle.
Species and screen position are not identity keys.
Unconfirmed enemy team slots remain unknown.

## Information certainty

CONFIRMED: verified fact with evidence.
OBSERVED: directly observed information.
INFERRED: estimated information.
UNKNOWN: unavailable or unverified information.
CONFLICT: inconsistent information requiring resolution.

Inference must not silently become confirmed information.

## HP

EXACT: current and maximum HP.
PERCENT: observed percentage, including fractional values.
RANGE: lower and upper percentage bounds.
UNKNOWN: no numeric value.

Do not reconstruct hidden opponent exact HP as fact.

## PP

Current and maximum PP are independently nullable.
Unknown PP must not be replaced by initial or maximum PP.

## Status

null means unknown.
none means observed absence of major status.
brn, par, slp, frz, psn and tox represent major status.

## Actions

Input submission, move execution, PP verification and
effect verification are independent fields.

RECONCILED in the action ledger does not imply execution.
A false verification flag does not prove the event did not occur.

## Events

Event IDs identify individual events.
Sequence is independent from the game turn.
Unknown turn numbers remain null.
Timestamps include timezone information.

## Persistence and replay requirements

Duplicate IDs with identical content must be idempotent.
Duplicate IDs with different content must be rejected.
Replay must produce deterministic state.
Evidence provenance must survive replay.
Completed battles cannot authorize further actions.

## Existing integration

Reuse BattleState, BattleEvidence, EvidenceContext,
EnemyBelief, LiveEnemyInference and strategic agents.

Existing Dolphin sessions and action ledger are not modified.


## Implemented schema scope

- Common domain types and validation
- Battle, evidence and observation records
- Deterministic Python JSON serialization
- SHA256 content hashing
- Immutable nested event and observation payloads
- Initial typed event validation
- Participant reference validation
- Exact enemy HP rejection at context validation

Context validation is mandatory before state reduction.
Schema validation alone cannot determine participant sides.

## Supported initial events

- BATTLE_STARTED
- BATTLE_ENDED
- POKEMON_OBSERVED
- HP_OBSERVED
- PP_OBSERVED
- STATUS_OBSERVED
- ACTION_SELECTED
- ACTION_SUBMITTED
- ACTION_RECONCILED
- MOVE_EXECUTED
- SWITCH
- FAINT
- ITEM_REVEALED
- ITEM_ACTIVATED
- ABILITY_REVEALED

Unsupported event types are rejected.

## Remaining implementation

- State reducer and lifecycle validation
- Conflict handling and event ordering
- Complete typed event payload coverage
- Evidence reference integrity
- SQLite persistence
- Deterministic replay
- Completed battle importer
- Enemy inference adapter
- AI integration

No emulator execution is authorized.


## BI-003 implementation status

The initial pure state reducer is implemented.

Implemented:

- Immutable battle state
- Stable participant identities
- Battle lifecycle management
- Initial appearance and switching
- HP, PP and status observation history
- Last-known observation preservation
- Observation freshness flags
- Confirmed faint tracking
- Item and ability observations
- Item activation history
- Action selection, submission and reconciliation
- Observed move execution history
- Duplicate event idempotence
- Conflicting duplicate rejection
- Strict event sequence validation
- Enemy exact HP and PP rejection
- Deterministic replay and content hashing

Event sequence is authoritative for replay order.
Wall-clock timestamps do not determine event order.

Action reconciliation does not prove move execution.
Stale observations must not be treated as current facts.
Unknown observations do not erase last-known values.

ENTER_FIELD is supported for initial appearances
and replacement after a confirmed faint.

## BI-003D validation

The integration fixture uses synthetic events.
It is not an imported Dolphin battle record.

Expected cumulative tests: 124.

## Next stage: BI-004

Implement independent SQLite persistence.

Requirements:

- Preserve the existing Dolphin action ledger.
- Store immutable events and evidence references.
- Reject conflicting duplicate event IDs.
- Use transactions for state and event updates.
- Support deterministic replay after reopening.
- Keep inference data separate from observations.
- Never authorize emulator execution.

## Remaining limitations

- Full event payload coverage is incomplete.
- Evidence references are not yet persisted or resolved.
- Rejected conflicts are not yet stored.
- Historical timestamps may require nullable occurrence times.
- Item consumption and replacement are not yet supported.
- Dynamic ability changes are not yet supported.
- Damage, weather, boosts and action-order events remain pending.
- Node.js integration remains pending.
- No actual Dolphin battle has been imported.

## BI-004: Persistent Battle Information

### 1. Implementation status

- Status: COMPLETE.
- Database schema version: 1.
- Battle information schema version: 1.
- Diagnostic export version: 1.
- Development branch: develop.
- Previous confirmed baseline: a66410a462488dc10f72793467a1895eb2020acd.
- Production battle information database has not been created.
- Existing Dolphin action ledger remains unchanged.
- No live emulator operations were performed.

### 2. Database architecture

SQLite is the authoritative persistence layer for battle information.
The action ledger remains a separate subsystem.

Implemented modules:

- battle_information/database_schema.py
- battle_information/database.py
- battle_information/store.py
- battle_information/exporter.py
- src/battle_information_reader.js

Default future production database:

    data/battle_information/battle_information.db

The database contains eight STRICT tables:

- schema_metadata
- battles
- evidence
- observations
- observation_evidence
- events
- event_evidence
- state_checkpoints

Foreign keys enforce battle ownership and evidence relationships.
Schema validation checks application ID, database version,
table definitions, indexes, metadata and STRICT table properties.

Existing unrelated databases and unsupported schema versions
must not be silently modified or migrated.

Database creation is explicit.
Read-only access must not create a missing database.

### 3. Record persistence

BattleInformationStore provides persistence for:

- BattleRecord
- EvidenceRecord
- ObservationRecord
- BattleEvent

Canonical JSON and SHA-256 hashes are used to verify record
consistency.

Indexed record fields and evidence relationships are checked
against the serialized record.

An identical record is an idempotent no-op.
The same identity with different content is rejected.

Evidence references must resolve within the same battle.

The original BattleRecord is an immutable creation record.
Current status and outcome are derived from event replay.

get_battle() returns the creation record.
get_state() returns the current reconstructed battle state.

### 4. Event persistence

Implemented interfaces:

- save_event(event)
- save_events(events)
- get_event(battle_id, event_id)
- get_events(battle_id)
- get_state(battle_id)

Events are ordered by a contiguous sequence beginning at 1.

Event IDs and sequence numbers are unique within each battle.

Existing event validation and reducer logic are reused.
Invalid transitions, sequence gaps, conflicting IDs and
unsupported event payloads are rejected.

Duplicate events remain idempotent after battle completion.

Event replay does not authorize emulator operations.

### 5. Transactions and recovery

save_bundle() supports battles, evidence, observations and events
within a single write transaction.

An error during the bundle causes the entire transaction
to roll back.

BEGIN IMMEDIATE serializes competing writers.

Recovery tests confirmed:

- Uncommitted events are removed after process termination.
- Committed events survive process termination.
- Retrying committed events does not duplicate records.
- Retrying rolled-back events is permitted.
- Concurrent identical events produce one insertion.
- Concurrent conflicting events produce one conflict.
- Uncommitted data is not visible to another reader.
- No orphan event-evidence links remain after tested crashes.

These tests cover process termination and concurrent processes.
They do not establish durability under power loss or hardware failure.

### 6. State checkpoints

Implemented interfaces:

- save_checkpoint(battle_id, sequence=None)
- get_checkpoint(battle_id, sequence=None)
- restore_state(battle_id)
- verify_checkpoints(battle_id)

Checkpoints contain:

- Battle identity
- Event sequence
- Canonical reconstructed state
- State content hash
- Hash of the ordered event-content hashes

A checkpoint is verified against replayed event history.
Corrupted checkpoints are rejected rather than overwritten.

Historical checkpoints and subsequent event replay are supported.

Current verification still replays event history.
Checkpoint-based performance optimization is deferred.

### 7. Python to Node.js interface

Python CLI:

    py -B -m battle_information.exporter --database PATH --battle-id ID

Node.js interface:

    readBattleInformation({
        databasePath,
        battleId,
        pythonExecutable
    })

Node.js invokes the Python exporter without a shell.

The exporter uses a read-only database transaction and returns
a consistent diagnostic JSON snapshot.

The snapshot contains:

- Export, database and battle schema versions
- Battle creation record
- Reconstructed battle state
- Ordered event history
- Evidence records
- Observation records
- Last event sequence
- Checkpoint count
- Safety flags

The Node.js reader validates versions, identities, event sequences,
evidence references and safety flags.

Returned JSON objects are recursively frozen.

Mandatory export flags:

    read_only: true
    execution_authorized: false
    ready_for_execution: false
    ready_for_ai: false
    export_scope: diagnostic

This is not an AI-ready input format.

Generic observation payloads may contain information that is
unsuitable for an opponent-information-restricted AI.

A separate allowlisted AI projection and privacy validation
are required before inference or strategic integration.

### 8. Full integration verification

The existing 29-event synthetic battle fixture was reused.

Verified:

- All 29 events preserved.
- Five Pokemon identities preserved.
- Same-species opposing Pokemon remain distinct.
- Final outcome LOSS.
- Previous enemy HP observation 42.5 percent preserved.
- Final enemy HP observation 31.72 percent preserved.
- Earthquake PP 15/16 preserved.
- Burn status preserved.
- Quick Claw activation preserved.
- Unexecuted action not treated as an executed move.
- All three own selected Pokemon fainted.
- Stale HP and PP observations remain marked stale.
- Three historical checkpoints verified.
- Python and Node.js exports match.
- Duplicate import does not modify the database.
- Repeated read-only exports preserve the database hash.

The own Tyranitar HP observation of 46/207 is historical,
not its current HP after fainting.

The fixture is synthetic and must not be represented as
an imported real battle.

### 9. Regression results

Python battle information tests:

- Existing schema, records and reducer: 124.
- SQLite initialization: 18.
- Record persistence: 26.
- Event persistence: 29.
- Checkpoints and atomic bundles: 24.
- Crash recovery and concurrency: 8.
- Python exporter: 16.
- Full database integration: 17.
- Total Python: 262 PASS.

Node.js:

- Battle information reader: 11 PASS.
- Gen4 mechanics: 65 PASS in BI-004G.
- Gen4 residual ordering: 19 PASS in BI-004G.

Cumulative total: 357 PASS.

The Gen4 results do not establish complete cartridge or
Pokemon Battle Revolution mechanics equivalence.

### 10. Performance measurements

Measured on the development Windows PC.

Fixture:

- Events: 29.
- Checkpoints: 3.
- Database size: 143360 bytes.
- Canonical JSON size: 24085 bytes.
- Samples per measurement: 5.

Standalone integration test:

- Python min/median/max: 40.877/42.518/43.342 ms.
- Node end-to-end min/median/max: 255.119/273.827/288.696 ms.

Full Python regression run:

- Python min/median/max: 40.498/41.418/42.603 ms.
- Node end-to-end min/median/max: 253.879/258.788/264.945 ms.

Node end-to-end measurements include Node and Python startup,
database reading, replay, validation and JSON serialization.

Database hash remained unchanged.

Long-history scalability has not been measured.

### 11. Remaining limitations

- No production database or real battle import yet.
- No database migration implementation.
- No complete independent Gen4 mechanics validation.
- No AI-ready privacy-filtered projection.
- No integration with the existing Bayesian inference engine.
- No strategy engine integration.
- No live Dolphin integration.
- Checkpoint validation still requires event replay.
- Record hashes detect consistency failures but do not provide
  cryptographic authentication against coordinated tampering.
- Evidence file contents require separate verification.
- Generic observations require typed validation before AI use.

### 12. Next development stage

BI-005: Import the previously completed Dolphin battle.

Begin with read-only inventory and source verification.

Preserve the original action ledger and existing battle artifacts.
Do not infer missing events or turns from filenames or timestamps.

Keep submitted input, executed moves, PP consumption,
move effects and reconciliation status separate.

Unknown observations must remain unknown.

Use a temporary database for initial import validation.
Production database creation requires a separate approved step.

Subsequent stages:

- BI-006: Existing Bayesian inference integration.
- BI-006V: Independent Gen4 mechanics verification.
- BI-007: Dolphin HP ranges and damage decomposition.
- BI-008: Event recognition.
- BI-009: Privacy-filtered read-only AI input.
- BI-010: Strategic integration and regression.
- BI-011: Documentation and persistence.
- BI-012: Separate offline emulator integration.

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
## BI-006B - Expanded enemy inference foundation

### Completion status

- Implementation and scoped regression validation completed.
- Final checkpoint: BI-006B-6J-10C.
- Regression tests: 26/26 PASS.
- Runtime AI integration remains pending.
- No emulator input or production database creation.

### Candidate generation

- Gen IV level-50 stat calculation and validation.
- Individual IV/EV stat candidate enumeration.
- Nature, IV, EV, ability, item and calculated-stat identities.
- Stable candidate identity independent of dynamic battle state.
- Legacy and expanded candidate generation coexist.
- Legacy estimator remains the default EnemyBelief estimator.
- Expanded estimators are explicitly injectable.
- Role-based heuristic priors use species and observed moves.
- Slow-role incentives include Trick Room, Gyro Ball and Payback.
- Low Attack IV candidates for special attackers.
- Mixed, bulky, fast and slow build templates.
- Probability normalization and candidate identity validation.

### Hidden Power inference

- Gen IV IV-parity type and power calculation.
- Explicit candidate-specific Hidden Power move type and base power.
- Typed and untyped Hidden Power observations.
- Contradictory known types are rejected.
- Adaptive exploration stages:
  - Stage 0: power 68-70.
  - Stage 1: power 65-70.
  - Stage 2: power 30-70.
- Expansion occurs on relevant Hidden Power damage contradictions.
- Ordinary move contradictions do not independently trigger expansion.
- Stage expansion is monotonic within the tracked record.
- Historical evidence is replayed after candidate regeneration.
- Adaptive estimator rebuilds evidence in a single pass per stage.

### Bayesian evidence handling

- Damage, dealt damage and action-order evidence.
- Evidence deduplication by type and event ID.
- Transactional in-memory updates.
- Invalid updates do not replace the previous valid record.
- Contradictions are recorded with evidence identifiers.
- Zero-prior candidates do not establish positive-mass compatibility.
- Historical status, boosts, known item, known ability and HP retained.
- Numeric and object HP percentage representations supported.
- Known item removal and replacement tested.
- Current battle configuration is restored after historical replay.

### Candidate compression

- Equivalent candidates grouped by calculated battle stats,
  species, level, maximum HP, current HP, item, ability,
  status, boosts and Hidden Power type/power.
- Group probability mass evaluated through a representative.
- Individual posterior probabilities restored proportionally.
- Candidate identities and original configurations preserved.
- Individual previousProbability and supported damage diagnostics
  restored.
- Contradictory compressed observations fall back to direct inference
  to preserve exact direct-updater diagnostics.
- Action-order inference remains direct.
- Compression is opt-in at the belief-engine level.
- Automatic belief-engine compression is restricted to tested
  Hidden Power contexts.
- Direct fallback is used outside the configured eligibility gate.

### Final validation

- 26 scoped JavaScript regression tests passed.
- Historical HP tests passed for both numeric and object inputs.
- Eruption reference damage: 154 at 100 percent HP,
  40 at 25 percent HP.
- Known item history test: Life Orb damage 124,
  no-item damage 96.
- Historical HP and known-item test posterior error: zero.
- Diagnostic comparison: 480 candidates.
- Diagnostic comparison maximum error: 4.163336342344337e-17.
- Same-type and incompatible-type contradiction fallback:
  exact direct-result equality.

### Performance benchmark

BI-006B-6J-10A measured nine species/stage scenarios,
five alternating direct/compressed measurement pairs per scenario.
Candidate generation was excluded from the timed interval.

| Species | Stage | Candidates | Evaluated | Direct median ms | Compressed median ms |
|---|---:|---:|---:|---:|---:|
| Zapdos | 0 | 160 | 107 | 3.758 | 3.114 |
| Zapdos | 1 | 320 | 221 | 7.018 | 5.446 |
| Zapdos | 2 | 2560 | 1727 | 53.354 | 41.045 |
| Bronzong | 0 | 160 | 102 | 3.307 | 2.364 |
| Bronzong | 1 | 320 | 217 | 7.019 | 5.149 |
| Bronzong | 2 | 2560 | 1664 | 52.084 | 39.299 |
| Heatran | 0 | 200 | 106 | 4.120 | 2.358 |
| Heatran | 1 | 400 | 224 | 8.132 | 5.192 |
| Heatran | 2 | 3200 | 1722 | 66.112 | 41.092 |

- Median speed ratio: 1.207-1.747.
- Candidate evaluation reduction: 30.94-47.00 percent.
- Candidate comparisons: 49,560 including contradiction audit.
- Maximum posterior error: 2.636779683484747e-16.
- Maximum measured compressed time: 42.330 ms.
- Earlier adaptive rebuild benchmark: 7.637x versus the
  earlier repeated-rebuild reference in its specific test scenario.
- These are local component benchmarks, not end-to-end AI latency.
- Final contradiction fallback adds direct reevaluation cost.
- Performance benchmark preceded the final HP helper and
  contradiction fallback changes.

### Known limitations

- Candidate templates are heuristic and not exhaustive legal
  joint IV/EV enumeration.
- Hidden Power stage 2 is not exhaustive across all IV assignments.
- Priors are not calibrated competitive usage probabilities.
- Soft likelihoods do not guarantee hard joint consistency.
- Unknown historical HP may fall back to current candidate HP.
- Missing current HP may be treated as full HP.
- Displayed HP percentages use a point estimate, not a complete
  possible-HP distribution.
- Unknown historical item/ability transitions are not fully modeled.
- Candidate regeneration after item/ability changes may change
  candidate support and prior weights.
- Compression equivalence is not established for every possible
  Gen IV move, ability, item or field combination.
- Public compression helper must not be treated as universally safe.
- Independent cartridge-level mechanics validation remains pending.
- New inference modules are not yet integrated into live AI decisions.
- No autonomous emulator loop is authorized.

### Deferred regression issues

Five existing test failures were reproduced against baseline
e8c8f4d1341a6b2a4eddd6c81a298497a2f4b68e:

- enemy_build_selection_test.js
- fast_attack_turn_test.js
- parallel_equivalence_test.js
- strategic_v03_test.js
- v05_optimized_equivalence_test.js

These are deferred to BI-010. The 26/26 result is scoped
to the approved inference regression suite, not the entire repository.

### Safety and next work

- Existing action ledger SHA-256 unchanged.
- No ledger WAL, SHM or journal sidecars.
- Production battle information database not created.
- No Dolphin operation performed.
- Completed historical battle must not be resumed.
- RECONCILED ledger state does not prove move execution.
- Next: remaining BI-006 mechanics/evidence integration review,
  followed by BI-007 HP ranges and damage decomposition.
- BI-008: event recognition.
- BI-009: read-only AI input integration.
- BI-010: strategy and regression repair.
- BI-011: persistence and documentation.
- BI-012: separately authorized offline integration.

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

### Diagnostic data contract

Observation:
- schema_version
- quality
- diagnostic_percent_range
- range_calibrated
- exact_hp_verified
- usable_for_inference

Timeline identity:
- battle_id
- subject_id
- species
- appearance_id
- sequence
- continuity_confirmed

Event identity:
- event_id
- battle_id
- subject_id
- species
- appearance_id
- previous_sequence
- current_sequence
- kind
- observed

Bridge output:
- attribution
- before_candidates
- after_candidates
- damage_candidates
- diagnostic_damage_range
- diagnostic_available
- formal_evidence
- formal_evidence_authorized
- formal_candidate_elimination_authorized
- probability_update_authorized
- usable_for_inference
- execution_authorized
- ready_for_execution

A diagnostic_available value of true is not permission to update
candidate probabilities.

The formal_evidence field must remain null at this checkpoint.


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

### Diagnostic observation contracts

ActorMoveMessageRecognizer:
- Recognizes supported move and actor candidates.
- Actor and move candidates are not verified events.

MessageEventTimeline:
- Monotonic sequence validation.
- Duplicate suppression.
- Conservative boundary handling.
- Holds changed messages without established boundaries.

DiagnosticMessageObserver:
- Combines boundary detection and message timeline.
- Stable command screens provide diagnostic boundary candidates.
- Caller continuity flags are not provenance verification.

associate_message_hp:
- Adjacent observation association.
- Requires compatible identity and diagnostic HP decrease.
- Does not establish actual damage cause.

associate_message_hp_window:
- Supports bounded windows of up to 120 frames.
- Requires complete supplied message sequence.
- Rejects incompatible HP increases and message conflicts.
- Does not interpolate HP.

gate_hp_observation:
- Accepts contiguous diagnostic HP ranges only on
  battle_command and battle_move screens.
- Message display and unsupported screens are unavailable.
- low_or_unknown observations remain unavailable.
- Availability is not calibrated visibility verification.

HPVisibilityTracker:
- Separates current HP from stale reference HP.
- Resets references on identity or continuity changes.
- Records restoration candidates without verifying HP change.

analyze_hidden_hp_interval:
- Accepts 3 to 120 supplied frames.
- Requires available initial and final HP observations.
- Requires unavailable intermediate HP observations.
- Checks stream, battle, subject, appearance and side consistency.
- Rejects sequence gaps and switch screens.
- Reports diagnostic endpoint percentage-point differences.
- Single-message temporal association requires one compatible
  diagnostic message candidate.
- Does not attribute actual damage to individual moves.

### Runtime integration requirements

The above modules remain diagnostic building blocks.
A production observation envelope must bind all outputs
to the same captured frame and verified identity context.

The continuous HP window API assumes that its input
observations have already passed availability checks.

No diagnostic association may be converted directly
into formal historical damage evidence.

Known gaps:
- No independent recognition calibration.
- No verified live stream provenance.
- No verified event coverage.
- No reliable same-turn multi-message segmentation.
- No general HP panel detector for unknown screens.
- No calibrated low-HP renderer model.
- No automatic inference authorization.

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
