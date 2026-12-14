// office-2010s: An office of the 2010s. A design in code; its runs are simulated.
// The room is box features whose bodies say what they are made of (engineering.material: a grade of the materials
// tables, global/materials/building.csv, from which the simulation takes density and friction) and how they look
// (material.maps: Poly Haven's CC0 texture sets, read by address). Everything in it is a model placed from the Library
// by address; nothing is drawn from primitives but the room's own slabs, the glass and the window frames. Each model
// stands on what holds it at the height measured from that model's mesh.
// It opens on a camera at eye height, from the right end of the main aisle, past the ping-pong table to the long shared tables: eye [7200, -800, 1600] mm, looking at [-2500, -2600, 900].
//
// People (8): human avatars (cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx) dressed for the
// decade, each run by its humanoid routine (a policy of the scene, docs/formats.md § a person in the scene); the
// scene agent Guide may take fay over.
//   ana: works at seat 2 (a bench seat at shared table 1): sits on its stool, types, stands and walks off and back
//   ben: works at seat 4 (a bench seat at shared table 1): sits on its stool, types, stands and walks off and back
//   cleo: works at seat 10 (a bench seat at shared table 3): sits on its stool, types, stands and walks off and back
//   dev: works at seat 12 (a bench seat at shared table 3): sits on its stool, types, stands and walks off and back
//   eli: walks the main aisle and back
//   fay: goes to the coffee cart and back
//   gus: stands and talks with hana
//   hana: stands and talks with gus
// A seat sat on is the Library's metal stool (metal_stool_02), fixed: a chair on castors threw who sat on it, and a
// padded block (an ottoman) pushed the shins of whoever turned on it.
//
// The seats an avatar can take (its pelvis over the point, facing the angle, 0° = +x, 90° = +y):
//   seat  1: [-5260, 1150, 460] mm, facing 90°: a bench seat at shared table 1
//   seat  2: [-5260, 3250, 460] mm, facing -90°: a bench seat at shared table 1
//   seat  3: [-4140, 1150, 460] mm, facing 90°: a bench seat at shared table 1
//   seat  4: [-4140, 3250, 460] mm, facing -90°: a bench seat at shared table 1
//   seat  5: [-5260, -4250, 460] mm, facing 90°: a bench seat at shared table 2
//   seat  6: [-5260, -2150, 460] mm, facing -90°: a bench seat at shared table 2
//   seat  7: [-4140, -4250, 460] mm, facing 90°: a bench seat at shared table 2
//   seat  8: [-4140, -2150, 460] mm, facing -90°: a bench seat at shared table 2
//   seat  9: [-760, -4250, 460] mm, facing 90°: a bench seat at shared table 3
//   seat 10: [-760, -2150, 460] mm, facing -90°: a bench seat at shared table 3
//   seat 11: [360, -4250, 460] mm, facing 90°: a bench seat at shared table 3
//   seat 12: [360, -2150, 460] mm, facing -90°: a bench seat at shared table 3
//   seat 13: [-2000, 4500, 420] mm, facing 110°: a lounge armchair
//   seat 14: [-400, 4500, 420] mm, facing 70°: a lounge armchair
//   seat 15: [4400, 3300, 760] mm, facing 90°: a bar stool at the kitchen island
//   seat 16: [5200, 3300, 760] mm, facing 90°: a bar stool at the kitchen island
//   seat 17: [6000, 3300, 760] mm, facing 90°: a bar stool at the kitchen island
// Walking aisles, clear of furniture:
//   the main aisle between the benches and the lounge, x = -7500 to 7500, y = -1100 to 0
//   between the two benches, x = -2700 to -1700
//   the kitchen, x = 3000 to 7500, y = 2500 to 3500
//
// Models (each placed by its address; a CC BY 4.0 model credits its author):
//   assets/objaverse/000-005/b889f144468c4520bdd634dfacb10f2b.glb: "Slab Conference Table" by biserborislawow, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/b889f144468c4520bdd634dfacb10f2b
//   assets/objaverse/000-001/2ae2dab21f3c4b60b66a196e252fe036.glb: "iMac" by Michele, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/2ae2dab21f3c4b60b66a196e252fe036
//   assets/objaverse/000-003/579123393aa14ceaac73d4f8b63c2d72.glb: "Office Chair" by martn00, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/579123393aa14ceaac73d4f8b63c2d72
//   assets/objaverse/000-001/f6e075923dd149858606a756e5961bc8.glb: "Space Gray Laptop" by Kaminton, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/f6e075923dd149858606a756e5961bc8
//   assets/objaverse/000-130/e3600e525d444209bc69b32de44c6bb8.glb: "Ping Pong Table" by MH, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/e3600e525d444209bc69b32de44c6bb8
//   assets/objaverse/000-047/9b59c5bb20704c0b83853af05e7fff5c.glb: "Bean Bag Chair" by khanhnguyen1189, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/9b59c5bb20704c0b83853af05e7fff5c
//   assets/polyhaven/models/modern_arm_chair_01: "Modern Arm Chair 01" by Vibrant Nordic, CC0-1.0, https://polyhaven.com/a/modern_arm_chair_01
//   assets/polyhaven/models/coffee_table_round_01: "Coffee Table Round 01" by Ulan Cabanilla, CC0-1.0, https://polyhaven.com/a/coffee_table_round_01
//   assets/polyhaven/models/painted_wooden_table: "Painted Wooden Table" by Kirill Sannikov, CC0-1.0, https://polyhaven.com/a/painted_wooden_table
//   assets/polyhaven/models/bar_chair_round_01: "Bar Chair Round 01" by Dairon Sanchez, CC0-1.0, https://polyhaven.com/a/bar_chair_round_01
//   assets/polyhaven/models/CoffeeCart_01: "Coffee Cart 01" by Joe Seabuhr, CC0-1.0, https://polyhaven.com/a/CoffeeCart_01
//   assets/polyhaven/models/potted_plant_01: "Potted Plant 01" by Rico Cilliers, CC0-1.0, https://polyhaven.com/a/potted_plant_01
//   assets/polyhaven/models/potted_plant_02: "Potted Plant 02" by Rico Cilliers, CC0-1.0, https://polyhaven.com/a/potted_plant_02
//   assets/polyhaven/models/hanging_industrial_lamp: "Hanging Industrial Lamp" by Kuutti Siitonen, CC0-1.0, https://polyhaven.com/a/hanging_industrial_lamp
//   assets/polyhaven/models/metal_stool_02: "Metal Stool 02" by Ulan Cabanilla, CC0-1.0, https://polyhaven.com/a/metal_stool_02
// Textures (each read by its address):
//   cloud://home/user-commandagi/assets/polyhaven/textures/smooth_concrete_floor: "Smooth Concrete Floor" by Dimitrios Savva, CC0-1.0, https://polyhaven.com/a/smooth_concrete_floor
//   cloud://home/user-commandagi/assets/polyhaven/textures/white_rough_plaster: "White Rough Plaster" by Rob Tuytel, CC0-1.0, https://polyhaven.com/a/white_rough_plaster
//   cloud://home/user-commandagi/assets/polyhaven/textures/concrete_floor_02: "Concrete Floor 02" by Rob Tuytel, CC0-1.0, https://polyhaven.com/a/concrete_floor_02
//   cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03: "Red Brick 03" by Rob Tuytel, CC0-1.0, https://polyhaven.com/a/red_brick_03
export default () => (
  <part name="An office of the 2010s">
    <slot name="description" value={"A 2010s start-up loft: polished concrete floor, an exposed red-brick wall and an exposed concrete ceiling with industrial pendant lamps, long shared tables with aluminium all-in-one computers and laptops, a ping-pong table, bean bags and a sofa corner, a kitchen island with bar stools and a coffee cart, and big potted plants."} />
    <slot name="view" value={{camera: {yaw: 0.1835, pitch: 0.0708, distance: 9890, target: [-2500, -2600, 900]}, quality: "realistic", cut_mm: 3250}} />
    <slot name="scene" value={{
    hz: 240, record_hz: 30, iterations: 16, gravity: [0, 0, -9.81], seed: 2010,
    parameters: {
      agent_assist: { value: 0, min: 0, max: 2, step: 0.1, label: "Computaco agent assistance (0 manual, 1 co-pilot, 2 multi-agent)" },
      meeting_hours: { value: 2.5, min: 0.5, max: 5, step: 0.25, unit: "h/day", label: "Daily synchronous meeting hours" },
      approval_layers: { value: 3, min: 1, max: 5, step: 1, label: "Organizational sign-off depth" },
      remote_share: { value: 0.2, min: 0, max: 1, step: 0.05, label: "Distributed / async work share" },
      erp_sync: { value: 0.65, min: 0, max: 1, step: 0.05, label: "Real-time Computaco ERP-to-factory dispatch" },
      era_digital: { value: 1.15, min: 0.2, max: 2, step: 0.05, label: "Era compute & communication substrate" },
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
      {id: "ana", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [-5.26, 4.15, 0], yaw: 1.5708, look: {body: "masculine", age_years: 27, ethnicity: {african: 0.6, caucasian: 0.4}, height_m: 1.74, weight: 0.5, hair_style: "crop", outfit: "crew_tee_jeans", footwear: "white_trainers", skin: [0.58, 0.4, 0.29], hair: [0.55, 0.38, 0.2], top: [0.2, 0.3, 0.24], bottom: [0.18, 0.26, 0.42], shoes: [0.92, 0.92, 0.9]}},
      {id: "ben", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [-4.14, 4.15, 0], yaw: 1.5708, look: {body: "feminine", age_years: 34, ethnicity: {african: 1}, height_m: 1.66, weight: 0.66, hair_style: "braid", outfit: "fitted_tee_jeans", footwear: "blue_trainers", skin: [0.3, 0.2, 0.15], hair: [0.3, 0.18, 0.1], top: [0.42, 0.18, 0.15], bottom: [0.26, 0.3, 0.38], shoes: [0.1, 0.1, 0.1]}},
      {id: "cleo", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [-0.76, -1.25, 0], yaw: 1.5708, look: {body: "masculine", age_years: 46, ethnicity: {asian: 1}, height_m: 1.71, weight: 0.38, hair_style: "short_swept", outfit: "shirt_jeans", footwear: "blue_trainers", skin: [0.86, 0.66, 0.53], hair: [0.78, 0.66, 0.45], top: [0.46, 0.47, 0.5], bottom: [0.12, 0.14, 0.2], shoes: [0.6, 0.4, 0.22]}},
      {id: "dev", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [0.36, -1.25, 0], yaw: 1.5708, look: {body: "feminine", age_years: 58, ethnicity: {african: 0.6, caucasian: 0.4}, height_m: 1.7, weight: 0.8, hair_style: "long", outfit: "sport_top_leggings", footwear: "black_shoes", skin: [0.42, 0.28, 0.2], hair: [0.1, 0.07, 0.05], top: [0.6, 0.16, 0.13], bottom: [0.18, 0.26, 0.42], shoes: [0.92, 0.92, 0.9]}},
      {id: "eli", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [-3, -0.55, 0], yaw: 0, look: {body: "masculine", age_years: 31, ethnicity: {asian: 1}, height_m: 1.74, weight: 0.5, hair_style: "crop", outfit: "jacket_jeans", footwear: "black_shoes", skin: [0.84, 0.63, 0.5], hair: [0.16, 0.11, 0.07], top: [0.1, 0.1, 0.11], bottom: [0.26, 0.3, 0.38], shoes: [0.1, 0.1, 0.1]}},
      {id: "fay", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [2.5, 1.8, 0], yaw: 0, look: {body: "feminine", age_years: 66, ethnicity: {asian: 0.5, caucasian: 0.5}, height_m: 1.66, weight: 0.5, hair_style: "bob_sleek", outfit: "blouse_skirt", footwear: "white_trainers", skin: [0.72, 0.52, 0.39], hair: [0.08, 0.06, 0.05], top: [0.2, 0.3, 0.24], bottom: [0.12, 0.14, 0.2], shoes: [0.6, 0.4, 0.22]}},
      {id: "gus", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [-2.6, 2, 0], yaw: 0, look: {body: "masculine", age_years: 41, ethnicity: {asian: 1}, height_m: 1.71, weight: 0.66, hair_style: "short_swept", outfit: "crew_tee_jeans", footwear: "white_trainers", skin: [0.92, 0.72, 0.6], hair: [0.62, 0.6, 0.57], top: [0.42, 0.18, 0.15], bottom: [0.18, 0.26, 0.42], shoes: [0.92, 0.92, 0.9]}},
      {id: "hana", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [-1.8, 2, 0], yaw: 3.1416, look: {body: "feminine", age_years: 52, ethnicity: {caucasian: 1}, height_m: 1.7, weight: 0.38, hair_style: "braid", outfit: "fitted_tee_jeans", footwear: "blue_trainers", skin: [0.96, 0.8, 0.69], hair: [0.55, 0.38, 0.2], top: [0.46, 0.47, 0.5], bottom: [0.26, 0.3, 0.38], shoes: [0.1, 0.1, 0.1]}},
    ],
    policies: [
      {id: "ana-day", kind: "humanoid", unit: "ana", repeat: true, routine: [{do: "walk", route: [[-5.26, 4.15]]}, {do: "sit", seat: [-5.26, 3.25, 0.47], facing: 1.5708}, {do: "turn", heading: -1.5708}, {do: "idle", activity: "type", seconds: 25, at: [-5.26, 2.75, 0.77]}, {do: "idle", activity: "look", seconds: 4}, {do: "turn", heading: 1.5708}, {do: "stand"}, {do: "walk", route: [[-6, 4.3]]}, {do: "idle", activity: "look", seconds: 4, wait: 1}]},
      {id: "ben-day", kind: "humanoid", unit: "ben", repeat: true, routine: [{do: "walk", route: [[-4.14, 4.15]]}, {do: "sit", seat: [-4.14, 3.25, 0.47], facing: 1.5708}, {do: "turn", heading: -1.5708}, {do: "idle", activity: "type", seconds: 25, at: [-4.14, 2.75, 0.77]}, {do: "idle", activity: "look", seconds: 4}, {do: "turn", heading: 1.5708}, {do: "stand"}, {do: "walk", route: [[-3.3, 4.3]]}, {do: "idle", activity: "look", seconds: 4, wait: 1}]},
      {id: "cleo-day", kind: "humanoid", unit: "cleo", repeat: true, routine: [{do: "walk", route: [[-0.76, -1.25]]}, {do: "sit", seat: [-0.76, -2.15, 0.47], facing: 1.5708}, {do: "turn", heading: -1.5708}, {do: "idle", activity: "type", seconds: 25, at: [-0.76, -2.65, 0.77]}, {do: "idle", activity: "look", seconds: 4}, {do: "turn", heading: 1.5708}, {do: "stand"}, {do: "walk", route: [[-0.76, -0.6]]}, {do: "idle", activity: "look", seconds: 4, wait: 1}]},
      {id: "dev-day", kind: "humanoid", unit: "dev", repeat: true, routine: [{do: "walk", route: [[0.36, -1.25]]}, {do: "sit", seat: [0.36, -2.15, 0.47], facing: 1.5708}, {do: "turn", heading: -1.5708}, {do: "idle", activity: "type", seconds: 25, at: [0.36, -2.65, 0.77]}, {do: "idle", activity: "look", seconds: 4}, {do: "turn", heading: 1.5708}, {do: "stand"}, {do: "walk", route: [[0.36, -0.6]]}, {do: "idle", activity: "look", seconds: 4, wait: 1}]},
      {id: "eli-day", kind: "humanoid", unit: "eli", repeat: true, routine: [{do: "walk", route: [[6.5, -0.55]]}, {do: "idle", activity: "look", seconds: 3}, {do: "walk", route: [[-3, -0.55]]}, {do: "idle", activity: "look", seconds: 3}]},
      {id: "fay-day", kind: "humanoid", unit: "fay", repeat: true, routine: [{do: "walk", route: [[6.45, 1.8]]}, {do: "turn", heading: 0}, {do: "idle", activity: "look", seconds: 8}, {do: "walk", route: [[2.5, 1.8]]}, {do: "idle", activity: "look", seconds: 5}]},
      {id: "gus-day", kind: "humanoid", unit: "gus", repeat: true, routine: [{do: "turn", heading: 0}, {do: "idle", activity: "talk", with: "hana", seconds: 30}]},
      {id: "hana-day", kind: "humanoid", unit: "hana", repeat: true, routine: [{do: "turn", heading: 3.1416}, {do: "idle", activity: "talk", with: "gus", seconds: 30}]},
    ],
    agents: [
      {id: "guide", units: ["fay"], label: "Guide", instructions: "You can take over fay,  a person in this office. Give goals that keep to its aisles: the main aisle between the benches and the lounge,  x = -7500 to 7500,  y = -1100 to 0; between the two benches,  x = -2700 to -1700; the kitchen,  x = 3000 to 7500,  y = 2500 to 3500. Read your state before and after each goal."},
    ],
  }} />
    <slot name="dynamics" value={{ bindings: [{"feature":"floor-*","solver":"rigid","fixed":true},{"feature":"ceiling-*","solver":"rigid","fixed":true},{"feature":"wall-*","solver":"rigid","fixed":true},{"feature":"window-*","solver":"rigid","fixed":true},{"feature":"bench-1","solver":"rigid","fixed":true},{"feature":"all-in-one-1","solver":"rigid","fixed":true},{"feature":"all-in-one-2","solver":"rigid","fixed":true},{"feature":"bench-2","solver":"rigid","fixed":true},{"feature":"all-in-one-3","solver":"rigid","fixed":true},{"feature":"laptop-3","solver":"rigid","fixed":true},{"feature":"all-in-one-4","solver":"rigid","fixed":true},{"feature":"laptop-4","solver":"rigid","fixed":true},{"feature":"bench-3","solver":"rigid","fixed":true},{"feature":"all-in-one-5","solver":"rigid","fixed":true},{"feature":"all-in-one-6","solver":"rigid","fixed":true},{"feature":"ping-pong-table-1","solver":"rigid","fixed":true},{"feature":"bean-bag-1","solver":"rigid","fixed":true},{"feature":"bean-bag-2","solver":"rigid","fixed":true},{"feature":"coffee-table-1","solver":"rigid","fixed":true},{"feature":"kitchen-island-1","solver":"rigid","fixed":true},{"feature":"coffee-cart-1","solver":"rigid","fixed":true},{"feature":"plant-1","solver":"rigid","fixed":true},{"feature":"plant-2","solver":"rigid","fixed":true},{"feature":"plant-3","solver":"rigid","fixed":true},{"feature":"pendant-1","solver":"rigid","fixed":true},{"feature":"pendant-2","solver":"rigid","fixed":true},{"feature":"pendant-3","solver":"rigid","fixed":true},{"feature":"pendant-4","solver":"rigid","fixed":true},{"feature":"pendant-5","solver":"rigid","fixed":true},{"feature":"pendant-6","solver":"rigid","fixed":true},{"feature":"pendant-7","solver":"rigid","fixed":true},{"feature":"chair-2","solver":"rigid","fixed":true},{"feature":"chair-4","solver":"rigid","fixed":true},{"feature":"chair-10","solver":"rigid","fixed":true},{"feature":"chair-12","solver":"rigid","fixed":true},{"feature":"chair-1","solver":"rigid","mass":12},{"feature":"chair-3","solver":"rigid","mass":12},{"feature":"chair-5","solver":"rigid","mass":12},{"feature":"chair-6","solver":"rigid","mass":12},{"feature":"chair-7","solver":"rigid","mass":12},{"feature":"chair-8","solver":"rigid","mass":12},{"feature":"chair-9","solver":"rigid","mass":12},{"feature":"chair-11","solver":"rigid","mass":12},{"feature":"armchair-1","solver":"rigid","mass":20},{"feature":"armchair-2","solver":"rigid","mass":20},{"feature":"bar-stool-1","solver":"rigid","mass":5},{"feature":"bar-stool-2","solver":"rigid","mass":5},{"feature":"bar-stool-3","solver":"rigid","mass":5}] }} />
    <box id="floor-1" name="floor" center={[0, 0, -100]} size={[16300, 11300, 200]} operation="new" />
    <box id="ceiling-1" name="ceiling" center={[0, 0, 3460]} size={[16300, 11300, 120]} operation="new" />
    <box id="wall-front-1" name="front wall" center={[0, -5575, 1700]} size={[16300, 150, 3400]} operation="new" />
    <box id="wall-left-1" name="left wall" center={[-8075, 0, 1700]} size={[150, 11000, 3400]} operation="new" />
    <box id="wall-back-1" name="back wall pier 1" center={[-7317, 5575, 1700]} size={[1367, 150, 3400]} operation="new" />
    <box id="wall-back-2" name="back wall under window 1" center={[-5333, 5575, 300]} size={[2600, 150, 600]} operation="new" />
    <box id="wall-back-3" name="back wall over window 1" center={[-5333, 5575, 3150]} size={[2600, 150, 500]} operation="new" />
    <box id="window-glass-1" name="back window 1 glass" center={[-5333, 5575, 1750]} size={[2600, 8, 2300]} operation="new" />
    <box id="window-frame-1" name="back window 1 frame sill" center={[-5333, 5575, 625]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-2" name="back window 1 frame head" center={[-5333, 5575, 2875]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-3" name="back window 1 frame left jamb" center={[-6608, 5575, 1750]} size={[50, 130, 2300]} operation="new" />
    <box id="window-frame-4" name="back window 1 frame right jamb" center={[-4058, 5575, 1750]} size={[50, 130, 2300]} operation="new" />
    <box id="window-frame-5" name="back window 1 frame mullion" center={[-5333, 5575, 1750]} size={[50, 130, 2300]} operation="new" />
    <box id="wall-back-4" name="back wall pier 2" center={[-2667, 5575, 1700]} size={[2733, 150, 3400]} operation="new" />
    <box id="wall-back-5" name="back wall under window 2" center={[0, 5575, 300]} size={[2600, 150, 600]} operation="new" />
    <box id="wall-back-6" name="back wall over window 2" center={[0, 5575, 3150]} size={[2600, 150, 500]} operation="new" />
    <box id="window-glass-2" name="back window 2 glass" center={[0, 5575, 1750]} size={[2600, 8, 2300]} operation="new" />
    <box id="window-frame-6" name="back window 2 frame sill" center={[0, 5575, 625]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-7" name="back window 2 frame head" center={[0, 5575, 2875]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-8" name="back window 2 frame left jamb" center={[-1275, 5575, 1750]} size={[50, 130, 2300]} operation="new" />
    <box id="window-frame-9" name="back window 2 frame right jamb" center={[1275, 5575, 1750]} size={[50, 130, 2300]} operation="new" />
    <box id="window-frame-10" name="back window 2 frame mullion" center={[0, 5575, 1750]} size={[50, 130, 2300]} operation="new" />
    <box id="wall-back-7" name="back wall pier 3" center={[2667, 5575, 1700]} size={[2733, 150, 3400]} operation="new" />
    <box id="wall-back-8" name="back wall under window 3" center={[5333, 5575, 300]} size={[2600, 150, 600]} operation="new" />
    <box id="wall-back-9" name="back wall over window 3" center={[5333, 5575, 3150]} size={[2600, 150, 500]} operation="new" />
    <box id="window-glass-3" name="back window 3 glass" center={[5333, 5575, 1750]} size={[2600, 8, 2300]} operation="new" />
    <box id="window-frame-11" name="back window 3 frame sill" center={[5333, 5575, 625]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-12" name="back window 3 frame head" center={[5333, 5575, 2875]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-13" name="back window 3 frame left jamb" center={[4058, 5575, 1750]} size={[50, 130, 2300]} operation="new" />
    <box id="window-frame-14" name="back window 3 frame right jamb" center={[6608, 5575, 1750]} size={[50, 130, 2300]} operation="new" />
    <box id="window-frame-15" name="back window 3 frame mullion" center={[5333, 5575, 1750]} size={[50, 130, 2300]} operation="new" />
    <box id="wall-back-10" name="back wall pier 4" center={[7317, 5575, 1700]} size={[1367, 150, 3400]} operation="new" />
    <box id="wall-right-1" name="right wall pier 1" center={[8075, -5233, 1700]} size={[150, 533, 3400]} operation="new" />
    <box id="wall-right-2" name="right wall under window 1" center={[8075, -3667, 300]} size={[150, 2600, 600]} operation="new" />
    <box id="wall-right-3" name="right wall over window 1" center={[8075, -3667, 3150]} size={[150, 2600, 500]} operation="new" />
    <box id="window-glass-4" name="right window 1 glass" center={[8075, -3667, 1750]} size={[8, 2600, 2300]} operation="new" />
    <box id="window-frame-16" name="right window 1 frame sill" center={[8075, -3667, 625]} size={[130, 2600, 50]} operation="new" />
    <box id="window-frame-17" name="right window 1 frame head" center={[8075, -3667, 2875]} size={[130, 2600, 50]} operation="new" />
    <box id="window-frame-18" name="right window 1 frame left jamb" center={[8075, -4942, 1750]} size={[130, 50, 2300]} operation="new" />
    <box id="window-frame-19" name="right window 1 frame right jamb" center={[8075, -2392, 1750]} size={[130, 50, 2300]} operation="new" />
    <box id="window-frame-20" name="right window 1 frame mullion" center={[8075, -3667, 1750]} size={[130, 50, 2300]} operation="new" />
    <box id="wall-right-4" name="right wall pier 2" center={[8075, -1833, 1700]} size={[150, 1067, 3400]} operation="new" />
    <box id="wall-right-5" name="right wall under window 2" center={[8075, 0, 300]} size={[150, 2600, 600]} operation="new" />
    <box id="wall-right-6" name="right wall over window 2" center={[8075, 0, 3150]} size={[150, 2600, 500]} operation="new" />
    <box id="window-glass-5" name="right window 2 glass" center={[8075, 0, 1750]} size={[8, 2600, 2300]} operation="new" />
    <box id="window-frame-21" name="right window 2 frame sill" center={[8075, 0, 625]} size={[130, 2600, 50]} operation="new" />
    <box id="window-frame-22" name="right window 2 frame head" center={[8075, 0, 2875]} size={[130, 2600, 50]} operation="new" />
    <box id="window-frame-23" name="right window 2 frame left jamb" center={[8075, -1275, 1750]} size={[130, 50, 2300]} operation="new" />
    <box id="window-frame-24" name="right window 2 frame right jamb" center={[8075, 1275, 1750]} size={[130, 50, 2300]} operation="new" />
    <box id="window-frame-25" name="right window 2 frame mullion" center={[8075, 0, 1750]} size={[130, 50, 2300]} operation="new" />
    <box id="wall-right-7" name="right wall pier 3" center={[8075, 1833, 1700]} size={[150, 1067, 3400]} operation="new" />
    <box id="wall-right-8" name="right wall under window 3" center={[8075, 3667, 300]} size={[150, 2600, 600]} operation="new" />
    <box id="wall-right-9" name="right wall over window 3" center={[8075, 3667, 3150]} size={[150, 2600, 500]} operation="new" />
    <box id="window-glass-6" name="right window 3 glass" center={[8075, 3667, 1750]} size={[8, 2600, 2300]} operation="new" />
    <box id="window-frame-26" name="right window 3 frame sill" center={[8075, 3667, 625]} size={[130, 2600, 50]} operation="new" />
    <box id="window-frame-27" name="right window 3 frame head" center={[8075, 3667, 2875]} size={[130, 2600, 50]} operation="new" />
    <box id="window-frame-28" name="right window 3 frame left jamb" center={[8075, 2392, 1750]} size={[130, 50, 2300]} operation="new" />
    <box id="window-frame-29" name="right window 3 frame right jamb" center={[8075, 4942, 1750]} size={[130, 50, 2300]} operation="new" />
    <box id="window-frame-30" name="right window 3 frame mullion" center={[8075, 3667, 1750]} size={[130, 50, 2300]} operation="new" />
    <box id="wall-right-10" name="right wall pier 4" center={[8075, 5233, 1700]} size={[150, 533, 3400]} operation="new" />
    <externalPart id="bench-1" name="shared table 1" fileName="cloud://home/user-commandagi/assets/objaverse/000-005/b889f144468c4520bdd634dfacb10f2b.glb" importer="glb" placement={{ position: [-4700, 2200, 0.387], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.0099792 }} operation="new" />
    <externalPart id="all-in-one-1" name="all-in-one computer 1S1" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/2ae2dab21f3c4b60b66a196e252fe036.glb" importer="glb" placement={{ position: [-5257.606, 1929.955, 737.881], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.032947 }} operation="new" />
    <externalPart id="chair-1" name="chair 1S1" fileName="cloud://home/user-commandagi/assets/objaverse/000-003/579123393aa14ceaac73d4f8b63c2d72.glb" importer="glb" placement={{ position: [-5251.06, 1174.751, 28.957], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.087989 }} operation="new" />
    <externalPart id="chair-2" name="stool 1N1" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_stool_02/1k/metal_stool_02_1k.gltf" importer="gltf" placement={{ position: [-5260.05, 3251.35, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.99978 }} operation="new" />
    <externalPart id="all-in-one-2" name="all-in-one computer 1S2" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/2ae2dab21f3c4b60b66a196e252fe036.glb" importer="glb" placement={{ position: [-4137.606, 1929.955, 737.881], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.032947 }} operation="new" />
    <externalPart id="chair-3" name="chair 1S2" fileName="cloud://home/user-commandagi/assets/objaverse/000-003/579123393aa14ceaac73d4f8b63c2d72.glb" importer="glb" placement={{ position: [-4131.06, 1174.751, 28.957], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.087989 }} operation="new" />
    <externalPart id="chair-4" name="stool 1N2" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_stool_02/1k/metal_stool_02_1k.gltf" importer="gltf" placement={{ position: [-4140.05, 3251.35, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.99978 }} operation="new" />
    <externalPart id="bench-2" name="shared table 2" fileName="cloud://home/user-commandagi/assets/objaverse/000-005/b889f144468c4520bdd634dfacb10f2b.glb" importer="glb" placement={{ position: [-4700, -3200, 0.387], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.0099792 }} operation="new" />
    <externalPart id="all-in-one-3" name="all-in-one computer 2S1" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/2ae2dab21f3c4b60b66a196e252fe036.glb" importer="glb" placement={{ position: [-5257.606, -3470.045, 737.881], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.032947 }} operation="new" />
    <externalPart id="chair-5" name="chair 2S1" fileName="cloud://home/user-commandagi/assets/objaverse/000-003/579123393aa14ceaac73d4f8b63c2d72.glb" importer="glb" placement={{ position: [-5251.06, -4225.249, 28.957], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.087989 }} operation="new" />
    <externalPart id="laptop-3" name="laptop 2N1" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/f6e075923dd149858606a756e5961bc8.glb" importer="glb" placement={{ position: [-5260, -2902.544, 744.624], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.16 }} operation="new" />
    <externalPart id="chair-6" name="chair 2N1" fileName="cloud://home/user-commandagi/assets/objaverse/000-003/579123393aa14ceaac73d4f8b63c2d72.glb" importer="glb" placement={{ position: [-5268.94, -2174.751, 28.957], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.087989 }} operation="new" />
    <externalPart id="all-in-one-4" name="all-in-one computer 2S2" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/2ae2dab21f3c4b60b66a196e252fe036.glb" importer="glb" placement={{ position: [-4137.606, -3470.045, 737.881], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.032947 }} operation="new" />
    <externalPart id="chair-7" name="chair 2S2" fileName="cloud://home/user-commandagi/assets/objaverse/000-003/579123393aa14ceaac73d4f8b63c2d72.glb" importer="glb" placement={{ position: [-4131.06, -4225.249, 28.957], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.087989 }} operation="new" />
    <externalPart id="laptop-4" name="laptop 2N2" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/f6e075923dd149858606a756e5961bc8.glb" importer="glb" placement={{ position: [-4140, -2902.544, 744.624], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.16 }} operation="new" />
    <externalPart id="chair-8" name="chair 2N2" fileName="cloud://home/user-commandagi/assets/objaverse/000-003/579123393aa14ceaac73d4f8b63c2d72.glb" importer="glb" placement={{ position: [-4148.94, -2174.751, 28.957], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.087989 }} operation="new" />
    <externalPart id="bench-3" name="shared table 3" fileName="cloud://home/user-commandagi/assets/objaverse/000-005/b889f144468c4520bdd634dfacb10f2b.glb" importer="glb" placement={{ position: [-200, -3200, 0.387], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.0099792 }} operation="new" />
    <externalPart id="all-in-one-5" name="all-in-one computer 3S1" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/2ae2dab21f3c4b60b66a196e252fe036.glb" importer="glb" placement={{ position: [-757.606, -3470.045, 737.881], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.032947 }} operation="new" />
    <externalPart id="chair-9" name="chair 3S1" fileName="cloud://home/user-commandagi/assets/objaverse/000-003/579123393aa14ceaac73d4f8b63c2d72.glb" importer="glb" placement={{ position: [-751.06, -4225.249, 28.957], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.087989 }} operation="new" />
    <externalPart id="chair-10" name="stool 3N1" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_stool_02/1k/metal_stool_02_1k.gltf" importer="gltf" placement={{ position: [-760.05, -2148.65, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.99978 }} operation="new" />
    <externalPart id="all-in-one-6" name="all-in-one computer 3S2" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/2ae2dab21f3c4b60b66a196e252fe036.glb" importer="glb" placement={{ position: [362.394, -3470.045, 737.881], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.032947 }} operation="new" />
    <externalPart id="chair-11" name="chair 3S2" fileName="cloud://home/user-commandagi/assets/objaverse/000-003/579123393aa14ceaac73d4f8b63c2d72.glb" importer="glb" placement={{ position: [368.94, -4225.249, 28.957], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.087989 }} operation="new" />
    <externalPart id="chair-12" name="stool 3N2" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_stool_02/1k/metal_stool_02_1k.gltf" importer="gltf" placement={{ position: [359.95, -2148.65, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.99978 }} operation="new" />
    <externalPart id="ping-pong-table-1" name="ping-pong table" fileName="cloud://home/user-commandagi/assets/objaverse/000-130/e3600e525d444209bc69b32de44c6bb8.glb" importer="glb" placement={{ position: [4470.6, -3215.7, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="bean-bag-1" name="bean bag 1" fileName="cloud://home/user-commandagi/assets/objaverse/000-047/9b59c5bb20704c0b83853af05e7fff5c.glb" importer="glb" placement={{ position: [-6602.265, -401.308, -5.323], quaternion: [0.6830127, 0.1830127, 0.1830127, 0.6830127], scale: 0.46287 }} operation="new" />
    <externalPart id="bean-bag-2" name="bean bag 2" fileName="cloud://home/user-commandagi/assets/objaverse/000-047/9b59c5bb20704c0b83853af05e7fff5c.glb" importer="glb" placement={{ position: [-5502.458, -99.106, -5.323], quaternion: [0.6963642, -0.1227878, -0.1227878, 0.6963642], scale: 0.46287 }} operation="new" />
    <externalPart id="armchair-1" name="lounge armchair 1" fileName="cloud://home/user-commandagi/assets/polyhaven/models/modern_arm_chair_01/1k/modern_arm_chair_01_1k.gltf" importer="gltf" placement={{ position: [-2024.966, 4578.389, -0.4], quaternion: [-0.1227878, 0.6963642, 0.6963642, -0.1227878], scale: 1 }} operation="new" />
    <externalPart id="armchair-2" name="lounge armchair 2" fileName="cloud://home/user-commandagi/assets/polyhaven/models/modern_arm_chair_01/1k/modern_arm_chair_01_1k.gltf" importer="gltf" placement={{ position: [-368.738, 4576.097, -0.4], quaternion: [0.1227878, 0.6963642, 0.6963642, 0.1227878], scale: 1 }} operation="new" />
    <externalPart id="coffee-table-1" name="lounge coffee table" fileName="cloud://home/user-commandagi/assets/polyhaven/models/coffee_table_round_01/1k/coffee_table_round_01_1k.gltf" importer="gltf" placement={{ position: [-1200, 3250, 1.4], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="kitchen-island-1" name="kitchen island" fileName="cloud://home/user-commandagi/assets/polyhaven/models/painted_wooden_table/1k/painted_wooden_table_1k.gltf" importer="gltf" placement={{ position: [5200.5, 4197.3, 0.5], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="bar-stool-1" name="bar stool 1" fileName="cloud://home/user-commandagi/assets/polyhaven/models/bar_chair_round_01/1k/bar_chair_round_01_1k.gltf" importer="gltf" placement={{ position: [4387.15, 3298.6, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="bar-stool-2" name="bar stool 2" fileName="cloud://home/user-commandagi/assets/polyhaven/models/bar_chair_round_01/1k/bar_chair_round_01_1k.gltf" importer="gltf" placement={{ position: [5187.15, 3298.6, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="bar-stool-3" name="bar stool 3" fileName="cloud://home/user-commandagi/assets/polyhaven/models/bar_chair_round_01/1k/bar_chair_round_01_1k.gltf" importer="gltf" placement={{ position: [5987.15, 3298.6, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="coffee-cart-1" name="coffee cart" fileName="cloud://home/user-commandagi/assets/polyhaven/models/CoffeeCart_01/1k/CoffeeCart_01_1k.gltf" importer="gltf" placement={{ position: [7379.15, 1486.75, -4.3], quaternion: [0.5, -0.5, -0.5, 0.5], scale: 1 }} operation="new" />
    <externalPart id="plant-1" name="plant by the front right corner" fileName="cloud://home/user-commandagi/assets/polyhaven/models/potted_plant_01/1k/potted_plant_01_1k.gltf" importer="gltf" placement={{ position: [7544.7, -5046.9, 13.7], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="plant-2" name="plant by the back left corner" fileName="cloud://home/user-commandagi/assets/polyhaven/models/potted_plant_01/1k/potted_plant_01_1k.gltf" importer="gltf" placement={{ position: [-7455.3, 4953.1, 13.7], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="plant-3" name="plant by the kitchen" fileName="cloud://home/user-commandagi/assets/polyhaven/models/potted_plant_02/1k/potted_plant_02_1k.gltf" importer="gltf" placement={{ position: [2046.1, 4808.4, -0.1], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="pendant-1" name="pendant lamp 1" fileName="cloud://home/user-commandagi/assets/polyhaven/models/hanging_industrial_lamp/1k/hanging_industrial_lamp_1k.gltf" importer="gltf" placement={{ position: [-5300, -3200, 3385], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="pendant-2" name="pendant lamp 2" fileName="cloud://home/user-commandagi/assets/polyhaven/models/hanging_industrial_lamp/1k/hanging_industrial_lamp_1k.gltf" importer="gltf" placement={{ position: [-4100, -3200, 3385], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="pendant-3" name="pendant lamp 3" fileName="cloud://home/user-commandagi/assets/polyhaven/models/hanging_industrial_lamp/1k/hanging_industrial_lamp_1k.gltf" importer="gltf" placement={{ position: [-900, -3200, 3385], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="pendant-4" name="pendant lamp 4" fileName="cloud://home/user-commandagi/assets/polyhaven/models/hanging_industrial_lamp/1k/hanging_industrial_lamp_1k.gltf" importer="gltf" placement={{ position: [300, -3200, 3385], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="pendant-5" name="pendant lamp 5" fileName="cloud://home/user-commandagi/assets/polyhaven/models/hanging_industrial_lamp/1k/hanging_industrial_lamp_1k.gltf" importer="gltf" placement={{ position: [4500, -3300, 3385], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="pendant-6" name="pendant lamp 6" fileName="cloud://home/user-commandagi/assets/polyhaven/models/hanging_industrial_lamp/1k/hanging_industrial_lamp_1k.gltf" importer="gltf" placement={{ position: [-5300, 2200, 3385], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="pendant-7" name="pendant lamp 7" fileName="cloud://home/user-commandagi/assets/polyhaven/models/hanging_industrial_lamp/1k/hanging_industrial_lamp_1k.gltf" importer="gltf" placement={{ position: [-4100, 2200, 3385], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />

    <unit id="ws-ana" name="Workstation 1N1 (Product Engineering)" device="cloud://home/user-commandagi/global/devices/generic-computer/definition.tsx" position={[-5260,2600,740]} rotation={3.1416} channels={[{ id: "computer", config: { platform: "macos", template: "agent-desktop", starts_with: "code" } }]} />
    <unit id="ws-ben" name="Workstation 1N2 (Growth & Analytics)" device="cloud://home/user-commandagi/global/devices/generic-computer/definition.tsx" position={[-4140,2600,740]} rotation={3.1416} channels={[{ id: "computer", config: { platform: "macos", template: "agent-desktop", starts_with: "browser" } }]} />
    <unit id="ws-cleo" name="Workstation 3N1 (Cloud Infrastructure)" device="cloud://home/user-commandagi/global/devices/generic-computer/definition.tsx" position={[-760,-2800,740]} rotation={3.1416} channels={[{ id: "computer", config: { platform: "ubuntu", template: "agent-desktop", starts_with: "terminal" } }]} />
    <unit id="ws-dev" name="Workstation 3N2 (Operations ERP)" device="cloud://home/user-commandagi/global/devices/generic-computer/definition.tsx" position={[360,-2800,740]} rotation={3.1416} channels={[{ id: "computer", config: { platform: "ubuntu", template: "agent-desktop", starts_with: "code" } }]} />
    <body id="floor-1" name="floor" engineering={{ material: "CONCRETE-DENSE" }} material={{"color":"#a9aaa6", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/smooth_concrete_floor/1k/textures/smooth_concrete_floor_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/smooth_concrete_floor/1k/textures/smooth_concrete_floor_arm_1k.jpg", "size":[2000, 2000]}}} />
    <body id="ceiling-1" name="ceiling" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#8f908c", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/concrete_floor_02/1k/textures/concrete_floor_02_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/concrete_floor_02/1k/textures/concrete_floor_02_rough_1k.jpg", "size":[2400, 2400]}}} />
    <body id="wall-front-1" name="front wall" engineering={{ material: "BRICK-HARD" }} material={{"color":"#f1efea", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/white_rough_plaster/1k/textures/white_rough_plaster_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/white_rough_plaster/1k/textures/white_rough_plaster_rough_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-left-1" name="left wall" engineering={{ material: "BRICK-HARD" }} material={{"color":"#f1efea", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/white_rough_plaster/1k/textures/white_rough_plaster_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/white_rough_plaster/1k/textures/white_rough_plaster_rough_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-back-1" name="back wall pier 1" engineering={{ material: "BRICK-HARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_rough_1k.jpg", "size":[1600, 1600]}}} />
    <body id="wall-back-2" name="back wall under window 1" engineering={{ material: "BRICK-HARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_rough_1k.jpg", "size":[1600, 1600]}}} />
    <body id="wall-back-3" name="back wall over window 1" engineering={{ material: "BRICK-HARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_rough_1k.jpg", "size":[1600, 1600]}}} />
    <body id="window-glass-1" name="back window 1 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-1" name="back window 1 frame sill" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-2" name="back window 1 frame head" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-3" name="back window 1 frame left jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-4" name="back window 1 frame right jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-5" name="back window 1 frame mullion" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="wall-back-4" name="back wall pier 2" engineering={{ material: "BRICK-HARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_rough_1k.jpg", "size":[1600, 1600]}}} />
    <body id="wall-back-5" name="back wall under window 2" engineering={{ material: "BRICK-HARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_rough_1k.jpg", "size":[1600, 1600]}}} />
    <body id="wall-back-6" name="back wall over window 2" engineering={{ material: "BRICK-HARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_rough_1k.jpg", "size":[1600, 1600]}}} />
    <body id="window-glass-2" name="back window 2 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-6" name="back window 2 frame sill" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-7" name="back window 2 frame head" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-8" name="back window 2 frame left jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-9" name="back window 2 frame right jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-10" name="back window 2 frame mullion" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="wall-back-7" name="back wall pier 3" engineering={{ material: "BRICK-HARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_rough_1k.jpg", "size":[1600, 1600]}}} />
    <body id="wall-back-8" name="back wall under window 3" engineering={{ material: "BRICK-HARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_rough_1k.jpg", "size":[1600, 1600]}}} />
    <body id="wall-back-9" name="back wall over window 3" engineering={{ material: "BRICK-HARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_rough_1k.jpg", "size":[1600, 1600]}}} />
    <body id="window-glass-3" name="back window 3 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-11" name="back window 3 frame sill" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-12" name="back window 3 frame head" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-13" name="back window 3 frame left jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-14" name="back window 3 frame right jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-15" name="back window 3 frame mullion" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="wall-back-10" name="back wall pier 4" engineering={{ material: "BRICK-HARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/red_brick_03/1k/textures/red_brick_03_rough_1k.jpg", "size":[1600, 1600]}}} />
    <body id="wall-right-1" name="right wall pier 1" engineering={{ material: "BRICK-HARD" }} material={{"color":"#f1efea", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/white_rough_plaster/1k/textures/white_rough_plaster_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/white_rough_plaster/1k/textures/white_rough_plaster_rough_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-right-2" name="right wall under window 1" engineering={{ material: "BRICK-HARD" }} material={{"color":"#f1efea", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/white_rough_plaster/1k/textures/white_rough_plaster_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/white_rough_plaster/1k/textures/white_rough_plaster_rough_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-right-3" name="right wall over window 1" engineering={{ material: "BRICK-HARD" }} material={{"color":"#f1efea", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/white_rough_plaster/1k/textures/white_rough_plaster_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/white_rough_plaster/1k/textures/white_rough_plaster_rough_1k.jpg", "size":[1500, 1500]}}} />
    <body id="window-glass-4" name="right window 1 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-16" name="right window 1 frame sill" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-17" name="right window 1 frame head" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-18" name="right window 1 frame left jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-19" name="right window 1 frame right jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-20" name="right window 1 frame mullion" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="wall-right-4" name="right wall pier 2" engineering={{ material: "BRICK-HARD" }} material={{"color":"#f1efea", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/white_rough_plaster/1k/textures/white_rough_plaster_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/white_rough_plaster/1k/textures/white_rough_plaster_rough_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-right-5" name="right wall under window 2" engineering={{ material: "BRICK-HARD" }} material={{"color":"#f1efea", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/white_rough_plaster/1k/textures/white_rough_plaster_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/white_rough_plaster/1k/textures/white_rough_plaster_rough_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-right-6" name="right wall over window 2" engineering={{ material: "BRICK-HARD" }} material={{"color":"#f1efea", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/white_rough_plaster/1k/textures/white_rough_plaster_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/white_rough_plaster/1k/textures/white_rough_plaster_rough_1k.jpg", "size":[1500, 1500]}}} />
    <body id="window-glass-5" name="right window 2 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-21" name="right window 2 frame sill" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-22" name="right window 2 frame head" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-23" name="right window 2 frame left jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-24" name="right window 2 frame right jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-25" name="right window 2 frame mullion" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="wall-right-7" name="right wall pier 3" engineering={{ material: "BRICK-HARD" }} material={{"color":"#f1efea", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/white_rough_plaster/1k/textures/white_rough_plaster_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/white_rough_plaster/1k/textures/white_rough_plaster_rough_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-right-8" name="right wall under window 3" engineering={{ material: "BRICK-HARD" }} material={{"color":"#f1efea", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/white_rough_plaster/1k/textures/white_rough_plaster_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/white_rough_plaster/1k/textures/white_rough_plaster_rough_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-right-9" name="right wall over window 3" engineering={{ material: "BRICK-HARD" }} material={{"color":"#f1efea", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/white_rough_plaster/1k/textures/white_rough_plaster_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/white_rough_plaster/1k/textures/white_rough_plaster_rough_1k.jpg", "size":[1500, 1500]}}} />
    <body id="window-glass-6" name="right window 3 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-26" name="right window 3 frame sill" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-27" name="right window 3 frame head" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-28" name="right window 3 frame left jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-29" name="right window 3 frame right jamb" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-30" name="right window 3 frame mullion" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="wall-right-10" name="right wall pier 4" engineering={{ material: "BRICK-HARD" }} material={{"color":"#f1efea", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/white_rough_plaster/1k/textures/white_rough_plaster_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/white_rough_plaster/1k/textures/white_rough_plaster_rough_1k.jpg", "size":[1500, 1500]}}} />
    <body id="bench-1" name="shared table 1" engineering={{ material: "OAK-WHITE" }} />
    <body id="chair-1" name="chair 1S1" engineering={{ material: "NYLON-6-6" }} />
    <body id="chair-2" name="stool 1N1" engineering={{ material: "NYLON-6-6" }} />
    <body id="chair-3" name="chair 1S2" engineering={{ material: "NYLON-6-6" }} />
    <body id="chair-4" name="stool 1N2" engineering={{ material: "NYLON-6-6" }} />
    <body id="bench-2" name="shared table 2" engineering={{ material: "OAK-WHITE" }} />
    <body id="chair-5" name="chair 2S1" engineering={{ material: "NYLON-6-6" }} />
    <body id="chair-6" name="chair 2N1" engineering={{ material: "NYLON-6-6" }} />
    <body id="chair-7" name="chair 2S2" engineering={{ material: "NYLON-6-6" }} />
    <body id="chair-8" name="chair 2N2" engineering={{ material: "NYLON-6-6" }} />
    <body id="bench-3" name="shared table 3" engineering={{ material: "OAK-WHITE" }} />
    <body id="chair-9" name="chair 3S1" engineering={{ material: "NYLON-6-6" }} />
    <body id="chair-10" name="stool 3N1" engineering={{ material: "NYLON-6-6" }} />
    <body id="chair-11" name="chair 3S2" engineering={{ material: "NYLON-6-6" }} />
    <body id="chair-12" name="stool 3N2" engineering={{ material: "NYLON-6-6" }} />
    <body id="kitchen-island-1" name="kitchen island" engineering={{ material: "OAK-WHITE" }} />
    <body id="bar-stool-1" name="bar stool 1" engineering={{ material: "OAK-WHITE" }} />
    <body id="bar-stool-2" name="bar stool 2" engineering={{ material: "OAK-WHITE" }} />
    <body id="bar-stool-3" name="bar stool 3" engineering={{ material: "OAK-WHITE" }} />
  </part>
);
