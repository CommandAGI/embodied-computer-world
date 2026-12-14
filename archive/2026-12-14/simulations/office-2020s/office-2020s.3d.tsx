// office-2020s: An office of the 2020s. A design in code; its runs are simulated.
// The room is box features whose bodies say what they are made of (engineering.material: a grade of the materials
// tables, global/materials/building.csv, from which the simulation takes density and friction) and how they look
// (material.maps: Poly Haven's CC0 texture sets, read by address). Everything in it is a model placed from the Library
// by address; nothing is drawn from primitives but the room's own slabs, the glass and the window frames. Each model
// stands on what holds it at the height measured from that model's mesh.
// It opens on a camera at eye height, from the main aisle's left end, across the hot desks to the meeting pod: eye [-7200, -1200, 1600] mm, looking at [2000, 2400, 900].
//
// People (8): human avatars (cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx) dressed for the
// decade, each run by its humanoid routine (a policy of the scene, docs/formats.md § a person in the scene); the
// scene agent Guide may take fay over.
//   ana: works at seat 1 (a hot-desk chair at desk A1, facing two monitors): sits on its stool, types, stands and walks off and back
//   ben: works at seat 3 (a hot-desk chair at desk A2, facing two monitors): sits on its stool, types, stands and walks off and back
//   cleo: works at seat 5 (a hot-desk chair at desk A3, facing two monitors): sits on its stool, types, stands and walks off and back
//   dev: works at seat 4 (a hot-desk chair at desk B2, facing two monitors): sits on its stool, types, stands and walks off and back
//   eli: walks the main aisle and back
//   fay: goes to the phone booth and back
//   gus: stands and talks with hana
//   hana: stands and talks with gus
// A seat sat on is the Library's metal stool (metal_stool_02), fixed: a chair on castors threw who sat on it, and a
// padded block (an ottoman) pushed the shins of whoever turned on it.
//
// The seats an avatar can take (its pelvis over the point, facing the angle, 0° = +x, 90° = +y):
//   seat  1: [-2800, 1150, 460] mm, facing 90°: a hot-desk chair at desk A1, facing two monitors
//   seat  2: [-2800, 3650, 460] mm, facing -90°: a hot-desk chair at desk B1, facing two monitors
//   seat  3: [200, 1150, 460] mm, facing 90°: a hot-desk chair at desk A2, facing two monitors
//   seat  4: [200, 3650, 460] mm, facing -90°: a hot-desk chair at desk B2, facing two monitors
//   seat  5: [3200, 1150, 460] mm, facing 90°: a hot-desk chair at desk A3, facing two monitors
//   seat  6: [3200, 3650, 460] mm, facing -90°: a hot-desk chair at desk B3, facing two monitors
//   seat  7: [-6500, 4400, 420] mm, facing -90°: the lounge sofa
//   seat  8: [-4400, 3500, 420] mm, facing 210°: the lounge armchair
// Walking aisles, clear of furniture:
//   the main aisle, y = -800 to 400, x = -7500 to 5300
//   between the desk rows, x = -1300 to -300 and 2700 to 3700
//   the lounge, x = -7500 to -3500, y = 1500 to 5200
//
// Models (each placed by its address; a CC BY 4.0 model credits its author):
//   assets/objaverse/000-047/b7341ee22ddd43efaef9ad3016a224f3.glb: "(CS) Ascend - Sit-stand, Workstation, Black" by chairsolutions, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/b7341ee22ddd43efaef9ad3016a224f3
//   assets/objaverse/000-009/d61d0514dd70422596a3f15c3dae5682.glb: "Computer Monitor" by Sonic853, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/d61d0514dd70422596a3f15c3dae5682
//   assets/objaverse/000-001/f6e075923dd149858606a756e5961bc8.glb: "Space Gray Laptop" by Kaminton, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/f6e075923dd149858606a756e5961bc8
//   assets/objaverse/000-003/579123393aa14ceaac73d4f8b63c2d72.glb: "Office Chair" by martn00, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/579123393aa14ceaac73d4f8b63c2d72
//   assets/objaverse/000-142/6d3ed621ac0c4b16bcc3a9799adde3d5.glb: "Bea 2 Seater Office Pod" by stephen.curran1359, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/6d3ed621ac0c4b16bcc3a9799adde3d5
//   assets/objaverse/000-010/7c77ca1384c34f35b2ecd1c28e9ecf42.glb: "Office Meeting Pod" by cedeon, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/7c77ca1384c34f35b2ecd1c28e9ecf42
//   assets/polyhaven/models/sofa_02: "Sofa 02" by Kirill Sannikov, CC0-1.0, https://polyhaven.com/a/sofa_02
//   assets/polyhaven/models/modern_arm_chair_01: "Modern Arm Chair 01" by Vibrant Nordic, CC0-1.0, https://polyhaven.com/a/modern_arm_chair_01
//   assets/polyhaven/models/modern_coffee_table_01: "Modern Coffee Table 01" by Amin, CC0-1.0, https://polyhaven.com/a/modern_coffee_table_01
//   assets/polyhaven/models/potted_plant_01: "Potted Plant 01" by Rico Cilliers, CC0-1.0, https://polyhaven.com/a/potted_plant_01
//   assets/polyhaven/models/potted_plant_02: "Potted Plant 02" by Rico Cilliers, CC0-1.0, https://polyhaven.com/a/potted_plant_02
//   assets/polyhaven/models/modern_ceiling_lamp_01: "Modern Ceiling Lamp 01" by James Ray Cock, CC0-1.0, https://polyhaven.com/a/modern_ceiling_lamp_01
//   assets/objaverse/000-089/7af7578b05bf47b094b20f3118df133a.glb: "Luminária Plafon" by michel3d, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/7af7578b05bf47b094b20f3118df133a
//   assets/polyhaven/models/metal_stool_02: "Metal Stool 02" by Ulan Cabanilla, CC0-1.0, https://polyhaven.com/a/metal_stool_02
// Textures (each read by its address):
//   cloud://home/user-commandagi/assets/polyhaven/textures/white_oak_veneer: "White Oak Veneer" by Jenelle van Heerden, CC0-1.0, https://polyhaven.com/a/white_oak_veneer
//   cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall: "Painted Plaster Wall" by Amal Kumar, CC0-1.0, https://polyhaven.com/a/painted_plaster_wall
//   cloud://home/user-commandagi/assets/polyhaven/textures/white_plaster_02: "White Plaster 02" by Rob Tuytel, CC0-1.0, https://polyhaven.com/a/white_plaster_02
//   cloud://home/user-commandagi/assets/polyhaven/textures/concrete_floor_02: "Concrete Floor 02" by Rob Tuytel, CC0-1.0, https://polyhaven.com/a/concrete_floor_02
//   cloud://home/user-commandagi/assets/polyhaven/textures/ceiling_interior: "Ceiling Interior" by Dimitrios Savva, CC0-1.0, https://polyhaven.com/a/ceiling_interior
//   cloud://home/user-commandagi/assets/polyhaven/textures/poly_wool_herringbone: "Poly Wool Herringbone" by colormass, Rico Cilliers, CC0-1.0, https://polyhaven.com/a/poly_wool_herringbone
//   assets/polyhaven/models/modern_wooden_cabinet: "Modern Wooden Cabinet" by Patrik Pangerl, CC0-1.0, https://polyhaven.com/a/modern_wooden_cabinet (placed by the details file)
export default () => (
  <part name="An office of the 2020s">
    <slot name="description" value={"A 2020s hybrid office: polished concrete floor with its control joints, warm white walls with clusters of felt acoustic panels, roller shades left at uneven heights, flat LED panels in a plaster ceiling and pendants over the desks, sit-stand hot desks with two black monitors and a laptop each, two acoustic phone booths and a meeting pod, a lounge of sofas and armchairs, and many plants."} />
    <slot name="view" value={{camera: {yaw: -2.7686, pitch: 0.0707, distance: 9904, target: [2000, 2400, 900]}, quality: "realistic", cut_mm: 2750}} />
    <slot name="lighting" value={{
      floor: { z: 0, reflect: true },
      bounds: { min: [-8000, -5500, 0], max: [8000, 5500, 2900] },
      daylight: { sunAzimuthDeg: 68, sunElevationDeg: 32, sunLux: 14000, skyLux: 5200 },
      exposure: { meterLux: 480, whiteK: 4200 },
      haze: 0,
      wear: { dust: 0.06, grime: 0.18, stains: 0.1, traffic: [[-7500, -200, 5300, -200, 1100], [-800, -800, -800, 4500, 900], [3200, -800, 3200, 4500, 900], [-5500, 400, -5500, 4800, 1000]] },
      openings: [
        { id: "win-b1", at: [-6000, 5500, 1600], size: [2500, 1400], inward: [0, -1, 0], xAxis: [1, 0, 0], transmission: 0.5, bodies: ["window-glass-1"] },
        { id: "win-b2", at: [-2000, 5500, 1600], size: [2500, 1400], inward: [0, -1, 0], xAxis: [1, 0, 0], transmission: 0.62, bodies: ["window-glass-2"] },
        { id: "win-b3", at: [2000, 5500, 1600], size: [2500, 1400], inward: [0, -1, 0], xAxis: [1, 0, 0], transmission: 0.42, bodies: ["window-glass-3"] },
        { id: "win-b4", at: [6000, 5500, 1600], size: [2500, 1400], inward: [0, -1, 0], xAxis: [1, 0, 0], transmission: 0.56, bodies: ["window-glass-4"] },
        { id: "win-r1", at: [8000, -3667, 1600], size: [2500, 1400], inward: [-1, 0, 0], xAxis: [0, 1, 0], transmission: 0.36, bodies: ["window-glass-5"] },
        { id: "win-r2", at: [8000, 0, 1600], size: [2500, 1400], inward: [-1, 0, 0], xAxis: [0, 1, 0], transmission: 0.5, bodies: ["window-glass-6"] },
        { id: "win-r3", at: [8000, 3667, 1600], size: [2500, 1400], inward: [-1, 0, 0], xAxis: [0, 1, 0], transmission: 0.44, bodies: ["window-glass-7"] },
      ],
      luminaires: [
        { id: "led-a1", at: [-5928, -3615, 2850], aim: [0, 0, -1], lumens: 3400, cctK: 4000, size: [580, 580], shadows: true, distribution: { kind: "lambertian" } },
        { id: "led-a2", at: [-2928, -3615, 2850], aim: [0, 0, -1], lumens: 3400, cctK: 4000, size: [580, 580], shadows: true, distribution: { kind: "lambertian" } },
        { id: "led-a3", at: [72, -3615, 2850], aim: [0, 0, -1], lumens: 3400, cctK: 4000, size: [580, 580], shadows: true, distribution: { kind: "lambertian" } },
        { id: "led-a4", at: [3072, -3615, 2850], aim: [0, 0, -1], lumens: 3400, cctK: 4000, size: [580, 580], shadows: true, distribution: { kind: "lambertian" } },
        { id: "led-b1", at: [-5928, -1515, 2850], aim: [0, 0, -1], lumens: 3400, cctK: 4000, size: [580, 580], shadows: true, distribution: { kind: "lambertian" } },
        { id: "led-b2", at: [-2928, -1515, 2850], aim: [0, 0, -1], lumens: 3400, cctK: 4000, size: [580, 580], shadows: true, distribution: { kind: "lambertian" } },
        { id: "led-b3", at: [72, -1515, 2850], aim: [0, 0, -1], lumens: 3400, cctK: 4000, size: [580, 580], shadows: true, distribution: { kind: "lambertian" } },
        { id: "led-b4", at: [3072, -1515, 2850], aim: [0, 0, -1], lumens: 3400, cctK: 4000, size: [580, 580], shadows: true, distribution: { kind: "lambertian" } },
        { id: "led-l1", at: [-5928, 3585, 2850], aim: [0, 0, -1], lumens: 3200, cctK: 3800, size: [580, 580], shadows: true, distribution: { kind: "lambertian" } },
        { id: "led-l2", at: [-4128, 3585, 2850], aim: [0, 0, -1], lumens: 3200, cctK: 3800, size: [580, 580], shadows: true, distribution: { kind: "lambertian" } },
        { id: "pend-1", at: [-4800, 2401, 1960], aim: [0, 0, -1], lumens: 1800, cctK: 3200, size: [340, 340], shadows: true, distribution: { kind: "cosine", exponent: 1.4, cutoffDeg: 85 } },
        { id: "pend-2", at: [-1600, 2401, 1960], aim: [0, 0, -1], lumens: 1800, cctK: 3200, size: [340, 340], shadows: true, distribution: { kind: "cosine", exponent: 1.4, cutoffDeg: 85 } },
        { id: "pend-3", at: [1600, 2401, 1960], aim: [0, 0, -1], lumens: 1800, cctK: 3200, size: [340, 340], shadows: true, distribution: { kind: "cosine", exponent: 1.4, cutoffDeg: 85 } },
        { id: "pend-4", at: [4800, 2401, 1960], aim: [0, 0, -1], lumens: 1800, cctK: 3200, size: [340, 340], shadows: true, distribution: { kind: "cosine", exponent: 1.4, cutoffDeg: 85 } },
      ],
    }} />
    <slot name="scene" value={{
    hz: 240, record_hz: 30, iterations: 16, gravity: [0, 0, -9.81], seed: 2020,
    parameters: {
      agent_assist: { value: 0.3, min: 0, max: 2, step: 0.1, label: "Computaco agent assistance (0 manual, 1 co-pilot, 2 multi-agent)" },
      meeting_hours: { value: 3.5, min: 0.5, max: 5, step: 0.25, unit: "h/day", label: "Daily synchronous meeting hours" },
      approval_layers: { value: 3, min: 1, max: 5, step: 1, label: "Organizational sign-off depth" },
      remote_share: { value: 0.55, min: 0, max: 1, step: 0.05, label: "Distributed / async work share" },
      erp_sync: { value: 0.75, min: 0, max: 1, step: 0.05, label: "Real-time Computaco ERP-to-factory dispatch" },
      era_digital: { value: 1.3, min: 0.2, max: 2, step: 0.05, label: "Era compute & communication substrate" },
    },
    entities: [
      {
        id: "corporate",
        type: "organization",
        label: "Corporate Operations",
        state: { deep_work_share: 0.5, decision_latency_h: 10, eco_backlog: 12, knowledge_output: 14, burnout_index: 0.3 },
        sees: ["orgflow.backlog", "orgflow.burnout"],
        update: {
          deep_work_share: "clamp((8 - meeting_hours - 0.35 * (approval_layers - 1) - 0.45 * (1 - erp_sync) * (1 - 0.5 * clamp(agent_assist, 0, 1)) + 0.55 * remote_share * (1 - 0.4 * remote_share) + 0.75 * agent_assist / (1 + 0.4 * agent_assist)) / 8, 0.12, 0.94)",
          decision_latency_h: "clamp((1.4 + 4.8 * (approval_layers - 1) + 1.6 * meeting_hours + 3.2 * (1 - erp_sync) + 1.2 * remote_share * (1 - erp_sync)) / (0.65 + 0.55 * era_digital + 1.35 * agent_assist), 0.5, 96)",
          eco_backlog: "orgflow.backlog",
          burnout_index: "orgflow.burnout",
          knowledge_output: "24 * clamp((8 - meeting_hours - 0.35 * (approval_layers - 1) - 0.45 * (1 - erp_sync) * (1 - 0.5 * clamp(agent_assist, 0, 1)) + 0.55 * remote_share * (1 - 0.4 * remote_share) + 0.75 * agent_assist / (1 + 0.4 * agent_assist)) / 8, 0.12, 0.94) * (0.45 + 0.55 * era_digital) * (1 + 0.85 * agent_assist) * (1 - 0.35 * orgflow.burnout)",
        },
        predicts: { "orgflow.backlog": { model: "trend" }, "orgflow.burnout": { model: "ewma", alpha: 0.25 } },
      },
      {
        id: "factory",
        type: "facility",
        label: "Manufacturing Plant",
        state: { eco_release_rate: 6, work_order_starvation: 0.18, plant_oee: 0.65, units_per_day: 150 },
        sees: ["corporate.knowledge_output", "corporate.decision_latency_h", "orgflow.backlog", "orgflow.oee_lag"],
        update: {
          eco_release_rate: "(0.52 * corporate.knowledge_output * (0.62 + 0.38 * erp_sync) / (1 + corporate.decision_latency_h / 20)) * orgflow.backlog / (orgflow.backlog + 3)",
          work_order_starvation: "clamp(0.02 + 0.0075 * corporate.decision_latency_h + 0.14 * (1 - erp_sync) + 0.0028 * max(orgflow.backlog - 5, 0), 0.01, 0.62)",
          plant_oee: "orgflow.oee_lag",
          units_per_day: "260 * orgflow.oee_lag * (0.76 + 0.24 * erp_sync) * (1 + 0.18 * agent_assist / (1 + 0.8 * agent_assist))",
        },
        predicts: { "orgflow.oee_lag": { model: "ewma", alpha: 0.3 } },
      },
      {
        id: "business",
        type: "firm",
        label: "Operating Business",
        state: { monthly_revenue_kusd: 620, operating_margin_pct: 16, sla_on_time_pct: 84, headcount_leverage: 310 },
        sees: ["factory.work_order_starvation", "factory.units_per_day", "orgflow.backlog", "orgflow.rev_lag"],
        update: {
          monthly_revenue_kusd: "orgflow.rev_lag",
          sla_on_time_pct: "clamp(98.8 - 54 * factory.work_order_starvation - 0.18 * max(orgflow.backlog - 6, 0), 50, 99.5)",
          operating_margin_pct: "clamp(100 * (orgflow.rev_lag - (145 + 0.48 * orgflow.rev_lag + 3.5 * agent_assist + 5 * (approval_layers - 1) + 10 * (1 - erp_sync))) / max(orgflow.rev_lag, 1), -10, 48)",
          headcount_leverage: "orgflow.rev_lag * 12 / 24",
        },
        predicts: { "orgflow.rev_lag": { model: "trend" } },
      },
    ],
    relations: [
      { kind: "releases", from: "corporate", to: "factory", rate: 6, label: "engineering change orders and work orders" },
      { kind: "ships", from: "factory", to: "business", rate: 200, label: "finished factory units" },
      { kind: "funds", from: "business", to: "corporate", rate: 1, label: "operating budget and Computaco allocation" },
    ],
    systems: [
      {
        id: "orgflow",
        kind: "ode",
        state: { backlog: 12, burnout: 0.3, oee_lag: 0.65, rev_lag: 620 },
        equations: {
          backlog: "5.8 - (0.52 * corporate.knowledge_output * (0.62 + 0.38 * erp_sync) / (1 + corporate.decision_latency_h / 20)) * backlog / (backlog + 3)",
          burnout: "0.22 * (clamp(0.14 + 0.095 * meeting_hours + 0.045 * (approval_layers - 1) + 0.003 * min(backlog, 60) - 0.12 * agent_assist / (1 + 0.5 * agent_assist) - 0.05 * remote_share * (1 - 0.5 * remote_share), 0.05, 0.92) - burnout)",
          oee_lag: "0.25 * (clamp((0.68 + 0.14 * min(era_digital, 1.5) + 0.07 * agent_assist / (1 + 0.6 * agent_assist)) * (1 - 0.56 * clamp(0.02 + 0.0075 * corporate.decision_latency_h + 0.14 * (1 - erp_sync) + 0.0028 * max(backlog - 5, 0), 0.01, 0.62)), 0.32, 0.94) - oee_lag)",
          rev_lag: "0.2 * ((260 * oee_lag * (0.76 + 0.24 * erp_sync) * (1 + 0.18 * agent_assist / (1 + 0.8 * agent_assist))) * 22 * 0.215 * (0.82 + 0.18 * clamp(98.8 - 54 * clamp(0.02 + 0.0075 * corporate.decision_latency_h + 0.14 * (1 - erp_sync) + 0.0028 * max(backlog - 5, 0), 0.01, 0.62) - 0.18 * max(backlog - 6, 0), 50, 99.5) / 100) - rev_lag)",
        },
      },
    ],
    robots: [
      {id: "ana", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [-2.8, 0.25, 0], yaw: 4.7124, look: {body: "masculine", age_years: 27, ethnicity: {african: 0.6, caucasian: 0.4}, height_m: 1.74, weight: 0.5, hair_style: "crop", outfit: "tee_jeans", footwear: "white_trainers", skin: [0.58, 0.4, 0.29], hair: [0.55, 0.38, 0.2], top: [0.3, 0.3, 0.32], bottom: [0.7, 0.64, 0.54], shoes: [0.5, 0.42, 0.34]}},
      {id: "ben", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [0.2, 0.25, 0], yaw: 4.7124, look: {body: "feminine", age_years: 34, ethnicity: {african: 1}, height_m: 1.66, weight: 0.66, hair_style: "ponytail", outfit: "fitted_tee_jeans", footwear: "blue_trainers", skin: [0.3, 0.2, 0.15], hair: [0.3, 0.18, 0.1], top: [0.9, 0.88, 0.82], bottom: [0.55, 0.5, 0.42], shoes: [0.93, 0.92, 0.9]}},
      {id: "cleo", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [3.2, 0.25, 0], yaw: 4.7124, look: {body: "masculine", age_years: 46, ethnicity: {asian: 1}, height_m: 1.71, weight: 0.38, hair_style: "short", outfit: "crew_tee_jeans", footwear: "blue_trainers", skin: [0.86, 0.66, 0.53], hair: [0.78, 0.66, 0.45], top: [0.83, 0.78, 0.68], bottom: [0.26, 0.26, 0.28], shoes: [0.5, 0.42, 0.34]}},
      {id: "dev", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [0.2, 4.55, 0], yaw: 1.5708, look: {body: "feminine", age_years: 58, ethnicity: {african: 0.6, caucasian: 0.4}, height_m: 1.7, weight: 0.8, hair_style: "braid", outfit: "sport_top_leggings", footwear: "hiking_shoes", skin: [0.42, 0.28, 0.2], hair: [0.1, 0.07, 0.05], top: [0.6, 0.66, 0.55], bottom: [0.7, 0.64, 0.54], shoes: [0.93, 0.92, 0.9]}},
      {id: "eli", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [-7, -0.6, 0], yaw: 0, look: {body: "masculine", age_years: 31, ethnicity: {asian: 1}, height_m: 1.74, weight: 0.5, hair_style: "afro", outfit: "longsleeve_jeans", footwear: "hiking_shoes", skin: [0.84, 0.63, 0.5], hair: [0.16, 0.11, 0.07], top: [0.74, 0.68, 0.58], bottom: [0.55, 0.5, 0.42], shoes: [0.5, 0.42, 0.34]}},
      {id: "fay", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [2, -1.35, 0], yaw: 0, look: {body: "feminine", age_years: 66, ethnicity: {asian: 0.5, caucasian: 0.5}, height_m: 1.66, weight: 0.5, hair_style: "pixie", outfit: "tee_shorts", footwear: "white_trainers", skin: [0.72, 0.52, 0.39], hair: [0.08, 0.06, 0.05], top: [0.3, 0.3, 0.32], bottom: [0.26, 0.26, 0.28], shoes: [0.93, 0.92, 0.9]}},
      {id: "gus", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [-5.6, 1.8, 0], yaw: 0, look: {body: "masculine", age_years: 41, ethnicity: {asian: 1}, height_m: 1.71, weight: 0.66, hair_style: "crop", outfit: "tee_jeans", footwear: "white_trainers", skin: [0.92, 0.72, 0.6], hair: [0.62, 0.6, 0.57], top: [0.9, 0.88, 0.82], bottom: [0.7, 0.64, 0.54], shoes: [0.5, 0.42, 0.34]}},
      {id: "hana", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [-4.8, 1.8, 0], yaw: 3.1416, look: {body: "feminine", age_years: 52, ethnicity: {caucasian: 1}, height_m: 1.7, weight: 0.38, hair_style: "afro", outfit: "fitted_tee_jeans", footwear: "blue_trainers", skin: [0.96, 0.8, 0.69], hair: [0.55, 0.38, 0.2], top: [0.83, 0.78, 0.68], bottom: [0.55, 0.5, 0.42], shoes: [0.93, 0.92, 0.9]}},
    ],
    policies: [
      {id: "ana-day", kind: "humanoid", unit: "ana", repeat: true, routine: [{do: "walk", route: [[-2.8, 0.25]]}, {do: "sit", seat: [-2.8, 1.15, 0.47], facing: 4.7124}, {do: "turn", heading: 1.5708}, {do: "idle", activity: "type", seconds: 25, at: [-2.8, 1.65, 0.77]}, {do: "idle", activity: "look", seconds: 4}, {do: "turn", heading: 4.7124}, {do: "stand"}, {do: "walk", route: [[-2.8, 0]]}, {do: "idle", activity: "look", seconds: 4, wait: 1}]},
      {id: "ben-day", kind: "humanoid", unit: "ben", repeat: true, routine: [{do: "walk", route: [[0.2, 0.25]]}, {do: "sit", seat: [0.2, 1.15, 0.47], facing: 4.7124}, {do: "turn", heading: 1.5708}, {do: "idle", activity: "type", seconds: 25, at: [0.2, 1.65, 0.77]}, {do: "idle", activity: "look", seconds: 4}, {do: "turn", heading: 4.7124}, {do: "stand"}, {do: "walk", route: [[0.2, 0]]}, {do: "idle", activity: "look", seconds: 4, wait: 1}]},
      {id: "cleo-day", kind: "humanoid", unit: "cleo", repeat: true, routine: [{do: "walk", route: [[3.2, 0.25]]}, {do: "sit", seat: [3.2, 1.15, 0.47], facing: 4.7124}, {do: "turn", heading: 1.5708}, {do: "idle", activity: "type", seconds: 25, at: [3.2, 1.65, 0.77]}, {do: "idle", activity: "look", seconds: 4}, {do: "turn", heading: 4.7124}, {do: "stand"}, {do: "walk", route: [[3.2, 0]]}, {do: "idle", activity: "look", seconds: 4, wait: 1}]},
      {id: "dev-day", kind: "humanoid", unit: "dev", repeat: true, routine: [{do: "walk", route: [[0.2, 4.55]]}, {do: "sit", seat: [0.2, 3.65, 0.47], facing: 1.5708}, {do: "turn", heading: -1.5708}, {do: "idle", activity: "type", seconds: 25, at: [0.2, 3.15, 0.77]}, {do: "idle", activity: "look", seconds: 4}, {do: "turn", heading: 1.5708}, {do: "stand"}, {do: "walk", route: [[1.3, 4.6]]}, {do: "idle", activity: "look", seconds: 4, wait: 1}]},
      {id: "eli-day", kind: "humanoid", unit: "eli", repeat: true, routine: [{do: "walk", route: [[5, -0.6]]}, {do: "idle", activity: "look", seconds: 3}, {do: "walk", route: [[-7, -0.6]]}, {do: "idle", activity: "look", seconds: 3}]},
      {id: "fay-day", kind: "humanoid", unit: "fay", repeat: true, routine: [{do: "walk", route: [[5.7, -1.35]]}, {do: "turn", heading: 0}, {do: "idle", activity: "look", seconds: 8}, {do: "walk", route: [[2, -1.35]]}, {do: "idle", activity: "look", seconds: 5}]},
      {id: "gus-day", kind: "humanoid", unit: "gus", repeat: true, routine: [{do: "turn", heading: 0}, {do: "idle", activity: "talk", with: "hana", seconds: 30}]},
      {id: "hana-day", kind: "humanoid", unit: "hana", repeat: true, routine: [{do: "turn", heading: 3.1416}, {do: "idle", activity: "talk", with: "gus", seconds: 30}]},
    ],
    agents: [
      {id: "guide", units: ["fay"], label: "Guide", instructions: "You can take over fay,  a person in this office. Give goals that keep to its aisles: the main aisle,  y = -800 to 400,  x = -7500 to 5300; between the desk rows,  x = -1300 to -300 and 2700 to 3700; the lounge,  x = -7500 to -3500,  y = 1500 to 5200. Read your state before and after each goal."},
    ],
  }} />
    <slot name="dynamics" value={{ bindings: [{"feature":"office-details","solver":"rigid","fixed":true},{"feature":"floor-*","solver":"rigid","fixed":true},{"feature":"ceiling-*","solver":"rigid","fixed":true},{"feature":"wall-*","solver":"rigid","fixed":true},{"feature":"window-*","solver":"rigid","fixed":true},{"feature":"felt-panel-1","solver":"rigid","fixed":true},{"feature":"felt-panel-2","solver":"rigid","fixed":true},{"feature":"felt-panel-3","solver":"rigid","fixed":true},{"feature":"felt-panel-4","solver":"rigid","fixed":true},{"feature":"felt-panel-5","solver":"rigid","fixed":true},{"feature":"felt-panel-6","solver":"rigid","fixed":true},{"feature":"felt-panel-7","solver":"rigid","fixed":true},{"feature":"sit-stand-desk-1","solver":"rigid","fixed":true},{"feature":"laptop-1","solver":"rigid","fixed":true},{"feature":"sit-stand-desk-2","solver":"rigid","fixed":true},{"feature":"monitor-3","solver":"rigid","fixed":true},{"feature":"monitor-4","solver":"rigid","fixed":true},{"feature":"laptop-2","solver":"rigid","fixed":true},{"feature":"sit-stand-desk-3","solver":"rigid","fixed":true},{"feature":"laptop-3","solver":"rigid","fixed":true},{"feature":"sit-stand-desk-4","solver":"rigid","fixed":true},{"feature":"laptop-4","solver":"rigid","fixed":true},{"feature":"sit-stand-desk-5","solver":"rigid","fixed":true},{"feature":"laptop-5","solver":"rigid","fixed":true},{"feature":"sit-stand-desk-6","solver":"rigid","fixed":true},{"feature":"monitor-11","solver":"rigid","fixed":true},{"feature":"monitor-12","solver":"rigid","fixed":true},{"feature":"laptop-6","solver":"rigid","fixed":true},{"feature":"phone-booth-1","solver":"rigid","fixed":true},{"feature":"phone-booth-2","solver":"rigid","fixed":true},{"feature":"meeting-pod-1","solver":"rigid","fixed":true},{"feature":"sofa-1","solver":"rigid","fixed":true},{"feature":"coffee-table-1","solver":"rigid","fixed":true},{"feature":"plant-1","solver":"rigid","fixed":true},{"feature":"plant-2","solver":"rigid","fixed":true},{"feature":"plant-3","solver":"rigid","fixed":true},{"feature":"plant-4","solver":"rigid","fixed":true},{"feature":"plant-5","solver":"rigid","fixed":true},{"feature":"plant-6","solver":"rigid","fixed":true},{"feature":"plant-7","solver":"rigid","fixed":true},{"feature":"plant-8","solver":"rigid","fixed":true},{"feature":"plant-9","solver":"rigid","fixed":true},{"feature":"pendant-1","solver":"rigid","fixed":true},{"feature":"pendant-2","solver":"rigid","fixed":true},{"feature":"pendant-3","solver":"rigid","fixed":true},{"feature":"pendant-4","solver":"rigid","fixed":true},{"feature":"light-1","solver":"rigid","fixed":true},{"feature":"light-2","solver":"rigid","fixed":true},{"feature":"light-3","solver":"rigid","fixed":true},{"feature":"light-4","solver":"rigid","fixed":true},{"feature":"light-5","solver":"rigid","fixed":true},{"feature":"light-6","solver":"rigid","fixed":true},{"feature":"light-7","solver":"rigid","fixed":true},{"feature":"light-8","solver":"rigid","fixed":true},{"feature":"light-9","solver":"rigid","fixed":true},{"feature":"light-10","solver":"rigid","fixed":true},{"feature":"chair-1","solver":"rigid","fixed":true},{"feature":"chair-3","solver":"rigid","fixed":true},{"feature":"chair-5","solver":"rigid","fixed":true},{"feature":"chair-4","solver":"rigid","fixed":true},{"feature":"chair-2","solver":"rigid","mass":12},{"feature":"chair-6","solver":"rigid","mass":12},{"feature":"armchair-1","solver":"rigid","mass":20}] }} />
    <box id="floor-1" name="floor" center={[0, 0, -100]} size={[16300, 11300, 200]} operation="new" />
    <box id="ceiling-1" name="ceiling" center={[0, 0, 2960]} size={[16300, 11300, 120]} operation="new" />
    <box id="wall-front-1" name="front wall" center={[0, -5575, 1450]} size={[16300, 150, 2900]} operation="new" />
    <box id="wall-left-1" name="left wall" center={[-8075, 0, 1450]} size={[150, 11000, 2900]} operation="new" />
    <box id="wall-back-1" name="back wall pier 1" center={[-7650, 5575, 1450]} size={[700, 150, 2900]} operation="new" />
    <box id="wall-back-2" name="back wall under window 1" center={[-6000, 5575, 425]} size={[2600, 150, 850]} operation="new" />
    <box id="wall-back-3" name="back wall over window 1" center={[-6000, 5575, 2625]} size={[2600, 150, 550]} operation="new" />
    <box id="window-glass-1" name="back window 1 glass" center={[-6000, 5575, 1600]} size={[2600, 8, 1500]} operation="new" />
    <box id="window-frame-1" name="back window 1 frame sill" center={[-6000, 5575, 875]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-2" name="back window 1 frame head" center={[-6000, 5575, 2325]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-3" name="back window 1 frame left jamb" center={[-7275, 5575, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="window-frame-4" name="back window 1 frame right jamb" center={[-4725, 5575, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="window-frame-5" name="back window 1 frame mullion" center={[-6000, 5575, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="wall-back-4" name="back wall pier 2" center={[-4000, 5575, 1450]} size={[1400, 150, 2900]} operation="new" />
    <box id="wall-back-5" name="back wall under window 2" center={[-2000, 5575, 425]} size={[2600, 150, 850]} operation="new" />
    <box id="wall-back-6" name="back wall over window 2" center={[-2000, 5575, 2625]} size={[2600, 150, 550]} operation="new" />
    <box id="window-glass-2" name="back window 2 glass" center={[-2000, 5575, 1600]} size={[2600, 8, 1500]} operation="new" />
    <box id="window-frame-6" name="back window 2 frame sill" center={[-2000, 5575, 875]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-7" name="back window 2 frame head" center={[-2000, 5575, 2325]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-8" name="back window 2 frame left jamb" center={[-3275, 5575, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="window-frame-9" name="back window 2 frame right jamb" center={[-725, 5575, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="window-frame-10" name="back window 2 frame mullion" center={[-2000, 5575, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="wall-back-7" name="back wall pier 3" center={[0, 5575, 1450]} size={[1400, 150, 2900]} operation="new" />
    <box id="wall-back-8" name="back wall under window 3" center={[2000, 5575, 425]} size={[2600, 150, 850]} operation="new" />
    <box id="wall-back-9" name="back wall over window 3" center={[2000, 5575, 2625]} size={[2600, 150, 550]} operation="new" />
    <box id="window-glass-3" name="back window 3 glass" center={[2000, 5575, 1600]} size={[2600, 8, 1500]} operation="new" />
    <box id="window-frame-11" name="back window 3 frame sill" center={[2000, 5575, 875]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-12" name="back window 3 frame head" center={[2000, 5575, 2325]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-13" name="back window 3 frame left jamb" center={[725, 5575, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="window-frame-14" name="back window 3 frame right jamb" center={[3275, 5575, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="window-frame-15" name="back window 3 frame mullion" center={[2000, 5575, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="wall-back-10" name="back wall pier 4" center={[4000, 5575, 1450]} size={[1400, 150, 2900]} operation="new" />
    <box id="wall-back-11" name="back wall under window 4" center={[6000, 5575, 425]} size={[2600, 150, 850]} operation="new" />
    <box id="wall-back-12" name="back wall over window 4" center={[6000, 5575, 2625]} size={[2600, 150, 550]} operation="new" />
    <box id="window-glass-4" name="back window 4 glass" center={[6000, 5575, 1600]} size={[2600, 8, 1500]} operation="new" />
    <box id="window-frame-16" name="back window 4 frame sill" center={[6000, 5575, 875]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-17" name="back window 4 frame head" center={[6000, 5575, 2325]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-18" name="back window 4 frame left jamb" center={[4725, 5575, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="window-frame-19" name="back window 4 frame right jamb" center={[7275, 5575, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="window-frame-20" name="back window 4 frame mullion" center={[6000, 5575, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="wall-back-13" name="back wall pier 5" center={[7650, 5575, 1450]} size={[700, 150, 2900]} operation="new" />
    <box id="wall-right-1" name="right wall pier 1" center={[8075, -5233, 1450]} size={[150, 533, 2900]} operation="new" />
    <box id="wall-right-2" name="right wall under window 1" center={[8075, -3667, 425]} size={[150, 2600, 850]} operation="new" />
    <box id="wall-right-3" name="right wall over window 1" center={[8075, -3667, 2625]} size={[150, 2600, 550]} operation="new" />
    <box id="window-glass-5" name="right window 1 glass" center={[8075, -3667, 1600]} size={[8, 2600, 1500]} operation="new" />
    <box id="window-frame-21" name="right window 1 frame sill" center={[8075, -3667, 875]} size={[130, 2600, 50]} operation="new" />
    <box id="window-frame-22" name="right window 1 frame head" center={[8075, -3667, 2325]} size={[130, 2600, 50]} operation="new" />
    <box id="window-frame-23" name="right window 1 frame left jamb" center={[8075, -4942, 1600]} size={[130, 50, 1500]} operation="new" />
    <box id="window-frame-24" name="right window 1 frame right jamb" center={[8075, -2392, 1600]} size={[130, 50, 1500]} operation="new" />
    <box id="window-frame-25" name="right window 1 frame mullion" center={[8075, -3667, 1600]} size={[130, 50, 1500]} operation="new" />
    <box id="wall-right-4" name="right wall pier 2" center={[8075, -1833, 1450]} size={[150, 1067, 2900]} operation="new" />
    <box id="wall-right-5" name="right wall under window 2" center={[8075, 0, 425]} size={[150, 2600, 850]} operation="new" />
    <box id="wall-right-6" name="right wall over window 2" center={[8075, 0, 2625]} size={[150, 2600, 550]} operation="new" />
    <box id="window-glass-6" name="right window 2 glass" center={[8075, 0, 1600]} size={[8, 2600, 1500]} operation="new" />
    <box id="window-frame-26" name="right window 2 frame sill" center={[8075, 0, 875]} size={[130, 2600, 50]} operation="new" />
    <box id="window-frame-27" name="right window 2 frame head" center={[8075, 0, 2325]} size={[130, 2600, 50]} operation="new" />
    <box id="window-frame-28" name="right window 2 frame left jamb" center={[8075, -1275, 1600]} size={[130, 50, 1500]} operation="new" />
    <box id="window-frame-29" name="right window 2 frame right jamb" center={[8075, 1275, 1600]} size={[130, 50, 1500]} operation="new" />
    <box id="window-frame-30" name="right window 2 frame mullion" center={[8075, 0, 1600]} size={[130, 50, 1500]} operation="new" />
    <box id="wall-right-7" name="right wall pier 3" center={[8075, 1833, 1450]} size={[150, 1067, 2900]} operation="new" />
    <box id="wall-right-8" name="right wall under window 3" center={[8075, 3667, 425]} size={[150, 2600, 850]} operation="new" />
    <box id="wall-right-9" name="right wall over window 3" center={[8075, 3667, 2625]} size={[150, 2600, 550]} operation="new" />
    <box id="window-glass-7" name="right window 3 glass" center={[8075, 3667, 1600]} size={[8, 2600, 1500]} operation="new" />
    <box id="window-frame-31" name="right window 3 frame sill" center={[8075, 3667, 875]} size={[130, 2600, 50]} operation="new" />
    <box id="window-frame-32" name="right window 3 frame head" center={[8075, 3667, 2325]} size={[130, 2600, 50]} operation="new" />
    <box id="window-frame-33" name="right window 3 frame left jamb" center={[8075, 2392, 1600]} size={[130, 50, 1500]} operation="new" />
    <box id="window-frame-34" name="right window 3 frame right jamb" center={[8075, 4942, 1600]} size={[130, 50, 1500]} operation="new" />
    <box id="window-frame-35" name="right window 3 frame mullion" center={[8075, 3667, 1600]} size={[130, 50, 1500]} operation="new" />
    <box id="wall-right-10" name="right wall pier 4" center={[8075, 5233, 1450]} size={[150, 533, 2900]} operation="new" />
    <externalPart id="sit-stand-desk-1" name="sit-stand desk A1" fileName="cloud://home/user-commandagi/assets/objaverse/000-047/b7341ee22ddd43efaef9ad3016a224f3.glb" importer="glb" placement={{ position: [-2489.811, 2360.184, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.029971 }} operation="new" />
    <externalPart id="laptop-1" name="laptop A1" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/f6e075923dd149858606a756e5961bc8.glb" importer="glb" placement={{ position: [-2150, 1832.544, 744.624], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.16 }} operation="new" />
    <externalPart id="chair-1" name="stool A1" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_stool_02/1k/metal_stool_02_1k.gltf" importer="gltf" placement={{ position: [-2800.05, 1151.35, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.99978 }} operation="new" />
    <externalPart id="sit-stand-desk-2" name="sit-stand desk B1" fileName="cloud://home/user-commandagi/assets/objaverse/000-047/b7341ee22ddd43efaef9ad3016a224f3.glb" importer="glb" placement={{ position: [-3110.189, 2439.816, 0], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.029971 }} operation="new" />
    <externalPart id="monitor-3" name="left monitor B1" fileName="cloud://home/user-commandagi/assets/objaverse/000-009/d61d0514dd70422596a3f15c3dae5682.glb" importer="glb" placement={{ position: [-2819.643, 2747.143, 363.929], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.019286 }} operation="new" />
    <externalPart id="monitor-4" name="right monitor B1" fileName="cloud://home/user-commandagi/assets/objaverse/000-009/d61d0514dd70422596a3f15c3dae5682.glb" importer="glb" placement={{ position: [-2259.643, 2747.143, 363.929], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.019286 }} operation="new" />
    <externalPart id="laptop-2" name="laptop B1" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/f6e075923dd149858606a756e5961bc8.glb" importer="glb" placement={{ position: [-2150, 2967.456, 744.624], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.16 }} operation="new" />
    <externalPart id="chair-2" name="chair B1" fileName="cloud://home/user-commandagi/assets/objaverse/000-003/579123393aa14ceaac73d4f8b63c2d72.glb" importer="glb" placement={{ position: [-2735, 3830, 30.405], quaternion: [0.6408564, 0.2988362, 0.2988362, 0.6408564], scale: 0.092388 }} operation="new" />
    <externalPart id="sit-stand-desk-3" name="sit-stand desk A2" fileName="cloud://home/user-commandagi/assets/objaverse/000-047/b7341ee22ddd43efaef9ad3016a224f3.glb" importer="glb" placement={{ position: [510.189, 2360.184, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.029971 }} operation="new" />
    <externalPart id="laptop-3" name="laptop A2" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/f6e075923dd149858606a756e5961bc8.glb" importer="glb" placement={{ position: [850, 1832.544, 744.624], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.16 }} operation="new" />
    <externalPart id="chair-3" name="stool A2" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_stool_02/1k/metal_stool_02_1k.gltf" importer="gltf" placement={{ position: [199.95, 1151.35, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.99978 }} operation="new" />
    <externalPart id="sit-stand-desk-4" name="sit-stand desk B2" fileName="cloud://home/user-commandagi/assets/objaverse/000-047/b7341ee22ddd43efaef9ad3016a224f3.glb" importer="glb" placement={{ position: [-110.189, 2439.816, 0], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.029971 }} operation="new" />
    <externalPart id="laptop-4" name="laptop B2" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/f6e075923dd149858606a756e5961bc8.glb" importer="glb" placement={{ position: [850, 2967.456, 744.624], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.16 }} operation="new" />
    <externalPart id="chair-4" name="stool B2" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_stool_02/1k/metal_stool_02_1k.gltf" importer="gltf" placement={{ position: [199.95, 3651.35, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.99978 }} operation="new" />
    <externalPart id="sit-stand-desk-5" name="sit-stand desk A3" fileName="cloud://home/user-commandagi/assets/objaverse/000-047/b7341ee22ddd43efaef9ad3016a224f3.glb" importer="glb" placement={{ position: [3510.189, 2360.184, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.029971 }} operation="new" />
    <externalPart id="laptop-5" name="laptop A3" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/f6e075923dd149858606a756e5961bc8.glb" importer="glb" placement={{ position: [3850, 1832.544, 744.624], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.16 }} operation="new" />
    <externalPart id="chair-5" name="stool A3" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_stool_02/1k/metal_stool_02_1k.gltf" importer="gltf" placement={{ position: [3199.95, 1151.35, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.99978 }} operation="new" />
    <externalPart id="sit-stand-desk-6" name="sit-stand desk B3" fileName="cloud://home/user-commandagi/assets/objaverse/000-047/b7341ee22ddd43efaef9ad3016a224f3.glb" importer="glb" placement={{ position: [2889.811, 2439.816, 0], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.029971 }} operation="new" />
    <externalPart id="monitor-11" name="left monitor B3" fileName="cloud://home/user-commandagi/assets/objaverse/000-009/d61d0514dd70422596a3f15c3dae5682.glb" importer="glb" placement={{ position: [3180.357, 2747.143, 363.929], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.019286 }} operation="new" />
    <externalPart id="monitor-12" name="right monitor B3" fileName="cloud://home/user-commandagi/assets/objaverse/000-009/d61d0514dd70422596a3f15c3dae5682.glb" importer="glb" placement={{ position: [3740.357, 2747.143, 363.929], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.019286 }} operation="new" />
    <externalPart id="laptop-6" name="laptop B3" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/f6e075923dd149858606a756e5961bc8.glb" importer="glb" placement={{ position: [3850, 2967.456, 744.624], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.16 }} operation="new" />
    <externalPart id="chair-6" name="chair B3" fileName="cloud://home/user-commandagi/assets/objaverse/000-003/579123393aa14ceaac73d4f8b63c2d72.glb" importer="glb" placement={{ position: [3175, 3885, 30.405], quaternion: [0.5963678, -0.3799282, -0.3799282, 0.5963678], scale: 0.092388 }} operation="new" />
    <externalPart id="phone-booth-1" name="phone booth 1" fileName="cloud://home/user-commandagi/assets/objaverse/000-142/6d3ed621ac0c4b16bcc3a9799adde3d5.glb" importer="glb" placement={{ position: [6600, -2700, 0], quaternion: [0.5, 0.5, 0.5, 0.5], scale: 0.0090535 }} operation="new" />
    <externalPart id="phone-booth-2" name="phone booth 2" fileName="cloud://home/user-commandagi/assets/objaverse/000-142/6d3ed621ac0c4b16bcc3a9799adde3d5.glb" importer="glb" placement={{ position: [6600, -500, 0], quaternion: [0.5, 0.5, 0.5, 0.5], scale: 0.0090535 }} operation="new" />
    <externalPart id="meeting-pod-1" name="meeting pod" fileName="cloud://home/user-commandagi/assets/objaverse/000-010/7c77ca1384c34f35b2ecd1c28e9ecf42.glb" importer="glb" placement={{ position: [5600, 3600, 1100], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 1.113 }} operation="new" />
    <externalPart id="sofa-1" name="lounge sofa" fileName="cloud://home/user-commandagi/assets/polyhaven/models/sofa_02/1k/sofa_02_1k.gltf" importer="gltf" placement={{ position: [-6199.7, 4768.8, -0.2], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 1 }} operation="new" />
    <externalPart id="armchair-1" name="lounge armchair" fileName="cloud://home/user-commandagi/assets/polyhaven/models/modern_arm_chair_01/1k/modern_arm_chair_01_1k.gltf" importer="gltf" placement={{ position: [-4327.138, 3538.199, -0.4], quaternion: [0.3535534, 0.6123724, 0.6123724, 0.3535534], scale: 1 }} operation="new" />
    <externalPart id="coffee-table-1" name="lounge coffee table" fileName="cloud://home/user-commandagi/assets/polyhaven/models/modern_coffee_table_01/1k/modern_coffee_table_01_1k.gltf" importer="gltf" placement={{ position: [-5800, 3200.25, 0.1], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="plant-1" name="tall plant by the front left corner" fileName="cloud://home/user-commandagi/assets/polyhaven/models/potted_plant_01/1k/potted_plant_01_1k.gltf" importer="gltf" placement={{ position: [-7455.3, -5046.9, 13.7], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="plant-2" name="tall plant by the back right corner" fileName="cloud://home/user-commandagi/assets/polyhaven/models/potted_plant_01/1k/potted_plant_01_1k.gltf" importer="gltf" placement={{ position: [7514.7, 4933.1, 13.7], quaternion: [0.6272114, 0.3265056, 0.3265056, 0.6272114], scale: 1 }} operation="new" />
    <externalPart id="plant-3" name="tall plant by the lounge" fileName="cloud://home/user-commandagi/assets/polyhaven/models/potted_plant_01/1k/potted_plant_01_1k.gltf" importer="gltf" placement={{ position: [-3455.3, 4953.1, 13.7], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="plant-4" name="tall plant by the front wall" fileName="cloud://home/user-commandagi/assets/polyhaven/models/potted_plant_01/1k/potted_plant_01_1k.gltf" importer="gltf" placement={{ position: [1834.7, -5031.9, 13.7], quaternion: [0.6963643, -0.1227878, -0.1227878, 0.6963643], scale: 1 }} operation="new" />
    <externalPart id="plant-5" name="tall plant by desk row 1" fileName="cloud://home/user-commandagi/assets/polyhaven/models/potted_plant_01/1k/potted_plant_01_1k.gltf" importer="gltf" placement={{ position: [-1395.3, 918.1, 13.7], quaternion: [0.664463, 0.2418448, 0.2418448, 0.664463], scale: 1 }} operation="new" />
    <externalPart id="plant-6" name="tall plant by desk row 3" fileName="cloud://home/user-commandagi/assets/polyhaven/models/potted_plant_01/1k/potted_plant_01_1k.gltf" importer="gltf" placement={{ position: [4504.7, 1003.1, 13.7], quaternion: [0.5609855, -0.4304593, -0.4304593, 0.5609855], scale: 1 }} operation="new" />
    <externalPart id="plant-7" name="plant 1 on the aisle" fileName="cloud://home/user-commandagi/assets/polyhaven/models/potted_plant_02/1k/potted_plant_02_1k.gltf" importer="gltf" placement={{ position: [-2883.9, -2251.6, -0.1], quaternion: [0.6903455, 0.1530459, 0.1530459, 0.6903455], scale: 1 }} operation="new" />
    <externalPart id="plant-8" name="plant 2 on the aisle" fileName="cloud://home/user-commandagi/assets/polyhaven/models/potted_plant_02/1k/potted_plant_02_1k.gltf" importer="gltf" placement={{ position: [316.1, -2351.6, -0.1], quaternion: [0.4055798, 0.579228, 0.579228, 0.4055798], scale: 1 }} operation="new" />
    <externalPart id="plant-9" name="plant 3 on the aisle" fileName="cloud://home/user-commandagi/assets/polyhaven/models/potted_plant_02/1k/potted_plant_02_1k.gltf" importer="gltf" placement={{ position: [3266.1, -2206.6, -0.1], quaternion: [0.6830127, -0.1830127, -0.1830127, 0.6830127], scale: 1 }} operation="new" />
    <externalPart id="pendant-1" name="pendant lamp 1" fileName="cloud://home/user-commandagi/assets/polyhaven/models/modern_ceiling_lamp_01/1k/modern_ceiling_lamp_01_1k.gltf" importer="gltf" placement={{ position: [-4800.05, 2401.5, 1726.9], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="pendant-2" name="pendant lamp 2" fileName="cloud://home/user-commandagi/assets/polyhaven/models/modern_ceiling_lamp_01/1k/modern_ceiling_lamp_01_1k.gltf" importer="gltf" placement={{ position: [-1600.05, 2401.5, 1726.9], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="pendant-3" name="pendant lamp 3" fileName="cloud://home/user-commandagi/assets/polyhaven/models/modern_ceiling_lamp_01/1k/modern_ceiling_lamp_01_1k.gltf" importer="gltf" placement={{ position: [1599.95, 2401.5, 1726.9], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="pendant-4" name="pendant lamp 4" fileName="cloud://home/user-commandagi/assets/polyhaven/models/modern_ceiling_lamp_01/1k/modern_ceiling_lamp_01_1k.gltf" importer="gltf" placement={{ position: [4799.95, 2401.5, 1726.9], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="light-1" name="led panel A1" fileName="cloud://home/user-commandagi/assets/objaverse/000-089/7af7578b05bf47b094b20f3118df133a.glb" importer="glb" placement={{ position: [-5928.251, -3614.78, 2901.591], quaternion: [0.7071068, 0, 0, -0.7071068], scale: 1.8709 }} operation="new" />
    <externalPart id="light-2" name="led panel A2" fileName="cloud://home/user-commandagi/assets/objaverse/000-089/7af7578b05bf47b094b20f3118df133a.glb" importer="glb" placement={{ position: [-2928.251, -3614.78, 2901.591], quaternion: [0.7071068, 0, 0, -0.7071068], scale: 1.8709 }} operation="new" />
    <externalPart id="light-3" name="led panel A3" fileName="cloud://home/user-commandagi/assets/objaverse/000-089/7af7578b05bf47b094b20f3118df133a.glb" importer="glb" placement={{ position: [71.749, -3614.78, 2901.591], quaternion: [0.7071068, 0, 0, -0.7071068], scale: 1.8709 }} operation="new" />
    <externalPart id="light-4" name="led panel A4" fileName="cloud://home/user-commandagi/assets/objaverse/000-089/7af7578b05bf47b094b20f3118df133a.glb" importer="glb" placement={{ position: [3071.749, -3614.78, 2901.591], quaternion: [0.7071068, 0, 0, -0.7071068], scale: 1.8709 }} operation="new" />
    <externalPart id="light-5" name="led panel B1" fileName="cloud://home/user-commandagi/assets/objaverse/000-089/7af7578b05bf47b094b20f3118df133a.glb" importer="glb" placement={{ position: [-5928.251, -1514.78, 2901.591], quaternion: [0.7071068, 0, 0, -0.7071068], scale: 1.8709 }} operation="new" />
    <externalPart id="light-6" name="led panel B2" fileName="cloud://home/user-commandagi/assets/objaverse/000-089/7af7578b05bf47b094b20f3118df133a.glb" importer="glb" placement={{ position: [-2928.251, -1514.78, 2901.591], quaternion: [0.7071068, 0, 0, -0.7071068], scale: 1.8709 }} operation="new" />
    <externalPart id="light-7" name="led panel B3" fileName="cloud://home/user-commandagi/assets/objaverse/000-089/7af7578b05bf47b094b20f3118df133a.glb" importer="glb" placement={{ position: [71.749, -1514.78, 2901.591], quaternion: [0.7071068, 0, 0, -0.7071068], scale: 1.8709 }} operation="new" />
    <externalPart id="light-8" name="led panel B4" fileName="cloud://home/user-commandagi/assets/objaverse/000-089/7af7578b05bf47b094b20f3118df133a.glb" importer="glb" placement={{ position: [3071.749, -1514.78, 2901.591], quaternion: [0.7071068, 0, 0, -0.7071068], scale: 1.8709 }} operation="new" />
    <externalPart id="light-9" name="lounge led panel A1" fileName="cloud://home/user-commandagi/assets/objaverse/000-089/7af7578b05bf47b094b20f3118df133a.glb" importer="glb" placement={{ position: [-5928.251, 3585.22, 2901.591], quaternion: [0.7071068, 0, 0, -0.7071068], scale: 1.8709 }} operation="new" />
    <externalPart id="light-10" name="lounge led panel A2" fileName="cloud://home/user-commandagi/assets/objaverse/000-089/7af7578b05bf47b094b20f3118df133a.glb" importer="glb" placement={{ position: [-4128.251, 3585.22, 2901.591], quaternion: [0.7071068, 0, 0, -0.7071068], scale: 1.8709 }} operation="new" />
    <externalPart id="office-details" name="2020s office architecture and lived-in clutter" fileName="./office-2020s-details.3d.tsx" importer="3d" placement={{ position: [0, 0, 0], quaternion: [0, 0, 0, 1], scale: 1 }} operation="new" />

    <unit id="ws-ana" name="Hot-Desk A1 (Remote Engineering)" device="cloud://home/user-commandagi/global/devices/generic-computer/definition.tsx" position={[-2800,1800,740]} rotation={0} channels={[{ id: "computer", config: { platform: "macos", template: "agent-desktop", starts_with: "code" } }]} />
    <unit id="ws-ben" name="Hot-Desk A2 (Supply Chain Twin)" device="cloud://home/user-commandagi/global/devices/generic-computer/definition.tsx" position={[200,1800,740]} rotation={0} channels={[{ id: "computer", config: { platform: "ubuntu", template: "agent-desktop", starts_with: "browser" } }]} />
    <unit id="ws-cleo" name="Hot-Desk A3 (Product & Ops)" device="cloud://home/user-commandagi/global/devices/generic-computer/definition.tsx" position={[3200,1800,740]} rotation={0} channels={[{ id: "computer", config: { platform: "windows", template: "agent-desktop", starts_with: "office" } }]} />
    <unit id="ws-dev" name="Hot-Desk B2 (Data & Automation)" device="cloud://home/user-commandagi/global/devices/generic-computer/definition.tsx" position={[200,3000,740]} rotation={3.1416} channels={[{ id: "computer", config: { platform: "ubuntu", template: "agent-desktop", starts_with: "code" } }]} />
    <body id="floor-1" name="floor" engineering={{ material: "CONCRETE-DENSE" }} material={{"color":"#ebe8e1", "roughness":0.4, "metalness":0, "envIntensity":1.0, "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/concrete_floor_02/1k/textures/concrete_floor_02_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/concrete_floor_02/1k/textures/concrete_floor_02_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/concrete_floor_02/1k/textures/concrete_floor_02_rough_1k.jpg", "size":[3200, 3200]}}} />
    <body id="ceiling-1" name="ceiling" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f3f1ec", "roughness":0.95, "metalness":0, "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/ceiling_interior/1k/textures/ceiling_interior_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/ceiling_interior/1k/textures/ceiling_interior_arm_1k.jpg", "size":[600, 600]}}} />
    <body id="wall-front-1" name="front wall" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f3efe8", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-left-1" name="left wall" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f3efe8", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-back-1" name="back wall pier 1" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f3efe8", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-back-2" name="back wall under window 1" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f3efe8", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-back-3" name="back wall over window 1" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f3efe8", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="window-glass-1" name="back window 1 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-1" name="back window 1 frame sill" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-2" name="back window 1 frame head" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-3" name="back window 1 frame left jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-4" name="back window 1 frame right jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-5" name="back window 1 frame mullion" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="wall-back-4" name="back wall pier 2" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f3efe8", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-back-5" name="back wall under window 2" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f3efe8", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-back-6" name="back wall over window 2" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f3efe8", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="window-glass-2" name="back window 2 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-6" name="back window 2 frame sill" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-7" name="back window 2 frame head" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-8" name="back window 2 frame left jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-9" name="back window 2 frame right jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-10" name="back window 2 frame mullion" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="wall-back-7" name="back wall pier 3" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f3efe8", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-back-8" name="back wall under window 3" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f3efe8", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-back-9" name="back wall over window 3" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f3efe8", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="window-glass-3" name="back window 3 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-11" name="back window 3 frame sill" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-12" name="back window 3 frame head" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-13" name="back window 3 frame left jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-14" name="back window 3 frame right jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-15" name="back window 3 frame mullion" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="wall-back-10" name="back wall pier 4" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f3efe8", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-back-11" name="back wall under window 4" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f3efe8", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-back-12" name="back wall over window 4" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f3efe8", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="window-glass-4" name="back window 4 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-16" name="back window 4 frame sill" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-17" name="back window 4 frame head" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-18" name="back window 4 frame left jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-19" name="back window 4 frame right jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-20" name="back window 4 frame mullion" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="wall-back-13" name="back wall pier 5" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f3efe8", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-right-1" name="right wall pier 1" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f3efe8", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-right-2" name="right wall under window 1" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f3efe8", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-right-3" name="right wall over window 1" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f3efe8", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="window-glass-5" name="right window 1 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-21" name="right window 1 frame sill" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-22" name="right window 1 frame head" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-23" name="right window 1 frame left jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-24" name="right window 1 frame right jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-25" name="right window 1 frame mullion" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="wall-right-4" name="right wall pier 2" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f3efe8", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-right-5" name="right wall under window 2" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f3efe8", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-right-6" name="right wall over window 2" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f3efe8", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="window-glass-6" name="right window 2 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-26" name="right window 2 frame sill" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-27" name="right window 2 frame head" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-28" name="right window 2 frame left jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-29" name="right window 2 frame right jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-30" name="right window 2 frame mullion" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="wall-right-7" name="right wall pier 3" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f3efe8", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-right-8" name="right wall under window 3" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f3efe8", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-right-9" name="right wall over window 3" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f3efe8", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="window-glass-7" name="right window 3 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-31" name="right window 3 frame sill" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-32" name="right window 3 frame head" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-33" name="right window 3 frame left jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-34" name="right window 3 frame right jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-35" name="right window 3 frame mullion" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="wall-right-10" name="right wall pier 4" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f3efe8", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="sit-stand-desk-1" name="sit-stand desk A1" engineering={{ material: "OAK-WHITE" }} />
    <body id="chair-1" name="stool A1" engineering={{ material: "NYLON-6-6" }} />
    <body id="sit-stand-desk-2" name="sit-stand desk B1" engineering={{ material: "OAK-WHITE" }} />
    <body id="chair-2" name="chair B1" engineering={{ material: "NYLON-6-6" }} />
    <body id="sit-stand-desk-3" name="sit-stand desk A2" engineering={{ material: "OAK-WHITE" }} />
    <body id="chair-3" name="stool A2" engineering={{ material: "NYLON-6-6" }} />
    <body id="sit-stand-desk-4" name="sit-stand desk B2" engineering={{ material: "OAK-WHITE" }} />
    <body id="chair-4" name="stool B2" engineering={{ material: "NYLON-6-6" }} />
    <body id="sit-stand-desk-5" name="sit-stand desk A3" engineering={{ material: "OAK-WHITE" }} />
    <body id="chair-5" name="stool A3" engineering={{ material: "NYLON-6-6" }} />
    <body id="sit-stand-desk-6" name="sit-stand desk B3" engineering={{ material: "OAK-WHITE" }} />
    <body id="chair-6" name="chair B3" engineering={{ material: "NYLON-6-6" }} />
  </part>
);
