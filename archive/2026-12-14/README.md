# CommandAGI Flagship Worlds — Truth Archive (`2026-12-14`)

This directory is an **immutable `2026-12-14` snapshot** of the flagship `.3d.tsx` simulation worlds and shared realism kit originally authored under `cloud://home/user-commandagi/global/{simulations,factories}/` (used to produce the `commandagi.com` hero films, office decade reels, Factory D dock shots, and datacenter hotswap captures).

The original copies in `commandagi` are intentionally left untouched so existing site video builds and cloud examples remain stable, while **active development of the general-purpose simulation frontier moves forward in `CommandAGI/worldsim`**.

## Contents (`114` source files, `1.6 MB`, zero large binary dumps)

### `simulations/`
- **Historical & Modern Offices (7 decades)**: `office-1970s` (+ `details`), `office-1980s`, `office-1990s`, `office-2000s`, `office-2010s`, `office-2020s` (+ `details`), `office-2026`
- **Logistics & Industrial**: `warehouse`, `fab-cell`, `g1-machine-tending`, `machine-tending-line`, `ev-battery-assembly`, `ender3-print-shop`
- **Data Center & Infrastructure**: `datacenter-hotswap` (`data-hall.3d.tsx`, rack/module assemblies, procedural powder-coat & label maps)
- **Science, Healthcare & Agriculture**: `lab-plate-handling`, `pharmacy-fulfillment`, `greenhouse-harvest`
- **General Embodied & Multi-Agent**: `deskassistant-desk`, `people-at-work`, `physics-proving-ground`

### `factories/`
- **`fulfilment-center/` (Factory D)**: full building, receiving/reserve/forward-pick/pack zones, and task sub-scenes (`delivery`, `handoff-robot`, `pallet-handling`, `tote-handling`, `traffic`)
- **`kit/`**: shared realism construction kit (`solids.tsx`, `materials.tsx`, `logistics.tsx`, `lab.tsx`, `automotive.tsx`, `bodyshop.tsx`, `bench.tsx`, `dynamics.tsx`, `machine.tsx`, `machining.tsx`, `maps/*.svg`)
- **`vehicle-assembly/`**, **`test-hall/`**, and **`g1-factory-tasks.eval.tsx`**

## External Asset Addresses & Licensing

These scenes reference external 3D props and PBR maps by address (`cloud://home/user-commandagi/assets/polyhaven/...` and `cloud://home/user-commandagi/assets/objaverse/...`) rather than bundling binary `.glb`/`.jpg` blobs here. Poly Haven assets are **CC0-1.0**; Objaverse assets include **CC-BY-4.0** models whose exact authors and Sketchfab URLs are credited inline at the top of each `.3d.tsx` file.

## Frontier Evolution Plan (Moving Forward in `CommandAGI/worldsim`)

As archived scenes are promoted into live `worldsim` benchmarks, each will be upgraded onto the shared upstream `commandagi-core-public` kernel:

1. **Bottom-Up Organic Humans**: Replace legacy scripted humanoid routines (e.g., `office-1970s` clerks `ana..hana`) with `OrganicAgentRuntime` (strictly egocentric FOV + wall occlusion, spatial Klatt speech + acoustic habituation, zero pelvis assist, goal-driven cognition).
2. **Inside-Out Biomechanical Bodies & MASS Control**: Bind `ParametricAnatomySpec` + 6-layer `SoftTissueBodySolver` (`anatomical-body.js`), 74-muscle OpenSim `MassMuscleCoordinator` (`musculoskeletal-mass.js`), and compact `50K`-param `SparsePoseTracker` (`sparse-pose-tracker.js`).
3. **Unified Bidirectional Multiphysics & Causality**: Couple rigid contacts, structural vibration/acoustics, volumetric soft tissue, thermal friction fade, and electromechanical back-EMF via `MultiphysicsCoupler` + `CausalityAuditor` + `auditPhysicalIntegrity`.
