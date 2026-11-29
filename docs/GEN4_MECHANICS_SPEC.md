# Generation IV Mechanics Knowledge Specification

## 1. Purpose

Project U.I. Pokemon targets Generation IV singles,
level 50, six Pokemon preview and three selected Pokemon,
with Pokemon Battle Revolution as the live environment.

The knowledge subsystem provides systematic mechanics
inventory, source discovery, validation, implementation
auditing and regression coverage.

Inventory extraction is not proof of mechanics correctness.

## 2. Source environment

- pokemon-showdown: 0.11.11
- @smogon/calc: 0.12.0
- Generation: 4
- Dependency versions must be preserved through package-lock.json.
- Showdown inheritance must be discovered dynamically.
- Later-generation inherited definitions require review.
- Simulator behavior is not independent cartridge evidence.

## 3. Inventory baseline

| Category | Count |
|---|---:|
| Showdown species candidates | 530 |
| Unique species numbers | 493 |
| Move definitions | 483 |
| Ability definitions | 123 |
| Item definitions | 210 |
| Raw conditions | 36 |
| Embedded conditions | 78 |
| Structural records | 930 |
| Hidden Power definitions | 17 |
| Hidden Power typed variants | 16 |
| Structural field paths | 481 |
| Structural callback paths | 190 |
| Unique callback bodies | 769 |
| Effect occurrences | 2880 |
| Callback occurrences | 1104 |
| Unresolved field paths | 180 |
| Unclassified structural records | 6 |
| Unclassified callback paths | 109 |

These are candidate definitions, not confirmed legal
Pokemon, independent mechanics, or implemented features.

Species forms, move variants, duplicate aliases, inherited
conditions and later-generation definitions must be
distinguished from legal Generation IV battle mechanics.

## 4. Knowledge generation

Execute generators from the repository root in this order:

1. 01_inventory.js
2. 02_structure.py
3. 03_active_effects.py
4. 04_engine_index.py
5. 05_effective_mechanics.py
6. 06_coverage.py
7. 07_event_order.py
8. 08_ai_audit.py
9. 09_ai_dependencies.py

Generator directory:
pokemon_knowledge/tools/generators/

JavaScript generators require Node.js.
Python generators require Python.
Installed Node dependencies are required.

Existing output directories must not be overwritten.
Use a clean isolated working directory for regeneration.

The engine index discovers generation inheritance directly
from the installed Showdown package.

The structure generator preserves all 17 Hidden Power
definitions without discarding their original move IDs.

## 5. Regeneration verification

BI-003E-7B-5:

- Generators completed: 9/9
- Generated directories: 9
- Generated files: 79
- Byte-identical files: 79
- Different files: 0
- Comparison status: IDENTICAL

Evidence:
pokemon_knowledge/reports/regeneration_comparison.json

This establishes reproducibility for the tested source
and dependency configuration, not all future versions.

Generated data remains outside Git tracking.

## 6. Coverage registry

930 records are tracked across 11 dimensions:

- generation_validation
- semantic_validation
- event_order_validation
- external_validation
- showdown_validation
- calc_validation
- battle_revolution_validation
- ai_calculation
- ai_recognition
- ai_inference
- ai_strategy

Total coverage cells: 10230.

Initial registry:

- Showdown partial validation: 12 records
- Fully verified records: 0

Coverage must not be increased solely because a source
reference, callback or matching identifier exists.

## 7. Mechanics validation requirements

The verification scope includes:

- Species, forms, types, base stats and stat calculation.
- Nature, IV, EV, level and Hidden Power.
- Damage, critical hits, accuracy and random rolls.
- Fixed damage, fractional damage and multi-hit moves.
- Recoil, draining, recovery and damage prevention.
- Major status and volatile conditions.
- Paralysis, sleep, freeze, confusion and attraction.
- Trapping, switching and forced switching.
- Weather, hazards, screens and field effects.
- Abilities, held items and activation conditions.
- Move priority, effective speed and action order.
- End-turn event ordering and faint interruption.
- Interactions, exceptions and integer rounding.
- Legal moves, abilities, items and battle combinations.

Each applicable mechanic requires independent validation
of calculation, recognition, inference and strategy.

## 8. Observed Showdown behavior

The following are runtime observations from the installed
Generation IV simulator, not independent cartridge proof.

### Sandstorm

- Rock-type Pokemon receive the Special Defense modifier.
- The modifier is not exclusive to Tyranitar.
- Tyranitar, Golem and Aerodactyl were tested.
- Rock, Ground and Steel types avoid sandstorm damage.
- Sand Veil and Magic Guard interactions were tested.
- Cloud Nine weather suppression was tested.
- Fractional damage and integer rounding require attention.

### Paralysis

- Speed is reduced to one quarter in the tested cases.
- Quick Feet changes the speed calculation.
- Magic Guard does not prevent the speed reduction.
- Showdown rounding differs from the existing speed.js
  floor implementation for some input values.
- Full paralysis probability requires further validation.
- Quick Feet rounding differences are not yet established.

### Leech Seed

- Damage and recovery must be represented separately.
- Tested damage uses one eighth of target maximum HP.
- Recovery depends on actual damage in tested cases.
- Big Root modifies recovery, not target damage.
- Liquid Ooze reverses recovery into damage.
- Magic Guard can prevent the damage and resulting recovery.
- Low-HP and rounding cases were tested.
- Independent cartridge confirmation remains pending.

### Partial trapping

- Whirlpool applies the partially trapped condition.
- Tested residual damage uses one sixteenth of maximum HP.
- Observed damaging duration ranges from two to five turns.
- Grip Claw produced five damaging turns in tested cases.
- Duration counters and damaging ticks are distinct.
- Direct condition injection does not prove the complete
  legal move execution path.

### End-turn ordering

Tested combined sequences included:

1. Sandstorm damage.
2. Ingrain and Aqua Ring recovery when present.
3. Leftovers recovery.
4. Leech Seed damage and recovery.
5. Burn or poison damage.
6. Partial trapping damage.

Fainting can interrupt later effects.

Flame Orb and Toxic Orb activation were tested separately.

This is a tested subset, not the complete universal
Generation IV residual ordering specification.

## 9. Known implementation gaps

### Active Dolphin AI path

The current static dependency audit found:

- 47 reachable local modules.
- 130 JavaScript modules under src.
- 44 reachable src modules.
- 86 src modules outside the identified graph.
- 24 active mechanics-related modules.
- 50 mechanics-related modules outside the active graph.

Static reachability is not proof of runtime execution.

### Speed calculation

src/speed.js uses floor-based calculations.

Observed Showdown paralysis speed examples:

| Base speed | Existing floor | Showdown |
|---|---:|---:|
| 71 | 17 | 18 |
| 75 | 18 | 19 |
| 79 | 19 | 20 |
| 83 | 20 | 21 |

Independent Generation IV confirmation is required
before changing the production implementation.

Quick Claw activation must not be interpreted as
ordinary speed-order evidence.

### Residual processing

The active fast attack-turn evaluator has limited
residual processing, including burn handling.

The v0.6 end-turn implementation provides additional
weather, recovery, status, item and ability processing.

Leech Seed, partial trapping, Aqua Ring, Ingrain,
Wish and Perish Song require further integration review.

Toxic damage formulas differ between existing residual
implementations. Correct rounding and counter behavior
must be established before consolidation.

## 10. Reuse candidates

Preserve existing implementations wherever practical:

- src/damage.js
- src/speed.js
- src/status_residual.js
- src/attack_prediction_fast.js
- src/attack_turn_fast.js
- src/enemy_belief.js
- src/enemy_damage_inference.js
- src/enemy_defense_inference.js
- src/enemy_order_inference.js
- src/live_enemy_inference.js
- src/posterior_build_state.js
- src/end_turn_v06.js
- src/entry_sequence_v06.js
- src/entry_ability_v06_corrected.js
- src/damage_v06_resolved_corrected.js
- src/turn_prediction_v06_full.js
- src/turn_prediction_v06_pursuit_corrected.js
- src/status_action_v06.js
- src/move_restriction_v06.js

These are reuse candidates, not approved replacements.
Detailed review of all functions remains incomplete.

The v0.5 Bayesian inference and optimized calculation
foundation should be retained where compatible.

The v0.6 mechanics foundation should be validated and
integrated incrementally rather than rewritten wholesale.

## 11. Regression tests

Existing recorded results:

- Mechanics runtime and interaction tests: 65 passed.
- Residual order tests: 19 passed.
- Battle information tests: 124 passed.
- Combined recorded total: 208 passed.

Runtime observations:

- Initial mechanics probes: 11.
- Interaction probes: 36.
- Residual ordering probes: 9.
- Total: 56.

These results require rerunning before the next commit.

Probe scripts are stored under pokemon_knowledge/probes/.

## 12. Independent verification

External references, cartridge behavior and Pokemon
Battle Revolution behavior remain separate evidence sources.

Independent external validation is NOT_ASSESSED.

Earlier conversational references have not been preserved
as independently verified source evidence.

Do not mark external validation complete based on those
references.

Use legal battle setups, controlled inputs, boundary cases,
statistical tests and interaction tests.

Record conflicts instead of silently selecting one result.

## 13. Safety and observation boundaries

- Never use hidden opponent HP, PP, stats or builds.
- Keep observations separate from inferred values.
- Keep action submission separate from move execution.
- Keep action reconciliation separate from effect verification.
- Unknown values must remain unknown.
- Do not modify the completed live battle action ledger.
- Do not resume or replay completed live battle actions.
- Do not authorize Dolphin input from knowledge probes.

## 14. Development roadmap

BI-004:
SQLite persistence, event storage, idempotence and replay.

BI-005:
Import the completed live battle as historical evidence.

BI-006:
Connect typed battle evidence to existing Bayesian inference.

BI-006V:
Independent mechanics validation and coverage expansion.

BI-007 onward:
Improve observation, damage decomposition, event recognition,
mechanics integration and strategic decision quality.

Mechanics correctness is a continuing validation requirement,
not a completed milestone of the inventory extraction.
