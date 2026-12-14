// office-2026: An office of 2026. A design in code; its runs are simulated.
// The room is box features whose bodies say what they are made of (engineering.material: a grade of the materials
// tables, global/materials/building.csv, from which the simulation takes density and friction) and how they look
// (material.maps: Poly Haven's CC0 texture sets, read by address). Everything in it is a model placed from the Library
// by address; nothing is drawn from primitives but the room's own slabs, the glass and the window frames. Each model
// stands on what holds it at the height measured from that model's mesh.
// It opens on a camera at eye height, from the main aisle's right end, past the robot cell to the desks and the display wall: eye [7300, -300, 1600] mm, looking at [-3000, 1500, 1000].
//
// People (8): human avatars (cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx) dressed for the
// decade, each run by its humanoid routine (a policy of the scene, docs/formats.md § a person in the scene); the
// scene agent Guide may take fay over.
//   ana: works at seat 2 (a chair at the long table): sits on its stool, types, stands and walks off and back
//   ben: works at seat 6 (a chair at the long table): sits on its stool, types, stands and walks off and back
//   cleo: works at seat 7 (a desk chair at sit-stand desk 1): sits on its stool, types, stands and walks off and back
//   dev: works at seat 9 (a desk chair at sit-stand desk 3): sits on its stool, types, stands and walks off and back
//   eli: walks along the display wall and back
//   fay: goes to the robot cell, to watch the arm through the glass, and back
//   gus: stands and talks with hana
//   hana: stands and talks with gus
// A seat sat on is the Library's metal stool (metal_stool_02), fixed: a chair on castors threw who sat on it, and a
// padded block (an ottoman) pushed the shins of whoever turned on it.
//
// The seats an avatar can take (its pelvis over the point, facing the angle, 0° = +x, 90° = +y):
//   seat  1: [-3700, -4050, 460] mm, facing 90°: a chair at the long table
//   seat  2: [-3700, -1950, 460] mm, facing -90°: a chair at the long table
//   seat  3: [-2500, -4050, 460] mm, facing 90°: a chair at the long table
//   seat  4: [-2500, -1950, 460] mm, facing -90°: a chair at the long table
//   seat  5: [-1300, -4050, 460] mm, facing 90°: a chair at the long table
//   seat  6: [-1300, -1950, 460] mm, facing -90°: a chair at the long table
//   seat  7: [-4000, 2050, 460] mm, facing 90°: a desk chair at sit-stand desk 1
//   seat  8: [-1500, 2050, 460] mm, facing 90°: a desk chair at sit-stand desk 2
//   seat  9: [1000, 2050, 460] mm, facing 90°: a desk chair at sit-stand desk 3
//   seat 10: [2600, -4450, 420] mm, facing 90°: the lounge sofa
//   seat 11: [1700, -3500, 400] mm, facing 150°: the lounge chair
// Walking aisles, clear of furniture:
//   the main aisle, y = -800 to 300, x = -7500 to 7500
//   in front of the display wall, x = -7400 to -6200
//   around the robot cell's glass, x = 2600 to 3200 and y = 1700 to 2300
//
// Models (each placed by its address; a CC BY 4.0 model credits its author):
//   assets/objaverse/000-005/cd21f86503e54e4cb4d66c5900775e01.glb: "Ahmanson Lab Video Wall" by cfletche, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/cd21f86503e54e4cb4d66c5900775e01
//   assets/objaverse/000-005/b889f144468c4520bdd634dfacb10f2b.glb: "Slab Conference Table" by biserborislawow, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/b889f144468c4520bdd634dfacb10f2b
//   assets/objaverse/000-003/579123393aa14ceaac73d4f8b63c2d72.glb: "Office Chair" by martn00, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/579123393aa14ceaac73d4f8b63c2d72
//   assets/objaverse/000-001/f6e075923dd149858606a756e5961bc8.glb: "Space Gray Laptop" by Kaminton, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/f6e075923dd149858606a756e5961bc8
//   assets/objaverse/000-047/b7341ee22ddd43efaef9ad3016a224f3.glb: "(CS) Ascend - Sit-stand, Workstation, Black" by chairsolutions, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/b7341ee22ddd43efaef9ad3016a224f3
//   assets/objaverse/000-005/59f50649660e487880bdd757ef9ccdd8.glb: "Studio Display" by ryanandrianshah, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/59f50649660e487880bdd757ef9ccdd8
//   assets/objaverse/000-093/ab5892c357da4e538a020a2fdcff0f7b.glb: "Super Ultra Wide 32:9 Monitor Display Samsung" by autofly, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/ab5892c357da4e538a020a2fdcff0f7b
//   assets/polyhaven/models/painted_wooden_table: "Painted Wooden Table" by Kirill Sannikov, CC0-1.0, https://polyhaven.com/a/painted_wooden_table
//   assets/polyhaven/models/cardboard_box_01: "Cardboard Box 01" by Rahul Chaudhary, CC0-1.0, https://polyhaven.com/a/cardboard_box_01
//   assets/objaverse/000-136/5e1465909b9e4b5e8d62fa9f93627efe.glb: "3D Printer" by AFX/CGMotion 3DModel Maker, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/5e1465909b9e4b5e8d62fa9f93627efe
//   assets/objaverse/000-036/6c8a173604bd4a5eaee830d78df92ce3.glb: "TABLE TENNIS Dark" by KimtueKP, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/6c8a173604bd4a5eaee830d78df92ce3
//   assets/objaverse/000-142/6d3ed621ac0c4b16bcc3a9799adde3d5.glb: "Bea 2 Seater Office Pod" by stephen.curran1359, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/6d3ed621ac0c4b16bcc3a9799adde3d5
//   assets/polyhaven/models/sofa_02: "Sofa 02" by Kirill Sannikov, CC0-1.0, https://polyhaven.com/a/sofa_02
//   assets/polyhaven/models/mid_century_lounge_chair: "Mid Century Lounge Chair" by Kuutti Siitonen, CC0-1.0, https://polyhaven.com/a/mid_century_lounge_chair
//   assets/polyhaven/models/modern_coffee_table_01: "Modern Coffee Table 01" by Amin, CC0-1.0, https://polyhaven.com/a/modern_coffee_table_01
//   assets/polyhaven/models/potted_plant_01: "Potted Plant 01" by Rico Cilliers, CC0-1.0, https://polyhaven.com/a/potted_plant_01
//   assets/polyhaven/models/modern_ceiling_lamp_01: "Modern Ceiling Lamp 01" by James Ray Cock, CC0-1.0, https://polyhaven.com/a/modern_ceiling_lamp_01
//   assets/objaverse/000-089/7af7578b05bf47b094b20f3118df133a.glb: "Luminária Plafon" by michel3d, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/7af7578b05bf47b094b20f3118df133a
//   assets/polyhaven/models/metal_stool_02: "Metal Stool 02" by Ulan Cabanilla, CC0-1.0, https://polyhaven.com/a/metal_stool_02
// Textures (each read by its address):
//   cloud://home/user-commandagi/assets/polyhaven/textures/herringbone_parquet: "Herringbone Parquet" by Jenelle van Heerden, Sergej Majboroda, CC0-1.0, https://polyhaven.com/a/herringbone_parquet
//   cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall: "Painted Plaster Wall" by Amal Kumar, CC0-1.0, https://polyhaven.com/a/painted_plaster_wall
//   cloud://home/user-commandagi/assets/polyhaven/textures/white_plaster_02: "White Plaster 02" by Rob Tuytel, CC0-1.0, https://polyhaven.com/a/white_plaster_02
export default () => (
  <part name="An office of 2026">
    <slot name="description" value={"An office of 2026, built around agents: oak herringbone floor and white walls, flat LED panels in the ceiling and pendants over the desks, a wall of large displays that show the agents' work, a long table for the few people who meet, sit-stand desks with thin-bezel studio displays and an ultrawide, a robot arm working in a glass cell and 3D printers on a maker bench, a ping-pong table, a phone booth, a lounge and plants."} />
    <slot name="view" value={{camera: {yaw: -0.173, pitch: 0.0573, distance: 10473, target: [-3000, 1500, 1000]}, quality: "realistic", cut_mm: 2850}} />
    <slot name="scene" value={{
    hz: 240, record_hz: 30, iterations: 16, gravity: [0, 0, -9.81], seed: 2026,
    parameters: {
      agent_assist: { value: 1.2, min: 0, max: 2, step: 0.1, label: "Computaco agent assistance (0 manual, 1 co-pilot, 2 multi-agent)" },
      meeting_hours: { value: 1.5, min: 0.5, max: 5, step: 0.25, unit: "h/day", label: "Daily synchronous meeting hours" },
      approval_layers: { value: 2, min: 1, max: 5, step: 1, label: "Organizational sign-off depth" },
      remote_share: { value: 0.4, min: 0, max: 1, step: 0.05, label: "Distributed / async work share" },
      erp_sync: { value: 0.9, min: 0, max: 1, step: 0.05, label: "Real-time Computaco ERP-to-factory dispatch" },
      era_digital: { value: 1.45, min: 0.2, max: 2, step: 0.05, label: "Era compute & communication substrate" },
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
      {id: "ana", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [-3.7, -1.05, 0], yaw: 1.5708, look: {body: "masculine", age_years: 27, ethnicity: {african: 0.6, caucasian: 0.4}, height_m: 1.74, weight: 0.5, hair_style: "crop", outfit: "tee_jeans", footwear: "white_trainers", skin: [0.58, 0.4, 0.29], hair: [0.55, 0.38, 0.2], top: [0.3, 0.3, 0.32], bottom: [0.7, 0.64, 0.54], shoes: [0.5, 0.42, 0.34]}},
      {id: "ben", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [-1.3, -1.05, 0], yaw: 1.5708, look: {body: "feminine", age_years: 34, ethnicity: {african: 1}, height_m: 1.66, weight: 0.66, hair_style: "braid", outfit: "sport_top_leggings", footwear: "blue_trainers", skin: [0.3, 0.2, 0.15], hair: [0.3, 0.18, 0.1], top: [0.9, 0.88, 0.82], bottom: [0.55, 0.5, 0.42], shoes: [0.93, 0.92, 0.9]}},
      {id: "cleo", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [-4, 1.15, 0], yaw: 4.7124, look: {body: "masculine", age_years: 46, ethnicity: {asian: 1}, height_m: 1.71, weight: 0.38, hair_style: "short_swept", outfit: "jacket_jeans", footwear: "blue_trainers", skin: [0.86, 0.66, 0.53], hair: [0.78, 0.66, 0.45], top: [0.83, 0.78, 0.68], bottom: [0.26, 0.26, 0.28], shoes: [0.5, 0.42, 0.34]}},
      {id: "dev", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [1, 1.15, 0], yaw: 4.7124, look: {body: "feminine", age_years: 58, ethnicity: {african: 0.6, caucasian: 0.4}, height_m: 1.7, weight: 0.8, hair_style: "ponytail", outfit: "fitted_tee_jeans", footwear: "black_shoes", skin: [0.42, 0.28, 0.2], hair: [0.1, 0.07, 0.05], top: [0.6, 0.66, 0.55], bottom: [0.7, 0.64, 0.54], shoes: [0.93, 0.92, 0.9]}},
      {id: "eli", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [-6.8, -4.5, 0], yaw: 1.5708, look: {body: "masculine", age_years: 31, ethnicity: {asian: 1}, height_m: 1.74, weight: 0.5, hair_style: "afro", outfit: "crew_tee_jeans", footwear: "black_shoes", skin: [0.84, 0.63, 0.5], hair: [0.16, 0.11, 0.07], top: [0.74, 0.68, 0.58], bottom: [0.55, 0.5, 0.42], shoes: [0.5, 0.42, 0.34]}},
      {id: "fay", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [2.2, 0, 0], yaw: 1.5708, look: {body: "feminine", age_years: 66, ethnicity: {asian: 0.5, caucasian: 0.5}, height_m: 1.66, weight: 0.5, hair_style: "bob_sleek", outfit: "jacket_jeans", footwear: "white_trainers", skin: [0.72, 0.52, 0.39], hair: [0.08, 0.06, 0.05], top: [0.3, 0.3, 0.32], bottom: [0.26, 0.26, 0.28], shoes: [0.93, 0.92, 0.9]}},
      {id: "gus", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [2.7, -1.7, 0], yaw: 0, look: {body: "masculine", age_years: 41, ethnicity: {asian: 1}, height_m: 1.71, weight: 0.66, hair_style: "crop", outfit: "tee_jeans", footwear: "white_trainers", skin: [0.92, 0.72, 0.6], hair: [0.62, 0.6, 0.57], top: [0.9, 0.88, 0.82], bottom: [0.7, 0.64, 0.54], shoes: [0.5, 0.42, 0.34]}},
      {id: "hana", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [3.5, -1.7, 0], yaw: 3.1416, look: {body: "feminine", age_years: 52, ethnicity: {caucasian: 1}, height_m: 1.7, weight: 0.38, hair_style: "braid", outfit: "sport_top_leggings", footwear: "blue_trainers", skin: [0.96, 0.8, 0.69], hair: [0.55, 0.38, 0.2], top: [0.83, 0.78, 0.68], bottom: [0.55, 0.5, 0.42], shoes: [0.93, 0.92, 0.9]}},
    ],
    policies: [
      {id: "ana-day", kind: "humanoid", unit: "ana", repeat: true, routine: [{do: "walk", route: [[-3.7, -1.05]]}, {do: "sit", seat: [-3.7, -1.95, 0.47], facing: 1.5708}, {do: "turn", heading: -1.5708}, {do: "idle", activity: "type", seconds: 25, at: [-3.7, -2.45, 0.77]}, {do: "idle", activity: "look", seconds: 4}, {do: "turn", heading: 1.5708}, {do: "stand"}, {do: "walk", route: [[-3.7, -0.2]]}, {do: "idle", activity: "look", seconds: 4, wait: 1}]},
      {id: "ben-day", kind: "humanoid", unit: "ben", repeat: true, routine: [{do: "walk", route: [[-1.3, -1.05]]}, {do: "sit", seat: [-1.3, -1.95, 0.47], facing: 1.5708}, {do: "turn", heading: -1.5708}, {do: "idle", activity: "type", seconds: 25, at: [-1.3, -2.45, 0.77]}, {do: "idle", activity: "look", seconds: 4}, {do: "turn", heading: 1.5708}, {do: "stand"}, {do: "walk", route: [[-1.3, -0.2]]}, {do: "idle", activity: "look", seconds: 4, wait: 1}]},
      {id: "cleo-day", kind: "humanoid", unit: "cleo", repeat: true, routine: [{do: "walk", route: [[-4, 1.15]]}, {do: "sit", seat: [-4, 2.05, 0.47], facing: 4.7124}, {do: "turn", heading: 1.5708}, {do: "idle", activity: "type", seconds: 25, at: [-4, 2.55, 0.77]}, {do: "idle", activity: "look", seconds: 4}, {do: "turn", heading: 4.7124}, {do: "stand"}, {do: "walk", route: [[-4, 0.4]]}, {do: "idle", activity: "look", seconds: 4, wait: 1}]},
      {id: "dev-day", kind: "humanoid", unit: "dev", repeat: true, routine: [{do: "walk", route: [[1, 1.15]]}, {do: "sit", seat: [1, 2.05, 0.47], facing: 4.7124}, {do: "turn", heading: 1.5708}, {do: "idle", activity: "type", seconds: 25, at: [1, 2.55, 0.77]}, {do: "idle", activity: "look", seconds: 4}, {do: "turn", heading: 4.7124}, {do: "stand"}, {do: "walk", route: [[1, 0.4]]}, {do: "idle", activity: "look", seconds: 4, wait: 1}]},
      {id: "eli-day", kind: "humanoid", unit: "eli", repeat: true, routine: [{do: "walk", route: [[-6.8, 4]]}, {do: "idle", activity: "look", seconds: 3}, {do: "walk", route: [[-6.8, -4.5]]}, {do: "idle", activity: "look", seconds: 3}]},
      {id: "fay-day", kind: "humanoid", unit: "fay", repeat: true, routine: [{do: "walk", route: [[2.2, 1.7], [4.5, 1.7]]}, {do: "turn", heading: 1.5708}, {do: "idle", activity: "look", seconds: 10}, {do: "walk", route: [[2.2, 1.7], [2.2, 0]]}, {do: "idle", activity: "look", seconds: 5}]},
      {id: "gus-day", kind: "humanoid", unit: "gus", repeat: true, routine: [{do: "turn", heading: 0}, {do: "idle", activity: "talk", with: "hana", seconds: 30}]},
      {id: "hana-day", kind: "humanoid", unit: "hana", repeat: true, routine: [{do: "turn", heading: 3.1416}, {do: "idle", activity: "talk", with: "gus", seconds: 30}]},
    ],
    agents: [
      {id: "guide", units: ["fay"], label: "Guide", instructions: "You can take over fay,  a person in this office. Give goals that keep to its aisles: the main aisle,  y = -800 to 300,  x = -7500 to 7500; in front of the display wall,  x = -7400 to -6200; around the robot cell's glass,  x = 2600 to 3200 and y = 1700 to 2300. Read your state before and after each goal."},
    ],
  }} />
    <slot name="dynamics" value={{ bindings: [{"feature":"floor-*","solver":"rigid","fixed":true},{"feature":"ceiling-*","solver":"rigid","fixed":true},{"feature":"wall-*","solver":"rigid","fixed":true},{"feature":"window-*","solver":"rigid","fixed":true},{"feature":"display-1","solver":"rigid","fixed":true},{"feature":"display-2","solver":"rigid","fixed":true},{"feature":"display-3","solver":"rigid","fixed":true},{"feature":"table-1","solver":"rigid","fixed":true},{"feature":"table-2","solver":"rigid","fixed":true},{"feature":"laptop-on-the-long-table-1","solver":"rigid","fixed":true},{"feature":"sit-stand-desk-1","solver":"rigid","fixed":true},{"feature":"laptop-1","solver":"rigid","fixed":true},{"feature":"sit-stand-desk-2","solver":"rigid","fixed":true},{"feature":"display-5","solver":"rigid","fixed":true},{"feature":"laptop-2","solver":"rigid","fixed":true},{"feature":"sit-stand-desk-3","solver":"rigid","fixed":true},{"feature":"laptop-3","solver":"rigid","fixed":true},{"feature":"cell-glass-1","solver":"rigid","fixed":true},{"feature":"cell-glass-2","solver":"rigid","fixed":true},{"feature":"cell-glass-3","solver":"rigid","fixed":true},{"feature":"cell-frame-1","solver":"rigid","fixed":true},{"feature":"cell-frame-2","solver":"rigid","fixed":true},{"feature":"bench-1","solver":"rigid","fixed":true},{"feature":"box-1","solver":"rigid","fixed":true},{"feature":"box-2","solver":"rigid","fixed":true},{"feature":"sit-stand-desk-4","solver":"rigid","fixed":true},{"feature":"3d-printer-1","solver":"rigid","fixed":true},{"feature":"3d-printer-2","solver":"rigid","fixed":true},{"feature":"ping-pong-table-1","solver":"rigid","fixed":true},{"feature":"phone-booth-1","solver":"rigid","fixed":true},{"feature":"sofa-1","solver":"rigid","fixed":true},{"feature":"coffee-table-1","solver":"rigid","fixed":true},{"feature":"plant-1","solver":"rigid","fixed":true},{"feature":"plant-2","solver":"rigid","fixed":true},{"feature":"plant-3","solver":"rigid","fixed":true},{"feature":"plant-4","solver":"rigid","fixed":true},{"feature":"plant-5","solver":"rigid","fixed":true},{"feature":"pendant-1","solver":"rigid","fixed":true},{"feature":"pendant-2","solver":"rigid","fixed":true},{"feature":"pendant-3","solver":"rigid","fixed":true},{"feature":"light-1","solver":"rigid","fixed":true},{"feature":"light-2","solver":"rigid","fixed":true},{"feature":"light-3","solver":"rigid","fixed":true},{"feature":"light-4","solver":"rigid","fixed":true},{"feature":"light-5","solver":"rigid","fixed":true},{"feature":"light-6","solver":"rigid","fixed":true},{"feature":"light-7","solver":"rigid","fixed":true},{"feature":"light-8","solver":"rigid","fixed":true},{"feature":"chair-2","solver":"rigid","fixed":true},{"feature":"chair-6","solver":"rigid","fixed":true},{"feature":"chair-7","solver":"rigid","fixed":true},{"feature":"chair-9","solver":"rigid","fixed":true},{"feature":"chair-1","solver":"rigid","mass":12},{"feature":"chair-3","solver":"rigid","mass":12},{"feature":"chair-4","solver":"rigid","mass":12},{"feature":"chair-5","solver":"rigid","mass":12},{"feature":"chair-8","solver":"rigid","mass":12},{"feature":"lounge-chair-1","solver":"rigid","mass":15}] }} />
    <box id="floor-1" name="floor" center={[0, 0, -100]} size={[16300, 11300, 200]} operation="new" />
    <box id="ceiling-1" name="ceiling" center={[0, 0, 3060]} size={[16300, 11300, 120]} operation="new" />
    <box id="wall-front-1" name="front wall" center={[0, -5575, 1500]} size={[16300, 150, 3000]} operation="new" />
    <box id="wall-left-1" name="left wall" center={[-8075, 0, 1500]} size={[150, 11000, 3000]} operation="new" />
    <box id="wall-back-1" name="back wall pier 1" center={[-7317, 5575, 1500]} size={[1367, 150, 3000]} operation="new" />
    <box id="wall-back-2" name="back wall under window 1" center={[-5333, 5575, 150]} size={[2600, 150, 300]} operation="new" />
    <box id="wall-back-3" name="back wall over window 1" center={[-5333, 5575, 2850]} size={[2600, 150, 300]} operation="new" />
    <box id="window-glass-1" name="back window 1 glass" center={[-5333, 5575, 1500]} size={[2600, 8, 2400]} operation="new" />
    <box id="window-frame-1" name="back window 1 frame sill" center={[-5333, 5575, 325]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-2" name="back window 1 frame head" center={[-5333, 5575, 2675]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-3" name="back window 1 frame left jamb" center={[-6608, 5575, 1500]} size={[50, 130, 2400]} operation="new" />
    <box id="window-frame-4" name="back window 1 frame right jamb" center={[-4058, 5575, 1500]} size={[50, 130, 2400]} operation="new" />
    <box id="window-frame-5" name="back window 1 frame mullion" center={[-5333, 5575, 1500]} size={[50, 130, 2400]} operation="new" />
    <box id="wall-back-4" name="back wall pier 2" center={[-2667, 5575, 1500]} size={[2733, 150, 3000]} operation="new" />
    <box id="wall-back-5" name="back wall under window 2" center={[0, 5575, 150]} size={[2600, 150, 300]} operation="new" />
    <box id="wall-back-6" name="back wall over window 2" center={[0, 5575, 2850]} size={[2600, 150, 300]} operation="new" />
    <box id="window-glass-2" name="back window 2 glass" center={[0, 5575, 1500]} size={[2600, 8, 2400]} operation="new" />
    <box id="window-frame-6" name="back window 2 frame sill" center={[0, 5575, 325]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-7" name="back window 2 frame head" center={[0, 5575, 2675]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-8" name="back window 2 frame left jamb" center={[-1275, 5575, 1500]} size={[50, 130, 2400]} operation="new" />
    <box id="window-frame-9" name="back window 2 frame right jamb" center={[1275, 5575, 1500]} size={[50, 130, 2400]} operation="new" />
    <box id="window-frame-10" name="back window 2 frame mullion" center={[0, 5575, 1500]} size={[50, 130, 2400]} operation="new" />
    <box id="wall-back-7" name="back wall pier 3" center={[2667, 5575, 1500]} size={[2733, 150, 3000]} operation="new" />
    <box id="wall-back-8" name="back wall under window 3" center={[5333, 5575, 150]} size={[2600, 150, 300]} operation="new" />
    <box id="wall-back-9" name="back wall over window 3" center={[5333, 5575, 2850]} size={[2600, 150, 300]} operation="new" />
    <box id="window-glass-3" name="back window 3 glass" center={[5333, 5575, 1500]} size={[2600, 8, 2400]} operation="new" />
    <box id="window-frame-11" name="back window 3 frame sill" center={[5333, 5575, 325]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-12" name="back window 3 frame head" center={[5333, 5575, 2675]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-13" name="back window 3 frame left jamb" center={[4058, 5575, 1500]} size={[50, 130, 2400]} operation="new" />
    <box id="window-frame-14" name="back window 3 frame right jamb" center={[6608, 5575, 1500]} size={[50, 130, 2400]} operation="new" />
    <box id="window-frame-15" name="back window 3 frame mullion" center={[5333, 5575, 1500]} size={[50, 130, 2400]} operation="new" />
    <box id="wall-back-10" name="back wall pier 4" center={[7317, 5575, 1500]} size={[1367, 150, 3000]} operation="new" />
    <box id="wall-right-1" name="right wall pier 1" center={[8075, -5233, 1500]} size={[150, 533, 3000]} operation="new" />
    <box id="wall-right-2" name="right wall under window 1" center={[8075, -3667, 150]} size={[150, 2600, 300]} operation="new" />
    <box id="wall-right-3" name="right wall over window 1" center={[8075, -3667, 2850]} size={[150, 2600, 300]} operation="new" />
    <box id="window-glass-4" name="right window 1 glass" center={[8075, -3667, 1500]} size={[8, 2600, 2400]} operation="new" />
    <box id="window-frame-16" name="right window 1 frame sill" center={[8075, -3667, 325]} size={[130, 2600, 50]} operation="new" />
    <box id="window-frame-17" name="right window 1 frame head" center={[8075, -3667, 2675]} size={[130, 2600, 50]} operation="new" />
    <box id="window-frame-18" name="right window 1 frame left jamb" center={[8075, -4942, 1500]} size={[130, 50, 2400]} operation="new" />
    <box id="window-frame-19" name="right window 1 frame right jamb" center={[8075, -2392, 1500]} size={[130, 50, 2400]} operation="new" />
    <box id="window-frame-20" name="right window 1 frame mullion" center={[8075, -3667, 1500]} size={[130, 50, 2400]} operation="new" />
    <box id="wall-right-4" name="right wall pier 2" center={[8075, -1833, 1500]} size={[150, 1067, 3000]} operation="new" />
    <box id="wall-right-5" name="right wall under window 2" center={[8075, 0, 150]} size={[150, 2600, 300]} operation="new" />
    <box id="wall-right-6" name="right wall over window 2" center={[8075, 0, 2850]} size={[150, 2600, 300]} operation="new" />
    <box id="window-glass-5" name="right window 2 glass" center={[8075, 0, 1500]} size={[8, 2600, 2400]} operation="new" />
    <box id="window-frame-21" name="right window 2 frame sill" center={[8075, 0, 325]} size={[130, 2600, 50]} operation="new" />
    <box id="window-frame-22" name="right window 2 frame head" center={[8075, 0, 2675]} size={[130, 2600, 50]} operation="new" />
    <box id="window-frame-23" name="right window 2 frame left jamb" center={[8075, -1275, 1500]} size={[130, 50, 2400]} operation="new" />
    <box id="window-frame-24" name="right window 2 frame right jamb" center={[8075, 1275, 1500]} size={[130, 50, 2400]} operation="new" />
    <box id="window-frame-25" name="right window 2 frame mullion" center={[8075, 0, 1500]} size={[130, 50, 2400]} operation="new" />
    <box id="wall-right-7" name="right wall pier 3" center={[8075, 1833, 1500]} size={[150, 1067, 3000]} operation="new" />
    <box id="wall-right-8" name="right wall under window 3" center={[8075, 3667, 150]} size={[150, 2600, 300]} operation="new" />
    <box id="wall-right-9" name="right wall over window 3" center={[8075, 3667, 2850]} size={[150, 2600, 300]} operation="new" />
    <box id="window-glass-6" name="right window 3 glass" center={[8075, 3667, 1500]} size={[8, 2600, 2400]} operation="new" />
    <box id="window-frame-26" name="right window 3 frame sill" center={[8075, 3667, 325]} size={[130, 2600, 50]} operation="new" />
    <box id="window-frame-27" name="right window 3 frame head" center={[8075, 3667, 2675]} size={[130, 2600, 50]} operation="new" />
    <box id="window-frame-28" name="right window 3 frame left jamb" center={[8075, 2392, 1500]} size={[130, 50, 2400]} operation="new" />
    <box id="window-frame-29" name="right window 3 frame right jamb" center={[8075, 4942, 1500]} size={[130, 50, 2400]} operation="new" />
    <box id="window-frame-30" name="right window 3 frame mullion" center={[8075, 3667, 1500]} size={[130, 50, 2400]} operation="new" />
    <box id="wall-right-10" name="right wall pier 4" center={[8075, 5233, 1500]} size={[150, 533, 3000]} operation="new" />
    <box id="cell-glass-1" name="robot cell glass west" center={[3200, 3900, 1100]} size={[12, 3200, 2200]} operation="new" />
    <box id="cell-glass-2" name="robot cell glass south" center={[5000, 2300, 1100]} size={[3600, 12, 2200]} operation="new" />
    <box id="cell-glass-3" name="robot cell glass east" center={[6800, 3900, 1100]} size={[12, 3200, 2200]} operation="new" />
    <box id="cell-frame-1" name="robot cell post south-west" center={[3200, 2300, 1100]} size={[50, 50, 2200]} operation="new" />
    <box id="cell-frame-2" name="robot cell post south-east" center={[6800, 2300, 1100]} size={[50, 50, 2200]} operation="new" />
    <externalPart id="display-1" name="wall display 1" fileName="cloud://home/user-commandagi/assets/objaverse/000-005/cd21f86503e54e4cb4d66c5900775e01.glb" importer="glb" placement={{ position: [-7184.338, -4108.31, 900], quaternion: [0.5, 0.5, 0.5, 0.5], scale: 0.022663 }} operation="new" />
    <externalPart id="display-2" name="wall display 2" fileName="cloud://home/user-commandagi/assets/objaverse/000-005/cd21f86503e54e4cb4d66c5900775e01.glb" importer="glb" placement={{ position: [-7184.338, -1808.31, 900], quaternion: [0.5, 0.5, 0.5, 0.5], scale: 0.022663 }} operation="new" />
    <externalPart id="display-3" name="wall display 3" fileName="cloud://home/user-commandagi/assets/objaverse/000-005/cd21f86503e54e4cb4d66c5900775e01.glb" importer="glb" placement={{ position: [-7184.338, 491.69, 900], quaternion: [0.5, 0.5, 0.5, 0.5], scale: 0.022663 }} operation="new" />
    <externalPart id="table-1" name="long table west" fileName="cloud://home/user-commandagi/assets/objaverse/000-005/b889f144468c4520bdd634dfacb10f2b.glb" importer="glb" placement={{ position: [-3700, -3000, 0.387], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.0099792 }} operation="new" />
    <externalPart id="table-2" name="long table east" fileName="cloud://home/user-commandagi/assets/objaverse/000-005/b889f144468c4520bdd634dfacb10f2b.glb" importer="glb" placement={{ position: [-1600, -3000, 0.387], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.0099792 }} operation="new" />
    <externalPart id="chair-1" name="long table chair S1" fileName="cloud://home/user-commandagi/assets/objaverse/000-003/579123393aa14ceaac73d4f8b63c2d72.glb" importer="glb" placement={{ position: [-3690.613, -4024.011, 30.405], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.092388 }} operation="new" />
    <externalPart id="chair-2" name="long table stool N1" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_stool_02/1k/metal_stool_02_1k.gltf" importer="gltf" placement={{ position: [-3700.05, -1948.65, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.99978 }} operation="new" />
    <externalPart id="chair-3" name="long table chair S2" fileName="cloud://home/user-commandagi/assets/objaverse/000-003/579123393aa14ceaac73d4f8b63c2d72.glb" importer="glb" placement={{ position: [-2490.613, -4024.011, 30.405], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.092388 }} operation="new" />
    <externalPart id="chair-4" name="long table chair N2" fileName="cloud://home/user-commandagi/assets/objaverse/000-003/579123393aa14ceaac73d4f8b63c2d72.glb" importer="glb" placement={{ position: [-2509.387, -1975.989, 30.405], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.092388 }} operation="new" />
    <externalPart id="chair-5" name="long table chair S3" fileName="cloud://home/user-commandagi/assets/objaverse/000-003/579123393aa14ceaac73d4f8b63c2d72.glb" importer="glb" placement={{ position: [-1290.613, -4024.011, 30.405], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.092388 }} operation="new" />
    <externalPart id="chair-6" name="long table stool N3" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_stool_02/1k/metal_stool_02_1k.gltf" importer="gltf" placement={{ position: [-1300.05, -1948.65, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.99978 }} operation="new" />
    <externalPart id="laptop-on-the-long-table-1" name="laptop on the long table" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/f6e075923dd149858606a756e5961bc8.glb" importer="glb" placement={{ position: [-3000, -3297.456, 744.624], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.16 }} operation="new" />
    <externalPart id="sit-stand-desk-1" name="sit-stand desk 1" fileName="cloud://home/user-commandagi/assets/objaverse/000-047/b7341ee22ddd43efaef9ad3016a224f3.glb" importer="glb" placement={{ position: [-3689.811, 3310.184, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.029971 }} operation="new" />
    <externalPart id="laptop-1" name="laptop 1" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/f6e075923dd149858606a756e5961bc8.glb" importer="glb" placement={{ position: [-3380, 2782.465, 744.48], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.155 }} operation="new" />
    <externalPart id="chair-7" name="desk stool 1" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_stool_02/1k/metal_stool_02_1k.gltf" importer="gltf" placement={{ position: [-4000.05, 2051.35, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.99978 }} operation="new" />
    <externalPart id="sit-stand-desk-2" name="sit-stand desk 2" fileName="cloud://home/user-commandagi/assets/objaverse/000-047/b7341ee22ddd43efaef9ad3016a224f3.glb" importer="glb" placement={{ position: [-1189.811, 3310.184, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.029971 }} operation="new" />
    <externalPart id="display-5" name="ultrawide display 2" fileName="cloud://home/user-commandagi/assets/objaverse/000-093/ab5892c357da4e538a020a2fdcff0f7b.glb" importer="glb" placement={{ position: [-1493.123, 2868.849, 990.859], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.00095445 }} operation="new" />
    <externalPart id="laptop-2" name="laptop 2" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/f6e075923dd149858606a756e5961bc8.glb" importer="glb" placement={{ position: [-880, 2782.465, 744.48], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.155 }} operation="new" />
    <externalPart id="chair-8" name="desk chair 2" fileName="cloud://home/user-commandagi/assets/objaverse/000-003/579123393aa14ceaac73d4f8b63c2d72.glb" importer="glb" placement={{ position: [-1490.613, 2075.989, 30.405], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.092388 }} operation="new" />
    <externalPart id="sit-stand-desk-3" name="sit-stand desk 3" fileName="cloud://home/user-commandagi/assets/objaverse/000-047/b7341ee22ddd43efaef9ad3016a224f3.glb" importer="glb" placement={{ position: [1310.189, 3310.184, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.029971 }} operation="new" />
    <externalPart id="laptop-3" name="laptop 3" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/f6e075923dd149858606a756e5961bc8.glb" importer="glb" placement={{ position: [1620, 2782.465, 744.48], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.155 }} operation="new" />
    <externalPart id="chair-9" name="desk stool 3" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_stool_02/1k/metal_stool_02_1k.gltf" importer="gltf" placement={{ position: [999.95, 2051.35, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.99978 }} operation="new" />
    <externalPart id="bench-1" name="robot bench" fileName="cloud://home/user-commandagi/assets/polyhaven/models/painted_wooden_table/1k/painted_wooden_table_1k.gltf" importer="gltf" placement={{ position: [5000.5, 3897.3, 0.5], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="box-1" name="parts box west" fileName="cloud://home/user-commandagi/assets/polyhaven/models/cardboard_box_01/1k/cardboard_box_01_1k.gltf" importer="gltf" placement={{ position: [4099, 3732.85, 958.8], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="box-2" name="parts box east" fileName="cloud://home/user-commandagi/assets/polyhaven/models/cardboard_box_01/1k/cardboard_box_01_1k.gltf" importer="gltf" placement={{ position: [5899, 3732.85, 958.8], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="sit-stand-desk-4" name="maker bench" fileName="cloud://home/user-commandagi/assets/objaverse/000-047/b7341ee22ddd43efaef9ad3016a224f3.glb" importer="glb" placement={{ position: [189.811, -5460.184, 0], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.029971 }} operation="new" />
    <externalPart id="3d-printer-1" name="3d printer 1" fileName="cloud://home/user-commandagi/assets/objaverse/000-136/5e1465909b9e4b5e8d62fa9f93627efe.glb" importer="glb" placement={{ position: [250, -5058.683, 740], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.0083333 }} operation="new" />
    <externalPart id="3d-printer-2" name="3d printer 2" fileName="cloud://home/user-commandagi/assets/objaverse/000-136/5e1465909b9e4b5e8d62fa9f93627efe.glb" importer="glb" placement={{ position: [950, -5058.683, 740], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.0083333 }} operation="new" />
    <externalPart id="ping-pong-table-1" name="ping-pong table" fileName="cloud://home/user-commandagi/assets/objaverse/000-036/6c8a173604bd4a5eaee830d78df92ce3.glb" importer="glb" placement={{ position: [5832.378, -4787.297, 0], quaternion: [0.5, 0.5, 0.5, 0.5], scale: 0.025351 }} operation="new" />
    <externalPart id="phone-booth-1" name="phone booth" fileName="cloud://home/user-commandagi/assets/objaverse/000-142/6d3ed621ac0c4b16bcc3a9799adde3d5.glb" importer="glb" placement={{ position: [6900, -1500, 0], quaternion: [0.5, 0.5, 0.5, 0.5], scale: 0.0090535 }} operation="new" />
    <externalPart id="sofa-1" name="lounge sofa" fileName="cloud://home/user-commandagi/assets/polyhaven/models/sofa_02/1k/sofa_02_1k.gltf" importer="gltf" placement={{ position: [2899.7, -4818.8, -0.2], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="lounge-chair-1" name="lounge chair" fileName="cloud://home/user-commandagi/assets/polyhaven/models/mid_century_lounge_chair/1k/mid_century_lounge_chair_1k.gltf" importer="gltf" placement={{ position: [1757.374, -3533.125, 0], quaternion: [0.6123724, 0.3535534, 0.3535534, 0.6123724], scale: 1 }} operation="new" />
    <externalPart id="coffee-table-1" name="lounge coffee table" fileName="cloud://home/user-commandagi/assets/polyhaven/models/modern_coffee_table_01/1k/modern_coffee_table_01_1k.gltf" importer="gltf" placement={{ position: [2800, -3499.75, 0.1], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="plant-1" name="tall plant by the front right corner" fileName="cloud://home/user-commandagi/assets/polyhaven/models/potted_plant_01/1k/potted_plant_01_1k.gltf" importer="gltf" placement={{ position: [7544.7, -4946.9, 13.7], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="plant-2" name="tall plant by the back left corner" fileName="cloud://home/user-commandagi/assets/polyhaven/models/potted_plant_01/1k/potted_plant_01_1k.gltf" importer="gltf" placement={{ position: [-7355.3, 4753.1, 13.7], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="plant-3" name="tall plant by the robot cell" fileName="cloud://home/user-commandagi/assets/polyhaven/models/potted_plant_01/1k/potted_plant_01_1k.gltf" importer="gltf" placement={{ position: [2344.7, 4753.1, 13.7], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="plant-4" name="tall plant by the front left corner" fileName="cloud://home/user-commandagi/assets/polyhaven/models/potted_plant_01/1k/potted_plant_01_1k.gltf" importer="gltf" placement={{ position: [-5555.3, -4946.9, 13.7], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="plant-5" name="tall plant by the maker bench" fileName="cloud://home/user-commandagi/assets/polyhaven/models/potted_plant_01/1k/potted_plant_01_1k.gltf" importer="gltf" placement={{ position: [-1055.3, -5046.9, 13.7], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="pendant-1" name="pendant lamp 1" fileName="cloud://home/user-commandagi/assets/polyhaven/models/modern_ceiling_lamp_01/1k/modern_ceiling_lamp_01_1k.gltf" importer="gltf" placement={{ position: [-4000.05, 2901.5, 1826.9], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="pendant-2" name="pendant lamp 2" fileName="cloud://home/user-commandagi/assets/polyhaven/models/modern_ceiling_lamp_01/1k/modern_ceiling_lamp_01_1k.gltf" importer="gltf" placement={{ position: [-1500.05, 2901.5, 1826.9], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="pendant-3" name="pendant lamp 3" fileName="cloud://home/user-commandagi/assets/polyhaven/models/modern_ceiling_lamp_01/1k/modern_ceiling_lamp_01_1k.gltf" importer="gltf" placement={{ position: [999.95, 2901.5, 1826.9], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="light-1" name="led panel A1" fileName="cloud://home/user-commandagi/assets/objaverse/000-089/7af7578b05bf47b094b20f3118df133a.glb" importer="glb" placement={{ position: [-4928.251, -3614.78, 3001.591], quaternion: [0.7071068, 0, 0, -0.7071068], scale: 1.8709 }} operation="new" />
    <externalPart id="light-2" name="led panel A2" fileName="cloud://home/user-commandagi/assets/objaverse/000-089/7af7578b05bf47b094b20f3118df133a.glb" importer="glb" placement={{ position: [-1928.251, -3614.78, 3001.591], quaternion: [0.7071068, 0, 0, -0.7071068], scale: 1.8709 }} operation="new" />
    <externalPart id="light-3" name="led panel A3" fileName="cloud://home/user-commandagi/assets/objaverse/000-089/7af7578b05bf47b094b20f3118df133a.glb" importer="glb" placement={{ position: [1071.749, -3614.78, 3001.591], quaternion: [0.7071068, 0, 0, -0.7071068], scale: 1.8709 }} operation="new" />
    <externalPart id="light-4" name="led panel A4" fileName="cloud://home/user-commandagi/assets/objaverse/000-089/7af7578b05bf47b094b20f3118df133a.glb" importer="glb" placement={{ position: [4071.749, -3614.78, 3001.591], quaternion: [0.7071068, 0, 0, -0.7071068], scale: 1.8709 }} operation="new" />
    <externalPart id="light-5" name="led panel B1" fileName="cloud://home/user-commandagi/assets/objaverse/000-089/7af7578b05bf47b094b20f3118df133a.glb" importer="glb" placement={{ position: [-4928.251, -1514.78, 3001.591], quaternion: [0.7071068, 0, 0, -0.7071068], scale: 1.8709 }} operation="new" />
    <externalPart id="light-6" name="led panel B2" fileName="cloud://home/user-commandagi/assets/objaverse/000-089/7af7578b05bf47b094b20f3118df133a.glb" importer="glb" placement={{ position: [-1928.251, -1514.78, 3001.591], quaternion: [0.7071068, 0, 0, -0.7071068], scale: 1.8709 }} operation="new" />
    <externalPart id="light-7" name="led panel B3" fileName="cloud://home/user-commandagi/assets/objaverse/000-089/7af7578b05bf47b094b20f3118df133a.glb" importer="glb" placement={{ position: [1071.749, -1514.78, 3001.591], quaternion: [0.7071068, 0, 0, -0.7071068], scale: 1.8709 }} operation="new" />
    <externalPart id="light-8" name="led panel B4" fileName="cloud://home/user-commandagi/assets/objaverse/000-089/7af7578b05bf47b094b20f3118df133a.glb" importer="glb" placement={{ position: [4071.749, -1514.78, 3001.591], quaternion: [0.7071068, 0, 0, -0.7071068], scale: 1.8709 }} operation="new" />
    <unit id="arm" name="robot arm" device="cloud://home/user-commandagi/global/devices/universal-robots-ur5e/definition.tsx" position={[5000, 3900, 959]} rotation={0} />
    <unit id="ws-ana" name="Agent Desk West (Manufacturing ECO Agent)" device="cloud://home/user-commandagi/global/devices/generic-computer/definition.tsx" position={[-3700,-2600,740]} rotation={3.1416} channels={[{ id: "computer", config: { platform: "ubuntu", template: "agent-desktop", starts_with: "code" } }]} />
    <unit id="ws-ben" name="Agent Desk East (ERP & Plant Dispatch)" device="cloud://home/user-commandagi/global/devices/generic-computer/definition.tsx" position={[-1300,-2600,740]} rotation={3.1416} channels={[{ id: "computer", config: { platform: "macos", template: "agent-desktop", starts_with: "browser" } }]} />
    <unit id="ws-cleo" name="Sit-Stand 1 (Robotics & Fleet Ops)" device="cloud://home/user-commandagi/global/devices/generic-computer/definition.tsx" position={[-4000,2700,740]} rotation={0} channels={[{ id: "computer", config: { platform: "ubuntu", template: "agent-desktop", starts_with: "terminal" } }]} />
    <unit id="ws-dev" name="Sit-Stand 3 (Executive Intervention Twin)" device="cloud://home/user-commandagi/global/devices/generic-computer/definition.tsx" position={[1000,2700,740]} rotation={0} channels={[{ id: "computer", config: { platform: "windows", template: "agent-desktop", starts_with: "office" } }]} />
    <body id="floor-1" name="floor" engineering={{ material: "OAK-WHITE" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/herringbone_parquet/1k/textures/herringbone_parquet_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/herringbone_parquet/1k/textures/herringbone_parquet_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/herringbone_parquet/1k/textures/herringbone_parquet_arm_1k.jpg", "ao":"cloud://home/user-commandagi/assets/polyhaven/textures/herringbone_parquet/1k/textures/herringbone_parquet_arm_1k.jpg", "size":[1600, 1600]}}} />
    <body id="ceiling-1" name="ceiling" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f7f7f6", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/white_plaster_02/1k/textures/white_plaster_02_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/white_plaster_02/1k/textures/white_plaster_02_rough_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-front-1" name="front wall" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f5f4f1", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-left-1" name="left wall" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f5f4f1", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-back-1" name="back wall pier 1" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f5f4f1", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-back-2" name="back wall under window 1" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f5f4f1", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-back-3" name="back wall over window 1" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f5f4f1", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="window-glass-1" name="back window 1 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-1" name="back window 1 frame sill" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-2" name="back window 1 frame head" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-3" name="back window 1 frame left jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-4" name="back window 1 frame right jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-5" name="back window 1 frame mullion" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="wall-back-4" name="back wall pier 2" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f5f4f1", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-back-5" name="back wall under window 2" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f5f4f1", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-back-6" name="back wall over window 2" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f5f4f1", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="window-glass-2" name="back window 2 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-6" name="back window 2 frame sill" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-7" name="back window 2 frame head" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-8" name="back window 2 frame left jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-9" name="back window 2 frame right jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-10" name="back window 2 frame mullion" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="wall-back-7" name="back wall pier 3" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f5f4f1", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-back-8" name="back wall under window 3" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f5f4f1", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-back-9" name="back wall over window 3" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f5f4f1", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="window-glass-3" name="back window 3 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-11" name="back window 3 frame sill" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-12" name="back window 3 frame head" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-13" name="back window 3 frame left jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-14" name="back window 3 frame right jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-15" name="back window 3 frame mullion" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="wall-back-10" name="back wall pier 4" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f5f4f1", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-right-1" name="right wall pier 1" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f5f4f1", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-right-2" name="right wall under window 1" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f5f4f1", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-right-3" name="right wall over window 1" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f5f4f1", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="window-glass-4" name="right window 1 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-16" name="right window 1 frame sill" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-17" name="right window 1 frame head" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-18" name="right window 1 frame left jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-19" name="right window 1 frame right jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-20" name="right window 1 frame mullion" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="wall-right-4" name="right wall pier 2" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f5f4f1", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-right-5" name="right wall under window 2" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f5f4f1", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-right-6" name="right wall over window 2" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f5f4f1", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="window-glass-5" name="right window 2 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-21" name="right window 2 frame sill" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-22" name="right window 2 frame head" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-23" name="right window 2 frame left jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-24" name="right window 2 frame right jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-25" name="right window 2 frame mullion" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="wall-right-7" name="right wall pier 3" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f5f4f1", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-right-8" name="right wall under window 3" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f5f4f1", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-right-9" name="right wall over window 3" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f5f4f1", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="window-glass-6" name="right window 3 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-26" name="right window 3 frame sill" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-27" name="right window 3 frame head" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-28" name="right window 3 frame left jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-29" name="right window 3 frame right jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-30" name="right window 3 frame mullion" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="wall-right-10" name="right wall pier 4" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f5f4f1", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="table-1" name="long table west" engineering={{ material: "OAK-WHITE" }} />
    <body id="table-2" name="long table east" engineering={{ material: "OAK-WHITE" }} />
    <body id="chair-1" name="long table chair S1" engineering={{ material: "NYLON-6-6" }} />
    <body id="chair-2" name="long table stool N1" engineering={{ material: "NYLON-6-6" }} />
    <body id="chair-3" name="long table chair S2" engineering={{ material: "NYLON-6-6" }} />
    <body id="chair-4" name="long table chair N2" engineering={{ material: "NYLON-6-6" }} />
    <body id="chair-5" name="long table chair S3" engineering={{ material: "NYLON-6-6" }} />
    <body id="chair-6" name="long table stool N3" engineering={{ material: "NYLON-6-6" }} />
    <body id="sit-stand-desk-1" name="sit-stand desk 1" engineering={{ material: "OAK-WHITE" }} />
    <body id="chair-7" name="desk stool 1" engineering={{ material: "NYLON-6-6" }} />
    <body id="sit-stand-desk-2" name="sit-stand desk 2" engineering={{ material: "OAK-WHITE" }} />
    <body id="chair-8" name="desk chair 2" engineering={{ material: "NYLON-6-6" }} />
    <body id="sit-stand-desk-3" name="sit-stand desk 3" engineering={{ material: "OAK-WHITE" }} />
    <body id="chair-9" name="desk stool 3" engineering={{ material: "NYLON-6-6" }} />
    <body id="cell-glass-1" name="robot cell glass west" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":10}} />
    <body id="cell-glass-2" name="robot cell glass south" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":10}} />
    <body id="cell-glass-3" name="robot cell glass east" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":10}} />
    <body id="cell-frame-1" name="robot cell post south-west" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="cell-frame-2" name="robot cell post south-east" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="bench-1" name="robot bench" engineering={{ material: "OAK-WHITE" }} />
    <body id="sit-stand-desk-4" name="maker bench" engineering={{ material: "OAK-WHITE" }} />
  </part>
);
