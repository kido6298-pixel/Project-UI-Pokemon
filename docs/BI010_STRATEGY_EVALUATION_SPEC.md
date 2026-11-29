# BI010 Strategy Evaluation Specification

## 1. Scope and status

Project: Project U.I. Pokemon.

Target rules:
- Generation IV singles.
- Six registered Pokemon, three selected Pokemon.
- Level 50 battle target.
- Pokemon Showdown simulation and future Dolphin integration.

This specification records the diagnostic strategy foundation
through BI010-3-E-3-D and the archive checkpoint.

The production AI has not been replaced.
The new evaluation modules are diagnostic components.

## 2. Baseline and motivation

The corrected BI010 baseline benchmark contains 300 battles.

| Opponent | Wins | Losses | Draws |
|---|---:|---:|---:|
| Random | 88 | 12 | 0 |
| v0.5 | 54 | 45 | 1 |
| v0.5 optimized | 54 | 45 | 1 |
| Total | 196 | 102 | 2 |

Overall win rate: 65.33 percent.

The original benchmark result interpretation contained
a winner-label versus player-side comparison error.
The corrected report is the authoritative result for this run.

The benchmark used restricted teams and attack options.
It does not establish general competitive performance.

Observed limitations:
- Incomplete legal action evaluation.
- Unsupported status and complex attack actions.
- Incomplete switch and position evaluation.
- Limited opponent action prediction.
- Score calibration not completed.
- Production observation and execution remain separate.

## 3. Architectural separation

The diagnostic evaluation architecture separates:

1. Legal action enumeration.
2. Move classification.
3. Mechanical calculation.
4. Conditional turn outcome distribution.
5. Common strategic utility scoring.
6. Scenario aggregation.
7. Diagnostic candidate reporting.
8. Future production authorization.

A mechanical calculation result is not an execution command.
A diagnostic score is not formal battle evidence.
An incomplete evaluation must not silently become
a complete strategic recommendation.

## 4. Action inventory

Implementation:
- src/strategic_action_inventory.js
- src/agents/strategic_agent_inventory.js

Tests:
- tests/strategic_action_inventory_test.js
- tests/strategic_agent_inventory_test.js

Responsibilities:
- Enumerate legal actions.
- Preserve legal action ordering and identity.
- Classify attacks, status moves, switches,
  forced switches, team preview and unknown actions.
- Preserve unevaluated actions in the inventory.
- Track evaluation status, score and reason.
- Detect incomplete diagnostic coverage.

Evaluation coverage and legal action management
are distinct concepts.

The diagnostic agent wrapper does not replace
the existing production selection algorithm.

## 5. Common strategic score

Implementation:
- src/strategic_action_score.js

Test:
- tests/strategic_action_score_test.js

Score schema:
- Schema version: 1.
- Scale: experimental_utility_v1.

| Component | Default weight |
|---|---:|
| damage | 1.00 |
| survival | 1.00 |
| knockout | 1.00 |
| status | 0.60 |
| boost | 0.60 |
| position | 0.50 |
| future | 0.85 |
| risk | 0.50 |
| cost | 1.00 |

Risk and cost are subtracted.
Other components are added with their respective weights.

Component values must be finite and within their schema bounds.
Weights must be finite and within the supported range.
Outcome probabilities must form a valid distribution.

These weights are experimental defaults.
They have not been calibrated through competitive battle results.

Unsupported components are not evidence of zero strategic value.

## 6. Conditional attack evaluation

Implementations:
- src/strategic_attack_score.js
- src/strategic_attack_inventory.js

Tests:
- tests/strategic_attack_score_test.js
- tests/strategic_attack_inventory_test.js
- tests/strategic_attack_real_damage_test.js

Responsibilities:
- Evaluate conditional damage distributions.
- Evaluate expected HP changes.
- Evaluate own and enemy knockout probabilities.
- Convert outcomes into common strategic score components.
- Aggregate caller-supplied enemy scenarios.
- Preserve unsupported action classifications.

Damage utility uses enemy HP loss normalized by enemy maximum HP.

Survival utility uses own HP change normalized by own maximum HP.

Knockout utility distinguishes enemy and own knockout outcomes.

These components describe conditional attack exchanges,
not complete battle-winning probabilities.

## 7. Residual and terminal resolution

Implementations:
- src/attack_residual_resolution.js
- src/attack_residual_compat.js

Existing implementations modified:
- src/attack_turn.js
- src/attack_turn_fast.js

Tests:
- tests/attack_residual_resolution_test.js
- tests/attack_residual_integration_test.js

Responsibilities:
- Resolve known terminal battle states.
- Distinguish fainted active Pokemon from eliminated teams.
- Avoid residual damage after a confirmed terminal state.
- Preserve explicit residual ordering requirements.
- Hold unresolved terminal or residual situations.

An explicit residual context is supported.
Legacy compatibility remains available when no explicit
context is supplied.

The legacy compatibility path must not be treated
as complete Generation IV residual mechanics.

## 8. Special move profile

Implementation:
- src/strategic_move_profile.js

Test:
- tests/strategic_move_profile_test.js

Responsibilities:
- Identify move mechanics.
- Distinguish ordinary and special attack evaluation.
- Preserve unsupported mechanics for later implementation.

## 9. Special move power

Implementation:
- src/gen4_special_move_power.js

Test:
- tests/gen4_special_move_power_test.js

Supported mechanics:

### 9.1 Gyro Ball

Power = min(150, max(1, floor(25 * enemySpeed / ownSpeed) + 1)).

Effective speeds must be valid positive integers.
Trick Room changes action order, not the speed ratio itself.

### 9.2 Grass Knot and Low Kick

Target weight in kilograms determines base power.

| Target weight | Power |
|---|---:|
| Less than 10 kg | 20 |
| 10 to less than 25 kg | 40 |
| 25 to less than 50 kg | 60 |
| 50 to less than 100 kg | 80 |
| 100 to less than 200 kg | 100 |
| 200 kg or more | 120 |

### 9.3 Hidden Power

Generation IV type and power are derived from all six IVs.

- Type uses the least significant IV bits.
- Power uses the second least significant IV bits.
- Power range: 30 to 70.
- Explicit typed move names must match the IV-derived type.
- Conflicting typed move names are rejected.

### 9.4 Fixed damage

- Seismic Toss: attacker level.
- Night Shade: attacker level.
- Dragon Rage: 40 HP.
- Sonic Boom: 20 HP.

Type immunity and applicable mechanical conditions
must be handled by the damage calculation layer.

## 10. Special move damage

Implementation:
- src/gen4_special_move_damage.js

Test:
- tests/gen4_special_move_damage_test.js

Responsibilities:
- Validate Pokemon calculation inputs.
- Resolve special move power and type.
- Calculate conditional damage rolls.
- Preserve current HP and maximum HP.
- Report damage range and knockout-on-hit probability.
- Preserve diagnostic authorization flags.

Gyro Ball uses a controlled proxy move calculation
with the resolved base power.

Hidden Power uses the resolved type and power.

This layer is not a complete move legality validator.
It does not independently establish full turn outcomes.

## 11. Effective speed integration

Implementation:
- src/gen4_special_move_speed.js

Test:
- tests/gen4_special_move_speed_test.js

Responsibilities:
- Resolve effective speeds through the existing Gen IV adapter.
- Supply the correct speed ratio for Gyro Ball.
- Validate caller-supplied speed contexts.
- Reconcile supported weather context.
- Reject conflicting external speed overrides.

Speed contexts and damage field contexts are not
a complete substitute for a verified battle state.

## 12. Conditional special attack exchange

Implementation:
- src/gen4_special_attack_turn.js

Test:
- tests/gen4_special_attack_turn_test.js

Responsibilities:
- Evaluate ordinary and supported special attacks together.
- Resolve action priority and effective speed ordering.
- Evaluate outgoing and incoming damage.
- Calculate conditional attack outcome distributions.
- Preserve residual compatibility and explicit context.
- Hold unresolved action order and unsupported mechanics.

Supported combinations:
- ordinary versus ordinary.
- special versus ordinary.
- ordinary versus special.
- special versus special.

Unknown Quick Claw or Custap activation can require
a held evaluation.

Action-order probability is not equivalent to
complete action-success probability.

## 13. Special attack strategic scoring

Implementation:
- src/gen4_special_attack_score.js

Test:
- tests/gen4_special_attack_score_test.js

Public functions:
- evaluateSpecialAttack.
- evaluateSpecialAttackScenarios.

Single evaluation:
- Validate input and score weights.
- Obtain conditional attack prediction.
- Convert prediction to common strategic utility.
- Return diagnostic score and expected outcome metrics.
- Return held status when required mechanics are unresolved.

Scenario evaluation:
- Accept caller-supplied enemy scenarios.
- Validate finite probabilities and probability sum.
- Support one to 64 scenarios.
- Exclude zero-probability scenarios.
- Aggregate expected utility and outcome metrics.
- Hold the aggregate if a positive-probability
  scenario cannot be evaluated.

Scenario probabilities are supplied by the caller.
They are not automatically inferred enemy action probabilities.

## 14. Verification results

| Stage | Result |
|---|---|
| Special power foundation | PASS |
| Special damage calculation | PASS |
| Effective speed integration | PASS |
| Conditional attack exchange | PASS |
| Common score integration | PASS |
| End-to-end integration | 320/320 |
| Weighted scenario groups | 10/10 |
| Deterministic integration replay | 3200/3200 |
| Integration regression suites | 21/21 |
| Post-archive regression suites | 21/21 |
| Post-archive protected files | 1924/1924 |

C-4 verification:
- Single attack scoring: 20/20.
- Common score compatibility: PASS.
- Weighted scenarios: PASS.
- Custom weights: PASS.
- Incomplete scenario protection: PASS.
- Zero-weight exclusion: PASS.
- Named invalid inputs: 12/12.
- Deterministic evaluations: 2100/2100.
- Mutation isolation: PASS.
- Regression suites: 13/13.

The integration fixtures test mechanical behavior.
They are not restricted to legal learned movesets.

## 15. Known limitations

The following remain incomplete or unverified:

- Complete move legality validation.
- Complete special attack action inventory integration.
- Explosion and Self-Destruct mechanics.
- Recoil and draining effects.
- Conditional attack success.
- Pursuit and switching interaction.
- Counter, Mirror Coat and Endeavor.
- Multi-hit and multi-turn mechanics.
- Complete critical hit distributions.
- Complete secondary effects.
- Full paralysis action-failure handling.
- Complete status and support move scoring.
- Complete switch and positional scoring.
- Full weather and suppression interaction.
- Complete residual mechanics.
- Opponent action probability estimation.
- Complete hidden-information uncertainty integration.
- Score calibration.
- Competitive win-rate validation.
- Production AI replacement.
- Autonomous Dolphin execution.

Unsupported mechanics must remain explicitly unsupported
or held until independently validated.

## 16. Safety boundaries

Diagnostic evaluation does not authorize:

- Production action selection.
- Formal evidence generation.
- Persistent opponent inference updates.
- Dolphin input.
- Controller input.
- Automatic move execution.

Relevant diagnostic flags must remain false
for execution and formal evidence authorization.

Production integration requires a separate verified stage.

## 17. File organization

Archive root:
Documents/Project-UI-Pokemon_Archive

Subdirectories:
- reports
- benchmarks
- backups
- retired
- manifests

Desktop archive:
- 16 historical reports.
- 4 historical benchmark results.
- 20 verified files.
- Original size: 44.383 MB.
- Compressed size: 2.802 MB.

Repository archive:
- 7 historical backups.
- 2 historical diagnostic logs.
- 9 verified files.
- Original size: 0.769 MB.
- Compressed size: 0.640 MB.
- 78 remaining candidates preserved.

Combined:
- 29 archived originals.
- 4 verified ZIP archives.
- All archived file contents verified by SHA256.

Active source, tests, baseline logs, knowledge history,
live battle data and required reference data are preserved.

Future reports must not be written to the Desktop.

## 18. Archive restoration

Consult the corresponding manifest before restoration.

Each archived file record contains:
- Original path.
- Archive path.
- Archive entry.
- Original byte count.
- SHA256.
- Original modification time.
- Archive reason.

Verify the archive SHA256.
Extract to a temporary directory.
Verify the individual file SHA256.
Check for destination conflicts.
Restore only the required file.
Do not overwrite newer active files automatically.

## 19. Next development sequence

Recommended next step:
BI010-3-E-4-A.

Integrate supported special attacks into the existing
diagnostic legal action inventory.

Requirements:
- Preserve legal action identity.
- Preserve ordinary attack compatibility.
- Evaluate supported special attacks.
- Hold unsupported enemy scenarios.
- Preserve unsupported status and switch actions.
- Prevent incomplete coverage from authorizing selection.
- Keep production selection and execution disabled.

Subsequent work:
- Remaining complex attack mechanics.
- Status and support action evaluation.
- Switch and position evaluation.
- Strategic score calibration.
- Opponent and HP uncertainty evaluation.
- Controlled simulation and regression.
- Guarded production integration.

## 20. Checkpoint conclusion

The special attack evaluation foundation is complete
within the tested conditional mechanics scope.

The complete battle strategy AI is not complete.

The archive checkpoint preserves prior research results
and separates obsolete artifacts from active development.
