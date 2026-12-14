// office-1980s: An office of the 1980s. A design in code; its runs are simulated.
// The room is box features whose bodies say what they are made of (engineering.material: a grade of the materials
// tables, global/materials/building.csv, from which the simulation takes density and friction) and how they look
// (material.maps: Poly Haven's CC0 texture sets, read by address). Everything in it is a model placed from the Library
// by address; nothing is drawn from primitives but the room's own slabs, the glass and the window frames. Each model
// stands on what holds it at the height measured from that model's mesh.
// It opens on a camera at eye height, from the right end of the corridor, down the corridor between the two rows of cubicles: eye [7400, 0, 1600] mm, looking at [-3000, -300, 1000].
//
// People (9): human avatars (cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx) dressed for the
// decade, each run by its humanoid routine (a policy of the scene, docs/formats.md § a person in the scene); the
// scene agent Guide may take fay over.
//   ana: works at seat 1 (a cubicle chair, facing the computer in cubicle A1): sits on its stool, types, stands and walks off and back
//   ben: works at seat 3 (a cubicle chair, facing the computer in cubicle A3): sits on its stool, types, stands and walks off and back
//   cleo: works at seat 7 (a cubicle chair, facing the computer in cubicle B2): sits on its stool, types, stands and walks off and back
//   dev: works at seat 2 (a cubicle chair, facing the computer in cubicle A2): sits on its stool, types, stands and walks off and back
//   eli: walks the back aisle under the windows and back
//   fay: goes to the photocopier and back
//   gus: goes to the water cooler and back
//   hana: stands and talks with ivo
//   ivo: stands and talks with hana
// A seat sat on is the Library's metal stool (metal_stool_02), fixed: a chair on castors threw who sat on it, and a
// padded block (an ottoman) pushed the shins of whoever turned on it.
//
// The seats an avatar can take (its pelvis over the point, facing the angle, 0° = +x, 90° = +y):
//   seat  1: [-5142, -2122, 460] mm, facing -90°: a cubicle chair, facing the computer in cubicle A1
//   seat  2: [-2742, -2122, 460] mm, facing -90°: a cubicle chair, facing the computer in cubicle A2
//   seat  3: [-342, -2122, 460] mm, facing -90°: a cubicle chair, facing the computer in cubicle A3
//   seat  4: [2058, -2122, 460] mm, facing -90°: a cubicle chair, facing the computer in cubicle A4
//   seat  5: [4458, -2122, 460] mm, facing -90°: a cubicle chair, facing the computer in cubicle A5
//   seat  6: [-5658, 2122, 460] mm, facing 90°: a cubicle chair, facing the computer in cubicle B1
//   seat  7: [-3258, 2122, 460] mm, facing 90°: a cubicle chair, facing the computer in cubicle B2
//   seat  8: [-858, 2122, 460] mm, facing 90°: a cubicle chair, facing the computer in cubicle B3
//   seat  9: [1542, 2122, 460] mm, facing 90°: a cubicle chair, facing the computer in cubicle B4
//   seat 10: [3942, 2122, 460] mm, facing 90°: a cubicle chair, facing the computer in cubicle B5
// Walking aisles, clear of furniture:
//   the corridor between the two rows of cubicles, y = -600 to 600, x = -7000 to 7500
//   the front aisle, y = -5200 to -3800
//   the back aisle under the windows, y = 4000 to 5200
//
// Models (each placed by its address; a CC BY 4.0 model credits its author):
//   assets/objaverse/000-138/883b037fccfd48d1910e1c1b799381c5.glb: "Window Blinds" by James, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/883b037fccfd48d1910e1c1b799381c5
//   assets/objaverse/000-012/01949b54397b49e890c236a1c8f0f983.glb: "Cubicle" by Vondo, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/01949b54397b49e890c236a1c8f0f983
//   assets/objaverse/000-019/b943e06de72c4b2b9ac6b9d7ca813f8f.glb: "Personal Computer" by Juan Foo, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/b943e06de72c4b2b9ac6b9d7ca813f8f
//   assets/objaverse/000-012/f6dbff10bac748acbda37f4ad3318a56.glb: "Telephone - Low Poly" by Bharad, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/f6dbff10bac748acbda37f4ad3318a56
//   assets/polyhaven/models/office_notepads: "Office Notepads" by Ulan Cabanilla, CC0-1.0, https://polyhaven.com/a/office_notepads
//   assets/objaverse/000-009/c55d1fbcc0aa4538b31d1acf43cb0825.glb: "Office Chair" by Alain Pierre, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/c55d1fbcc0aa4538b31d1acf43cb0825
//   assets/objaverse/000-010/3716f3bbb40e4933b470398e7a8284a3.glb: "File Cabinet" by KaitlinKelly, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/3716f3bbb40e4933b470398e7a8284a3
//   assets/objaverse/000-097/e4f60c5558eb458d84cf561e6d144fda.glb: "Water Cooler" by Loquacious_Lemming, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/e4f60c5558eb458d84cf561e6d144fda
//   assets/objaverse/000-017/cb8fc6499d694c789550fe829e573887.glb: "Coat Rack" by martn00, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/cb8fc6499d694c789550fe829e573887
//   assets/polyhaven/models/wall_clock: "Wall Clock" by PierreB3D, CC0-1.0, https://polyhaven.com/a/wall_clock
//   assets/polyhaven/models/korean_fire_extinguisher_01: "Korean Fire Extinguisher 01" by UM JOORIN, CC0-1.0, https://polyhaven.com/a/korean_fire_extinguisher_01
//   assets/polyhaven/models/fire_alarm: "Fire Alarm" by Slinc, CC0-1.0, https://polyhaven.com/a/fire_alarm
//   assets/polyhaven/models/metal_office_desk: "Metal Office Desk" by Ulan Cabanilla, CC0-1.0, https://polyhaven.com/a/metal_office_desk
//   assets/objaverse/000-104/f7bf859023544e91ab622a8f18862ecf.glb: "OKIDATA Microline 320 Turbo" by Remik.Papaj, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/f7bf859023544e91ab622a8f18862ecf
//   assets/polyhaven/models/cardboard_box_01: "Cardboard Box 01" by Rahul Chaudhary, CC0-1.0, https://polyhaven.com/a/cardboard_box_01
//   assets/objaverse/000-095/3d9bd04e9e8e497c9bb51d5d326f1cbe.glb: "Old Copier" by sookendestroy1, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/3d9bd04e9e8e497c9bb51d5d326f1cbe
//   assets/polyhaven/models/side_table_01: "Side Table 01" by James Ray Cock, CC0-1.0, https://polyhaven.com/a/side_table_01
//   assets/polyhaven/models/Television_01: "Television 01" by Gabriel Radić, CC0-1.0, https://polyhaven.com/a/Television_01
//   assets/polyhaven/models/potted_plant_01: "Potted Plant 01" by Rico Cilliers, CC0-1.0, https://polyhaven.com/a/potted_plant_01
//   assets/polyhaven/models/potted_plant_02: "Potted Plant 02" by Rico Cilliers, CC0-1.0, https://polyhaven.com/a/potted_plant_02
//   assets/objaverse/000-059/8b8e83f1e44e4f63a3deeba703198474.glb: "OfficeLights" by DrewA, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/8b8e83f1e44e4f63a3deeba703198474
//   assets/polyhaven/models/metal_stool_02: "Metal Stool 02" by Ulan Cabanilla, CC0-1.0, https://polyhaven.com/a/metal_stool_02
// Textures (each read by its address):
//   cloud://home/user-commandagi/assets/polyhaven/textures/jersey_melange: "Jersey Melange" by colormass, Rico Cilliers, CC0-1.0, https://polyhaven.com/a/jersey_melange
//   cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001: "Beige Wall 001" by Dimitrios Savva, Rico Cilliers, CC0-1.0, https://polyhaven.com/a/beige_wall_001
//   cloud://home/user-commandagi/assets/polyhaven/textures/tiled_floor_001: "Tiled Floor 001" by Rob Tuytel, Dimitrios Savva, CC0-1.0, https://polyhaven.com/a/tiled_floor_001
export default () => (
  <part name="An office of the 1980s">
    <slot name="description" value={"A 1980s office: grey-blue carpet, beige walls, a suspended ceiling of white 2 × 4 ft tiles with wraparound fluorescent fittings, venetian blinds, tall grey fabric cubicle workstations in two rows, each with a beige personal computer and a push-button telephone on its worksurface, a dot-matrix printer on a printer desk, a beige photocopier and filing cabinets along the wall, a CRT television on a side table for the morning briefing, a water cooler, a coat stand and plants."} />
    <slot name="view" value={{camera: {yaw: 0.0288, pitch: 0.0576, distance: 10422, target: [-3000, -300, 1000]}, quality: "realistic", cut_mm: 2550}} />
    <slot name="scene" value={{
    hz: 240, record_hz: 30, iterations: 16, gravity: [0, 0, -9.81], seed: 1980,
    parameters: {
      agent_assist: { value: 0, min: 0, max: 2, step: 0.1, label: "Computaco agent assistance (0 manual, 1 co-pilot, 2 multi-agent)" },
      meeting_hours: { value: 2.75, min: 0.5, max: 5, step: 0.25, unit: "h/day", label: "Daily synchronous meeting hours" },
      approval_layers: { value: 4, min: 1, max: 5, step: 1, label: "Organizational sign-off depth" },
      remote_share: { value: 0, min: 0, max: 1, step: 0.05, label: "Distributed / async work share" },
      erp_sync: { value: 0.1, min: 0, max: 1, step: 0.05, label: "Real-time Computaco ERP-to-factory dispatch" },
      era_digital: { value: 0.55, min: 0.2, max: 2, step: 0.05, label: "Era compute & communication substrate" },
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
      {id: "ana", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [-5.142, -1.222, 0], yaw: 1.5708, look: {body: "masculine", age_years: 27, ethnicity: {african: 0.6, caucasian: 0.4}, height_m: 1.74, weight: 0.5, hair_style: "short_swept", outfit: "suit_tie", footwear: "black_shoes", skin: [0.58, 0.4, 0.29], hair: [0.55, 0.38, 0.2], top: [0.94, 0.93, 0.9], bottom: [0.08, 0.08, 0.09], shoes: [0.22, 0.12, 0.07]}},
      {id: "ben", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [-0.342, -1.222, 0], yaw: 1.5708, look: {body: "feminine", age_years: 34, ethnicity: {african: 1}, height_m: 1.66, weight: 0.66, hair_style: "bob", outfit: "blouse_skirt", footwear: "leather_shoes", skin: [0.3, 0.2, 0.15], hair: [0.3, 0.18, 0.1], top: [0.2, 0.2, 0.22], bottom: [0.2, 0.2, 0.22], shoes: [0.06, 0.06, 0.06]}},
      {id: "cleo", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [-3.258, 1.222, 0], yaw: 4.7124, look: {body: "masculine", age_years: 46, ethnicity: {asian: 1}, height_m: 1.71, weight: 0.38, hair_style: "short", outfit: "shirt_jeans", footwear: "leather_shoes", skin: [0.86, 0.66, 0.53], hair: [0.78, 0.66, 0.45], top: [0.95, 0.95, 0.93], bottom: [0.08, 0.08, 0.09], shoes: [0.22, 0.12, 0.07]}},
      {id: "dev", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [-2.742, -1.222, 0], yaw: 1.5708, look: {body: "feminine", age_years: 58, ethnicity: {african: 0.6, caucasian: 0.4}, height_m: 1.7, weight: 0.8, hair_style: "long", outfit: "jacket_jeans", footwear: "boots", skin: [0.42, 0.28, 0.2], hair: [0.1, 0.07, 0.05], top: [0.7, 0.1, 0.13], bottom: [0.2, 0.2, 0.22], shoes: [0.06, 0.06, 0.06]}},
      {id: "eli", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [-6.6, 4.6, 0], yaw: 0, look: {body: "masculine", age_years: 31, ethnicity: {asian: 1}, height_m: 1.74, weight: 0.5, hair_style: "crop", outfit: "jacket_jeans", footwear: "boots", skin: [0.84, 0.63, 0.5], hair: [0.16, 0.11, 0.07], top: [0.13, 0.22, 0.56], bottom: [0.08, 0.08, 0.09], shoes: [0.22, 0.12, 0.07]}},
      {id: "fay", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [3, 0, 0], yaw: 0, look: {body: "feminine", age_years: 66, ethnicity: {asian: 0.5, caucasian: 0.5}, height_m: 1.66, weight: 0.5, hair_style: "ponytail", outfit: "shirt_jeans", footwear: "black_shoes", skin: [0.72, 0.52, 0.39], hair: [0.08, 0.06, 0.05], top: [0.94, 0.93, 0.9], bottom: [0.2, 0.2, 0.22], shoes: [0.06, 0.06, 0.06]}},
      {id: "gus", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [-4.5, 0, 0], yaw: 3.1416, look: {body: "masculine", age_years: 41, ethnicity: {asian: 1}, height_m: 1.71, weight: 0.66, hair_style: "short_swept", outfit: "suit_tie", footwear: "black_shoes", skin: [0.92, 0.72, 0.6], hair: [0.62, 0.6, 0.57], top: [0.2, 0.2, 0.22], bottom: [0.08, 0.08, 0.09], shoes: [0.22, 0.12, 0.07]}},
      {id: "hana", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [1.5, -4.1, 0], yaw: -1.5708, look: {body: "feminine", age_years: 52, ethnicity: {caucasian: 1}, height_m: 1.7, weight: 0.38, hair_style: "bob", outfit: "blouse_skirt", footwear: "leather_shoes", skin: [0.96, 0.8, 0.69], hair: [0.55, 0.38, 0.2], top: [0.95, 0.95, 0.93], bottom: [0.2, 0.2, 0.22], shoes: [0.06, 0.06, 0.06]}},
      {id: "ivo", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [1.5, -4.9, 0], yaw: 1.5708, look: {body: "masculine", age_years: 38, ethnicity: {african: 0.6, caucasian: 0.4}, height_m: 1.74, weight: 0.8, hair_style: "short", outfit: "shirt_jeans", footwear: "leather_shoes", skin: [0.58, 0.4, 0.29], hair: [0.3, 0.18, 0.1], top: [0.7, 0.1, 0.13], bottom: [0.08, 0.08, 0.09], shoes: [0.22, 0.12, 0.07]}},
    ],
    policies: [
      {id: "ana-day", kind: "humanoid", unit: "ana", repeat: true, routine: [{do: "walk", route: [[-5.142, -1.222]]}, {do: "sit", seat: [-5.142, -2.122, 0.47], facing: 1.5708}, {do: "turn", heading: -1.5708}, {do: "idle", activity: "type", seconds: 25, at: [-5.142, -2.622, 0.716]}, {do: "idle", activity: "look", seconds: 4}, {do: "turn", heading: 1.5708}, {do: "stand"}, {do: "walk", route: [[-5.4, 0]]}, {do: "idle", activity: "look", seconds: 4, wait: 1}]},
      {id: "ben-day", kind: "humanoid", unit: "ben", repeat: true, routine: [{do: "walk", route: [[-0.342, -1.222]]}, {do: "sit", seat: [-0.342, -2.122, 0.47], facing: 1.5708}, {do: "turn", heading: -1.5708}, {do: "idle", activity: "type", seconds: 25, at: [-0.342, -2.622, 0.716]}, {do: "idle", activity: "look", seconds: 4}, {do: "turn", heading: 1.5708}, {do: "stand"}, {do: "walk", route: [[-0.6, 0]]}, {do: "idle", activity: "look", seconds: 4, wait: 1}]},
      {id: "cleo-day", kind: "humanoid", unit: "cleo", repeat: true, routine: [{do: "walk", route: [[-3.258, 1.222]]}, {do: "sit", seat: [-3.258, 2.122, 0.47], facing: 4.7124}, {do: "turn", heading: 1.5708}, {do: "idle", activity: "type", seconds: 25, at: [-3.258, 2.622, 0.716]}, {do: "idle", activity: "look", seconds: 4}, {do: "turn", heading: 4.7124}, {do: "stand"}, {do: "walk", route: [[-3, 0.3]]}, {do: "idle", activity: "look", seconds: 4, wait: 1}]},
      {id: "dev-day", kind: "humanoid", unit: "dev", repeat: true, routine: [{do: "walk", route: [[-2.742, -1.222]]}, {do: "sit", seat: [-2.742, -2.122, 0.47], facing: 1.5708}, {do: "turn", heading: -1.5708}, {do: "idle", activity: "type", seconds: 25, at: [-2.742, -2.622, 0.716]}, {do: "idle", activity: "look", seconds: 4}, {do: "turn", heading: 1.5708}, {do: "stand"}, {do: "walk", route: [[-2.4, -0.3]]}, {do: "idle", activity: "look", seconds: 4, wait: 1}]},
      {id: "eli-day", kind: "humanoid", unit: "eli", repeat: true, routine: [{do: "walk", route: [[6.6, 4.6]]}, {do: "idle", activity: "look", seconds: 3}, {do: "walk", route: [[-6.6, 4.6]]}, {do: "idle", activity: "look", seconds: 3}]},
      {id: "fay-day", kind: "humanoid", unit: "fay", repeat: true, routine: [{do: "walk", route: [[6, 0], [6, -4.6]]}, {do: "turn", heading: 0}, {do: "idle", activity: "look", seconds: 8}, {do: "walk", route: [[6, 0], [3, 0]]}, {do: "idle", activity: "look", seconds: 5}]},
      {id: "gus-day", kind: "humanoid", unit: "gus", repeat: true, routine: [{do: "walk", route: [[-6.8, 0], [-6.8, -4.3]]}, {do: "turn", heading: 3.1416}, {do: "idle", activity: "look", seconds: 6}, {do: "walk", route: [[-6.8, 0], [-4.5, 0]]}, {do: "idle", activity: "look", seconds: 5}]},
      {id: "hana-day", kind: "humanoid", unit: "hana", repeat: true, routine: [{do: "turn", heading: -1.5708}, {do: "idle", activity: "talk", with: "ivo", seconds: 30}]},
      {id: "ivo-day", kind: "humanoid", unit: "ivo", repeat: true, routine: [{do: "turn", heading: 1.5708}, {do: "idle", activity: "talk", with: "hana", seconds: 30}]},
    ],
    agents: [
      {id: "guide", units: ["fay"], label: "Guide", instructions: "You can take over fay,  a person in this office. Give goals that keep to its aisles: the corridor between the two rows of cubicles,  y = -600 to 600,  x = -7000 to 7500; the front aisle,  y = -5200 to -3800; the back aisle under the windows,  y = 4000 to 5200. Read your state before and after each goal."},
    ],
  }} />
    <slot name="dynamics" value={{ bindings: [{"feature":"floor-*","solver":"rigid","fixed":true},{"feature":"ceiling-*","solver":"rigid","fixed":true},{"feature":"wall-*","solver":"rigid","fixed":true},{"feature":"window-*","solver":"rigid","fixed":true},{"feature":"blind-1","solver":"rigid","fixed":true},{"feature":"blind-2","solver":"rigid","fixed":true},{"feature":"blind-3","solver":"rigid","fixed":true},{"feature":"blind-4","solver":"rigid","fixed":true},{"feature":"blind-5","solver":"rigid","fixed":true},{"feature":"blind-6","solver":"rigid","fixed":true},{"feature":"blind-7","solver":"rigid","fixed":true},{"feature":"cubicle-1","solver":"rigid","fixed":true},{"feature":"telephone-1","solver":"rigid","fixed":true},{"feature":"papers-1","solver":"rigid","fixed":true},{"feature":"cubicle-2","solver":"rigid","fixed":true},{"feature":"telephone-2","solver":"rigid","fixed":true},{"feature":"papers-2","solver":"rigid","fixed":true},{"feature":"cubicle-3","solver":"rigid","fixed":true},{"feature":"telephone-3","solver":"rigid","fixed":true},{"feature":"papers-3","solver":"rigid","fixed":true},{"feature":"cubicle-4","solver":"rigid","fixed":true},{"feature":"computer-4","solver":"rigid","fixed":true},{"feature":"telephone-4","solver":"rigid","fixed":true},{"feature":"papers-4","solver":"rigid","fixed":true},{"feature":"cubicle-5","solver":"rigid","fixed":true},{"feature":"computer-5","solver":"rigid","fixed":true},{"feature":"telephone-5","solver":"rigid","fixed":true},{"feature":"papers-5","solver":"rigid","fixed":true},{"feature":"cubicle-6","solver":"rigid","fixed":true},{"feature":"computer-6","solver":"rigid","fixed":true},{"feature":"telephone-6","solver":"rigid","fixed":true},{"feature":"papers-6","solver":"rigid","fixed":true},{"feature":"cubicle-7","solver":"rigid","fixed":true},{"feature":"telephone-7","solver":"rigid","fixed":true},{"feature":"papers-7","solver":"rigid","fixed":true},{"feature":"cubicle-8","solver":"rigid","fixed":true},{"feature":"computer-8","solver":"rigid","fixed":true},{"feature":"telephone-8","solver":"rigid","fixed":true},{"feature":"papers-8","solver":"rigid","fixed":true},{"feature":"cubicle-9","solver":"rigid","fixed":true},{"feature":"computer-9","solver":"rigid","fixed":true},{"feature":"telephone-9","solver":"rigid","fixed":true},{"feature":"papers-9","solver":"rigid","fixed":true},{"feature":"cubicle-10","solver":"rigid","fixed":true},{"feature":"computer-10","solver":"rigid","fixed":true},{"feature":"telephone-10","solver":"rigid","fixed":true},{"feature":"papers-10","solver":"rigid","fixed":true},{"feature":"cabinet-1","solver":"rigid","fixed":true},{"feature":"cabinet-2","solver":"rigid","fixed":true},{"feature":"cabinet-3","solver":"rigid","fixed":true},{"feature":"cabinet-4","solver":"rigid","fixed":true},{"feature":"water-cooler-1","solver":"rigid","fixed":true},{"feature":"coat-stand-1","solver":"rigid","fixed":true},{"feature":"clock-1","solver":"rigid","fixed":true},{"feature":"extinguisher-1","solver":"rigid","fixed":true},{"feature":"fire-alarm-1","solver":"rigid","fixed":true},{"feature":"desk-1","solver":"rigid","fixed":true},{"feature":"dot-matrix-printer-1","solver":"rigid","fixed":true},{"feature":"box-1","solver":"rigid","fixed":true},{"feature":"photocopier-1","solver":"rigid","fixed":true},{"feature":"table-1","solver":"rigid","fixed":true},{"feature":"television-1","solver":"rigid","fixed":true},{"feature":"plant-1","solver":"rigid","fixed":true},{"feature":"plant-2","solver":"rigid","fixed":true},{"feature":"light-1","solver":"rigid","fixed":true},{"feature":"light-2","solver":"rigid","fixed":true},{"feature":"light-3","solver":"rigid","fixed":true},{"feature":"light-4","solver":"rigid","fixed":true},{"feature":"light-5","solver":"rigid","fixed":true},{"feature":"light-6","solver":"rigid","fixed":true},{"feature":"light-7","solver":"rigid","fixed":true},{"feature":"light-8","solver":"rigid","fixed":true},{"feature":"light-9","solver":"rigid","fixed":true},{"feature":"light-10","solver":"rigid","fixed":true},{"feature":"light-11","solver":"rigid","fixed":true},{"feature":"light-12","solver":"rigid","fixed":true},{"feature":"chair-1","solver":"rigid","fixed":true},{"feature":"chair-3","solver":"rigid","fixed":true},{"feature":"chair-7","solver":"rigid","fixed":true},{"feature":"chair-2","solver":"rigid","fixed":true},{"feature":"chair-4","solver":"rigid","mass":12},{"feature":"chair-5","solver":"rigid","mass":12},{"feature":"chair-6","solver":"rigid","mass":12},{"feature":"chair-8","solver":"rigid","mass":12},{"feature":"chair-9","solver":"rigid","mass":12},{"feature":"chair-10","solver":"rigid","mass":12}] }} />
    <box id="floor-1" name="floor" center={[0, 0, -100]} size={[16300, 11300, 200]} operation="new" />
    <box id="ceiling-1" name="ceiling" center={[0, 0, 2760]} size={[16300, 11300, 120]} operation="new" />
    <box id="wall-front-1" name="front wall" center={[0, -5575, 1350]} size={[16300, 150, 2700]} operation="new" />
    <box id="wall-left-1" name="left wall" center={[-8075, 0, 1350]} size={[150, 11000, 2700]} operation="new" />
    <box id="wall-back-1" name="back wall pier 1" center={[-7650, 5575, 1350]} size={[700, 150, 2700]} operation="new" />
    <box id="wall-back-2" name="back wall under window 1" center={[-6000, 5575, 425]} size={[2600, 150, 850]} operation="new" />
    <box id="wall-back-3" name="back wall over window 1" center={[-6000, 5575, 2525]} size={[2600, 150, 350]} operation="new" />
    <box id="window-glass-1" name="back window 1 glass" center={[-6000, 5575, 1600]} size={[2600, 8, 1500]} operation="new" />
    <box id="window-frame-1" name="back window 1 frame sill" center={[-6000, 5575, 875]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-2" name="back window 1 frame head" center={[-6000, 5575, 2325]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-3" name="back window 1 frame left jamb" center={[-7275, 5575, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="window-frame-4" name="back window 1 frame right jamb" center={[-4725, 5575, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="window-frame-5" name="back window 1 frame mullion" center={[-6000, 5575, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="wall-back-4" name="back wall pier 2" center={[-4000, 5575, 1350]} size={[1400, 150, 2700]} operation="new" />
    <box id="wall-back-5" name="back wall under window 2" center={[-2000, 5575, 425]} size={[2600, 150, 850]} operation="new" />
    <box id="wall-back-6" name="back wall over window 2" center={[-2000, 5575, 2525]} size={[2600, 150, 350]} operation="new" />
    <box id="window-glass-2" name="back window 2 glass" center={[-2000, 5575, 1600]} size={[2600, 8, 1500]} operation="new" />
    <box id="window-frame-6" name="back window 2 frame sill" center={[-2000, 5575, 875]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-7" name="back window 2 frame head" center={[-2000, 5575, 2325]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-8" name="back window 2 frame left jamb" center={[-3275, 5575, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="window-frame-9" name="back window 2 frame right jamb" center={[-725, 5575, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="window-frame-10" name="back window 2 frame mullion" center={[-2000, 5575, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="wall-back-7" name="back wall pier 3" center={[0, 5575, 1350]} size={[1400, 150, 2700]} operation="new" />
    <box id="wall-back-8" name="back wall under window 3" center={[2000, 5575, 425]} size={[2600, 150, 850]} operation="new" />
    <box id="wall-back-9" name="back wall over window 3" center={[2000, 5575, 2525]} size={[2600, 150, 350]} operation="new" />
    <box id="window-glass-3" name="back window 3 glass" center={[2000, 5575, 1600]} size={[2600, 8, 1500]} operation="new" />
    <box id="window-frame-11" name="back window 3 frame sill" center={[2000, 5575, 875]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-12" name="back window 3 frame head" center={[2000, 5575, 2325]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-13" name="back window 3 frame left jamb" center={[725, 5575, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="window-frame-14" name="back window 3 frame right jamb" center={[3275, 5575, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="window-frame-15" name="back window 3 frame mullion" center={[2000, 5575, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="wall-back-10" name="back wall pier 4" center={[4000, 5575, 1350]} size={[1400, 150, 2700]} operation="new" />
    <box id="wall-back-11" name="back wall under window 4" center={[6000, 5575, 425]} size={[2600, 150, 850]} operation="new" />
    <box id="wall-back-12" name="back wall over window 4" center={[6000, 5575, 2525]} size={[2600, 150, 350]} operation="new" />
    <box id="window-glass-4" name="back window 4 glass" center={[6000, 5575, 1600]} size={[2600, 8, 1500]} operation="new" />
    <box id="window-frame-16" name="back window 4 frame sill" center={[6000, 5575, 875]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-17" name="back window 4 frame head" center={[6000, 5575, 2325]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-18" name="back window 4 frame left jamb" center={[4725, 5575, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="window-frame-19" name="back window 4 frame right jamb" center={[7275, 5575, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="window-frame-20" name="back window 4 frame mullion" center={[6000, 5575, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="wall-back-13" name="back wall pier 5" center={[7650, 5575, 1350]} size={[700, 150, 2700]} operation="new" />
    <box id="wall-right-1" name="right wall pier 1" center={[8075, -5233, 1350]} size={[150, 533, 2700]} operation="new" />
    <box id="wall-right-2" name="right wall under window 1" center={[8075, -3667, 425]} size={[150, 2600, 850]} operation="new" />
    <box id="wall-right-3" name="right wall over window 1" center={[8075, -3667, 2525]} size={[150, 2600, 350]} operation="new" />
    <box id="window-glass-5" name="right window 1 glass" center={[8075, -3667, 1600]} size={[8, 2600, 1500]} operation="new" />
    <box id="window-frame-21" name="right window 1 frame sill" center={[8075, -3667, 875]} size={[130, 2600, 50]} operation="new" />
    <box id="window-frame-22" name="right window 1 frame head" center={[8075, -3667, 2325]} size={[130, 2600, 50]} operation="new" />
    <box id="window-frame-23" name="right window 1 frame left jamb" center={[8075, -4942, 1600]} size={[130, 50, 1500]} operation="new" />
    <box id="window-frame-24" name="right window 1 frame right jamb" center={[8075, -2392, 1600]} size={[130, 50, 1500]} operation="new" />
    <box id="window-frame-25" name="right window 1 frame mullion" center={[8075, -3667, 1600]} size={[130, 50, 1500]} operation="new" />
    <box id="wall-right-4" name="right wall pier 2" center={[8075, -1833, 1350]} size={[150, 1067, 2700]} operation="new" />
    <box id="wall-right-5" name="right wall under window 2" center={[8075, 0, 425]} size={[150, 2600, 850]} operation="new" />
    <box id="wall-right-6" name="right wall over window 2" center={[8075, 0, 2525]} size={[150, 2600, 350]} operation="new" />
    <box id="window-glass-6" name="right window 2 glass" center={[8075, 0, 1600]} size={[8, 2600, 1500]} operation="new" />
    <box id="window-frame-26" name="right window 2 frame sill" center={[8075, 0, 875]} size={[130, 2600, 50]} operation="new" />
    <box id="window-frame-27" name="right window 2 frame head" center={[8075, 0, 2325]} size={[130, 2600, 50]} operation="new" />
    <box id="window-frame-28" name="right window 2 frame left jamb" center={[8075, -1275, 1600]} size={[130, 50, 1500]} operation="new" />
    <box id="window-frame-29" name="right window 2 frame right jamb" center={[8075, 1275, 1600]} size={[130, 50, 1500]} operation="new" />
    <box id="window-frame-30" name="right window 2 frame mullion" center={[8075, 0, 1600]} size={[130, 50, 1500]} operation="new" />
    <box id="wall-right-7" name="right wall pier 3" center={[8075, 1833, 1350]} size={[150, 1067, 2700]} operation="new" />
    <box id="wall-right-8" name="right wall under window 3" center={[8075, 3667, 425]} size={[150, 2600, 850]} operation="new" />
    <box id="wall-right-9" name="right wall over window 3" center={[8075, 3667, 2525]} size={[150, 2600, 350]} operation="new" />
    <box id="window-glass-7" name="right window 3 glass" center={[8075, 3667, 1600]} size={[8, 2600, 1500]} operation="new" />
    <box id="window-frame-31" name="right window 3 frame sill" center={[8075, 3667, 875]} size={[130, 2600, 50]} operation="new" />
    <box id="window-frame-32" name="right window 3 frame head" center={[8075, 3667, 2325]} size={[130, 2600, 50]} operation="new" />
    <box id="window-frame-33" name="right window 3 frame left jamb" center={[8075, 2392, 1600]} size={[130, 50, 1500]} operation="new" />
    <box id="window-frame-34" name="right window 3 frame right jamb" center={[8075, 4942, 1600]} size={[130, 50, 1500]} operation="new" />
    <box id="window-frame-35" name="right window 3 frame mullion" center={[8075, 3667, 1600]} size={[130, 50, 1500]} operation="new" />
    <box id="wall-right-10" name="right wall pier 4" center={[8075, 5233, 1350]} size={[150, 533, 2700]} operation="new" />
    <externalPart id="blind-1" name="back window 1 blind" fileName="cloud://home/user-commandagi/assets/objaverse/000-138/883b037fccfd48d1910e1c1b799381c5.glb" importer="glb" placement={{ position: [-7594.617, 6531.411, 948.118], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.018929 }} operation="new" />
    <externalPart id="blind-2" name="back window 2 blind" fileName="cloud://home/user-commandagi/assets/objaverse/000-138/883b037fccfd48d1910e1c1b799381c5.glb" importer="glb" placement={{ position: [-3594.617, 6531.411, 948.118], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.018929 }} operation="new" />
    <externalPart id="blind-3" name="back window 3 blind" fileName="cloud://home/user-commandagi/assets/objaverse/000-138/883b037fccfd48d1910e1c1b799381c5.glb" importer="glb" placement={{ position: [405.383, 6531.411, 948.118], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.018929 }} operation="new" />
    <externalPart id="blind-4" name="back window 4 blind" fileName="cloud://home/user-commandagi/assets/objaverse/000-138/883b037fccfd48d1910e1c1b799381c5.glb" importer="glb" placement={{ position: [4405.383, 6531.411, 948.118], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.018929 }} operation="new" />
    <externalPart id="blind-5" name="right window 1 blind" fileName="cloud://home/user-commandagi/assets/objaverse/000-138/883b037fccfd48d1910e1c1b799381c5.glb" importer="glb" placement={{ position: [6908.589, -5261.283, 948.118], quaternion: [0.5, 0.5, 0.5, 0.5], scale: 0.018929 }} operation="new" />
    <externalPart id="blind-6" name="right window 2 blind" fileName="cloud://home/user-commandagi/assets/objaverse/000-138/883b037fccfd48d1910e1c1b799381c5.glb" importer="glb" placement={{ position: [6908.589, -1594.617, 948.118], quaternion: [0.5, 0.5, 0.5, 0.5], scale: 0.018929 }} operation="new" />
    <externalPart id="blind-7" name="right window 3 blind" fileName="cloud://home/user-commandagi/assets/objaverse/000-138/883b037fccfd48d1910e1c1b799381c5.glb" importer="glb" placement={{ position: [6908.589, 2072.05, 948.118], quaternion: [0.5, 0.5, 0.5, 0.5], scale: 0.018929 }} operation="new" />
    <externalPart id="cubicle-1" name="cubicle A1" fileName="cloud://home/user-commandagi/assets/objaverse/000-012/01949b54397b49e890c236a1c8f0f983.glb" importer="glb" placement={{ position: [-5400, -2400, 915], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.58631 }} operation="new" />
    <externalPart id="telephone-1" name="telephone A1" fileName="cloud://home/user-commandagi/assets/objaverse/000-012/f6dbff10bac748acbda37f4ad3318a56.glb" importer="glb" placement={{ position: [-4554.522, -2918.764, 589.098], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.60976 }} operation="new" />
    <externalPart id="papers-1" name="papers A1" fileName="cloud://home/user-commandagi/assets/polyhaven/models/office_notepads/1k/office_notepads_1k.gltf" importer="gltf" placement={{ position: [-5665.733, -2959.91, 698], quaternion: [-0.0370071, 0.7061377, 0.7061377, -0.0370071], scale: 1 }} operation="new" />
    <externalPart id="chair-1" name="stool A1" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_stool_02/1k/metal_stool_02_1k.gltf" importer="gltf" placement={{ position: [-5142.05, -2120.65, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.99978 }} operation="new" />
    <externalPart id="cubicle-2" name="cubicle A2" fileName="cloud://home/user-commandagi/assets/objaverse/000-012/01949b54397b49e890c236a1c8f0f983.glb" importer="glb" placement={{ position: [-3000, -2400, 915], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.58631 }} operation="new" />
    <externalPart id="telephone-2" name="telephone A2" fileName="cloud://home/user-commandagi/assets/objaverse/000-012/f6dbff10bac748acbda37f4ad3318a56.glb" importer="glb" placement={{ position: [-2154.522, -2918.764, 589.098], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.60976 }} operation="new" />
    <externalPart id="papers-2" name="papers A2" fileName="cloud://home/user-commandagi/assets/polyhaven/models/office_notepads/1k/office_notepads_1k.gltf" importer="gltf" placement={{ position: [-3265.733, -2959.91, 698], quaternion: [-0.0370071, 0.7061377, 0.7061377, -0.0370071], scale: 1 }} operation="new" />
    <externalPart id="chair-2" name="stool A2" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_stool_02/1k/metal_stool_02_1k.gltf" importer="gltf" placement={{ position: [-2742.05, -2120.65, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.99978 }} operation="new" />
    <externalPart id="cubicle-3" name="cubicle A3" fileName="cloud://home/user-commandagi/assets/objaverse/000-012/01949b54397b49e890c236a1c8f0f983.glb" importer="glb" placement={{ position: [-600, -2400, 915], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.58631 }} operation="new" />
    <externalPart id="telephone-3" name="telephone A3" fileName="cloud://home/user-commandagi/assets/objaverse/000-012/f6dbff10bac748acbda37f4ad3318a56.glb" importer="glb" placement={{ position: [245.478, -2918.764, 589.098], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.60976 }} operation="new" />
    <externalPart id="papers-3" name="papers A3" fileName="cloud://home/user-commandagi/assets/polyhaven/models/office_notepads/1k/office_notepads_1k.gltf" importer="gltf" placement={{ position: [-865.733, -2959.91, 698], quaternion: [-0.0370071, 0.7061377, 0.7061377, -0.0370071], scale: 1 }} operation="new" />
    <externalPart id="chair-3" name="stool A3" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_stool_02/1k/metal_stool_02_1k.gltf" importer="gltf" placement={{ position: [-342.05, -2120.65, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.99978 }} operation="new" />
    <externalPart id="cubicle-4" name="cubicle A4" fileName="cloud://home/user-commandagi/assets/objaverse/000-012/01949b54397b49e890c236a1c8f0f983.glb" importer="glb" placement={{ position: [1800, -2400, 915], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.58631 }} operation="new" />
    <externalPart id="computer-4" name="computer A4" fileName="cloud://home/user-commandagi/assets/objaverse/000-019/b943e06de72c4b2b9ac6b9d7ca813f8f.glb" importer="glb" placement={{ position: [2053.388, -2736.757, -7351.744], quaternion: [0.5, 0.5, 0.5, 0.5], scale: 0.54316 }} operation="new" />
    <externalPart id="telephone-4" name="telephone A4" fileName="cloud://home/user-commandagi/assets/objaverse/000-012/f6dbff10bac748acbda37f4ad3318a56.glb" importer="glb" placement={{ position: [2645.478, -2918.764, 589.098], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.60976 }} operation="new" />
    <externalPart id="papers-4" name="papers A4" fileName="cloud://home/user-commandagi/assets/polyhaven/models/office_notepads/1k/office_notepads_1k.gltf" importer="gltf" placement={{ position: [1534.267, -2959.91, 698], quaternion: [-0.0370071, 0.7061377, 0.7061377, -0.0370071], scale: 1 }} operation="new" />
    <externalPart id="chair-4" name="chair A4" fileName="cloud://home/user-commandagi/assets/objaverse/000-009/c55d1fbcc0aa4538b31d1acf43cb0825.glb" importer="glb" placement={{ position: [2057.978, -2159.291, -0.83], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.69137 }} operation="new" />
    <externalPart id="cubicle-5" name="cubicle A5" fileName="cloud://home/user-commandagi/assets/objaverse/000-012/01949b54397b49e890c236a1c8f0f983.glb" importer="glb" placement={{ position: [4200, -2400, 915], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.58631 }} operation="new" />
    <externalPart id="computer-5" name="computer A5" fileName="cloud://home/user-commandagi/assets/objaverse/000-019/b943e06de72c4b2b9ac6b9d7ca813f8f.glb" importer="glb" placement={{ position: [4453.388, -2736.757, -7351.744], quaternion: [0.5, 0.5, 0.5, 0.5], scale: 0.54316 }} operation="new" />
    <externalPart id="telephone-5" name="telephone A5" fileName="cloud://home/user-commandagi/assets/objaverse/000-012/f6dbff10bac748acbda37f4ad3318a56.glb" importer="glb" placement={{ position: [5045.478, -2918.764, 589.098], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.60976 }} operation="new" />
    <externalPart id="papers-5" name="papers A5" fileName="cloud://home/user-commandagi/assets/polyhaven/models/office_notepads/1k/office_notepads_1k.gltf" importer="gltf" placement={{ position: [3934.267, -2959.91, 698], quaternion: [-0.0370071, 0.7061377, 0.7061377, -0.0370071], scale: 1 }} operation="new" />
    <externalPart id="chair-5" name="chair A5" fileName="cloud://home/user-commandagi/assets/objaverse/000-009/c55d1fbcc0aa4538b31d1acf43cb0825.glb" importer="glb" placement={{ position: [4457.978, -2159.291, -0.83], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.69137 }} operation="new" />
    <externalPart id="cubicle-6" name="cubicle B1" fileName="cloud://home/user-commandagi/assets/objaverse/000-012/01949b54397b49e890c236a1c8f0f983.glb" importer="glb" placement={{ position: [-5400, 2400, 915], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.58631 }} operation="new" />
    <externalPart id="computer-6" name="computer B1" fileName="cloud://home/user-commandagi/assets/objaverse/000-019/b943e06de72c4b2b9ac6b9d7ca813f8f.glb" importer="glb" placement={{ position: [-5653.388, 2736.757, -7351.744], quaternion: [0.5, -0.5, -0.5, 0.5], scale: 0.54316 }} operation="new" />
    <externalPart id="telephone-6" name="telephone B1" fileName="cloud://home/user-commandagi/assets/objaverse/000-012/f6dbff10bac748acbda37f4ad3318a56.glb" importer="glb" placement={{ position: [-6245.478, 2918.764, 589.098], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.60976 }} operation="new" />
    <externalPart id="papers-6" name="papers B1" fileName="cloud://home/user-commandagi/assets/polyhaven/models/office_notepads/1k/office_notepads_1k.gltf" importer="gltf" placement={{ position: [-5134.267, 2959.91, 698], quaternion: [0.7061377, 0.0370071, 0.0370071, 0.7061377], scale: 1 }} operation="new" />
    <externalPart id="chair-6" name="chair B1" fileName="cloud://home/user-commandagi/assets/objaverse/000-009/c55d1fbcc0aa4538b31d1acf43cb0825.glb" importer="glb" placement={{ position: [-5657.978, 2159.291, -0.83], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.69137 }} operation="new" />
    <externalPart id="cubicle-7" name="cubicle B2" fileName="cloud://home/user-commandagi/assets/objaverse/000-012/01949b54397b49e890c236a1c8f0f983.glb" importer="glb" placement={{ position: [-3000, 2400, 915], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.58631 }} operation="new" />
    <externalPart id="telephone-7" name="telephone B2" fileName="cloud://home/user-commandagi/assets/objaverse/000-012/f6dbff10bac748acbda37f4ad3318a56.glb" importer="glb" placement={{ position: [-3845.478, 2918.764, 589.098], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.60976 }} operation="new" />
    <externalPart id="papers-7" name="papers B2" fileName="cloud://home/user-commandagi/assets/polyhaven/models/office_notepads/1k/office_notepads_1k.gltf" importer="gltf" placement={{ position: [-2734.267, 2959.91, 698], quaternion: [0.7061377, 0.0370071, 0.0370071, 0.7061377], scale: 1 }} operation="new" />
    <externalPart id="chair-7" name="stool B2" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_stool_02/1k/metal_stool_02_1k.gltf" importer="gltf" placement={{ position: [-3258.05, 2123.35, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.99978 }} operation="new" />
    <externalPart id="cubicle-8" name="cubicle B3" fileName="cloud://home/user-commandagi/assets/objaverse/000-012/01949b54397b49e890c236a1c8f0f983.glb" importer="glb" placement={{ position: [-600, 2400, 915], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.58631 }} operation="new" />
    <externalPart id="computer-8" name="computer B3" fileName="cloud://home/user-commandagi/assets/objaverse/000-019/b943e06de72c4b2b9ac6b9d7ca813f8f.glb" importer="glb" placement={{ position: [-853.388, 2736.757, -7351.744], quaternion: [0.5, -0.5, -0.5, 0.5], scale: 0.54316 }} operation="new" />
    <externalPart id="telephone-8" name="telephone B3" fileName="cloud://home/user-commandagi/assets/objaverse/000-012/f6dbff10bac748acbda37f4ad3318a56.glb" importer="glb" placement={{ position: [-1445.478, 2918.764, 589.098], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.60976 }} operation="new" />
    <externalPart id="papers-8" name="papers B3" fileName="cloud://home/user-commandagi/assets/polyhaven/models/office_notepads/1k/office_notepads_1k.gltf" importer="gltf" placement={{ position: [-334.267, 2959.91, 698], quaternion: [0.7061377, 0.0370071, 0.0370071, 0.7061377], scale: 1 }} operation="new" />
    <externalPart id="chair-8" name="chair B3" fileName="cloud://home/user-commandagi/assets/objaverse/000-009/c55d1fbcc0aa4538b31d1acf43cb0825.glb" importer="glb" placement={{ position: [-857.978, 2159.291, -0.83], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.69137 }} operation="new" />
    <externalPart id="cubicle-9" name="cubicle B4" fileName="cloud://home/user-commandagi/assets/objaverse/000-012/01949b54397b49e890c236a1c8f0f983.glb" importer="glb" placement={{ position: [1800, 2400, 915], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.58631 }} operation="new" />
    <externalPart id="computer-9" name="computer B4" fileName="cloud://home/user-commandagi/assets/objaverse/000-019/b943e06de72c4b2b9ac6b9d7ca813f8f.glb" importer="glb" placement={{ position: [1546.612, 2736.757, -7351.744], quaternion: [0.5, -0.5, -0.5, 0.5], scale: 0.54316 }} operation="new" />
    <externalPart id="telephone-9" name="telephone B4" fileName="cloud://home/user-commandagi/assets/objaverse/000-012/f6dbff10bac748acbda37f4ad3318a56.glb" importer="glb" placement={{ position: [954.522, 2918.764, 589.098], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.60976 }} operation="new" />
    <externalPart id="papers-9" name="papers B4" fileName="cloud://home/user-commandagi/assets/polyhaven/models/office_notepads/1k/office_notepads_1k.gltf" importer="gltf" placement={{ position: [2065.733, 2959.91, 698], quaternion: [0.7061377, 0.0370071, 0.0370071, 0.7061377], scale: 1 }} operation="new" />
    <externalPart id="chair-9" name="chair B4" fileName="cloud://home/user-commandagi/assets/objaverse/000-009/c55d1fbcc0aa4538b31d1acf43cb0825.glb" importer="glb" placement={{ position: [1542.022, 2159.291, -0.83], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.69137 }} operation="new" />
    <externalPart id="cubicle-10" name="cubicle B5" fileName="cloud://home/user-commandagi/assets/objaverse/000-012/01949b54397b49e890c236a1c8f0f983.glb" importer="glb" placement={{ position: [4200, 2400, 915], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.58631 }} operation="new" />
    <externalPart id="computer-10" name="computer B5" fileName="cloud://home/user-commandagi/assets/objaverse/000-019/b943e06de72c4b2b9ac6b9d7ca813f8f.glb" importer="glb" placement={{ position: [3946.612, 2736.757, -7351.744], quaternion: [0.5, -0.5, -0.5, 0.5], scale: 0.54316 }} operation="new" />
    <externalPart id="telephone-10" name="telephone B5" fileName="cloud://home/user-commandagi/assets/objaverse/000-012/f6dbff10bac748acbda37f4ad3318a56.glb" importer="glb" placement={{ position: [3354.522, 2918.764, 589.098], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.60976 }} operation="new" />
    <externalPart id="papers-10" name="papers B5" fileName="cloud://home/user-commandagi/assets/polyhaven/models/office_notepads/1k/office_notepads_1k.gltf" importer="gltf" placement={{ position: [4465.733, 2959.91, 698], quaternion: [0.7061377, 0.0370071, 0.0370071, 0.7061377], scale: 1 }} operation="new" />
    <externalPart id="chair-10" name="chair B5" fileName="cloud://home/user-commandagi/assets/objaverse/000-009/c55d1fbcc0aa4538b31d1acf43cb0825.glb" importer="glb" placement={{ position: [3942.022, 2159.291, -0.83], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.69137 }} operation="new" />
    <externalPart id="cabinet-1" name="filing cabinet 1" fileName="cloud://home/user-commandagi/assets/objaverse/000-010/3716f3bbb40e4933b470398e7a8284a3.glb" importer="glb" placement={{ position: [-7620, -1800, 660], quaternion: [0.5, -0.5, -0.5, 0.5], scale: 0.66 }} operation="new" />
    <externalPart id="cabinet-2" name="filing cabinet 2" fileName="cloud://home/user-commandagi/assets/objaverse/000-010/3716f3bbb40e4933b470398e7a8284a3.glb" importer="glb" placement={{ position: [-7620, -1080, 660], quaternion: [0.5, -0.5, -0.5, 0.5], scale: 0.66 }} operation="new" />
    <externalPart id="cabinet-3" name="filing cabinet 3" fileName="cloud://home/user-commandagi/assets/objaverse/000-010/3716f3bbb40e4933b470398e7a8284a3.glb" importer="glb" placement={{ position: [-7620, -360, 660], quaternion: [0.5, -0.5, -0.5, 0.5], scale: 0.66 }} operation="new" />
    <externalPart id="cabinet-4" name="filing cabinet 4" fileName="cloud://home/user-commandagi/assets/objaverse/000-010/3716f3bbb40e4933b470398e7a8284a3.glb" importer="glb" placement={{ position: [-7620, 360, 660], quaternion: [0.5, -0.5, -0.5, 0.5], scale: 0.66 }} operation="new" />
    <externalPart id="water-cooler-1" name="water cooler" fileName="cloud://home/user-commandagi/assets/objaverse/000-097/e4f60c5558eb458d84cf561e6d144fda.glb" importer="glb" placement={{ position: [-7979.48, -3598.244, 0], quaternion: [0.5, -0.5, -0.5, 0.5], scale: 0.7507 }} operation="new" />
    <externalPart id="coat-stand-1" name="coat stand" fileName="cloud://home/user-commandagi/assets/objaverse/000-017/cb8fc6499d694c789550fe829e573887.glb" importer="glb" placement={{ position: [-6201.54, -5046.179, 800.065], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.23517 }} operation="new" />
    <externalPart id="clock-1" name="wall clock" fileName="cloud://home/user-commandagi/assets/polyhaven/models/wall_clock/1k/wall_clock_1k.gltf" importer="gltf" placement={{ position: [-7998.6, 1480, 2310.2], quaternion: [0.5, 0.5, 0.5, 0.5], scale: 1 }} operation="new" />
    <externalPart id="extinguisher-1" name="fire extinguisher" fileName="cloud://home/user-commandagi/assets/polyhaven/models/korean_fire_extinguisher_01/1k/korean_fire_extinguisher_01_1k.gltf" importer="gltf" placement={{ position: [-1000, -5239.5, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="fire-alarm-1" name="fire alarm" fileName="cloud://home/user-commandagi/assets/polyhaven/models/fire_alarm/1k/fire_alarm_1k.gltf" importer="gltf" placement={{ position: [-7993.55, -4900, 1577.4], quaternion: [0.5, 0.5, 0.5, 0.5], scale: 1 }} operation="new" />
    <externalPart id="desk-1" name="printer desk" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_office_desk/1k/metal_office_desk_1k.gltf" importer="gltf" placement={{ position: [3900, -4945.5, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="dot-matrix-printer-1" name="dot-matrix printer" fileName="cloud://home/user-commandagi/assets/objaverse/000-104/f7bf859023544e91ab622a8f18862ecf.glb" importer="glb" placement={{ position: [3643.819, -4928.141, 880.467], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 1.005 }} operation="new" />
    <externalPart id="box-1" name="box of fanfold paper" fileName="cloud://home/user-commandagi/assets/polyhaven/models/cardboard_box_01/1k/cardboard_box_01_1k.gltf" importer="gltf" placement={{ position: [4399.018, -4917.744, 786.677], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.98191 }} operation="new" />
    <externalPart id="photocopier-1" name="photocopier" fileName="cloud://home/user-commandagi/assets/objaverse/000-095/3d9bd04e9e8e497c9bb51d5d326f1cbe.glb" importer="glb" placement={{ position: [6900, -4995.651, -2.127], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.21266 }} operation="new" />
    <externalPart id="table-1" name="television table" fileName="cloud://home/user-commandagi/assets/polyhaven/models/side_table_01/1k/side_table_01_1k.gltf" importer="gltf" placement={{ position: [6900, 600, 2.4], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="television-1" name="television" fileName="cloud://home/user-commandagi/assets/polyhaven/models/Television_01/1k/Television_01_1k.gltf" importer="gltf" placement={{ position: [6877, 600, 542], quaternion: [0.5, -0.5, -0.5, 0.5], scale: 1 }} operation="new" />
    <externalPart id="plant-1" name="plant by the back right corner" fileName="cloud://home/user-commandagi/assets/polyhaven/models/potted_plant_01/1k/potted_plant_01_1k.gltf" importer="gltf" placement={{ position: [7594.7, 4853.1, 13.7], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="plant-2" name="plant by the back left corner" fileName="cloud://home/user-commandagi/assets/polyhaven/models/potted_plant_02/1k/potted_plant_02_1k.gltf" importer="gltf" placement={{ position: [-7453.9, 4808.4, -0.1], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="light-1" name="ceiling light A1" fileName="cloud://home/user-commandagi/assets/objaverse/000-059/8b8e83f1e44e4f63a3deeba703198474.glb" importer="glb" placement={{ position: [-4800, -3800, 3181.529], quaternion: [0.5, 0.5, -0.5, -0.5], scale: 71.839 }} operation="new" />
    <externalPart id="light-2" name="ceiling light A2" fileName="cloud://home/user-commandagi/assets/objaverse/000-059/8b8e83f1e44e4f63a3deeba703198474.glb" importer="glb" placement={{ position: [-1600, -3800, 3181.529], quaternion: [0.5, 0.5, -0.5, -0.5], scale: 71.839 }} operation="new" />
    <externalPart id="light-3" name="ceiling light A3" fileName="cloud://home/user-commandagi/assets/objaverse/000-059/8b8e83f1e44e4f63a3deeba703198474.glb" importer="glb" placement={{ position: [1600, -3800, 3181.529], quaternion: [0.5, 0.5, -0.5, -0.5], scale: 71.839 }} operation="new" />
    <externalPart id="light-4" name="ceiling light A4" fileName="cloud://home/user-commandagi/assets/objaverse/000-059/8b8e83f1e44e4f63a3deeba703198474.glb" importer="glb" placement={{ position: [4800, -3800, 3181.529], quaternion: [0.5, 0.5, -0.5, -0.5], scale: 71.839 }} operation="new" />
    <externalPart id="light-5" name="ceiling light B1" fileName="cloud://home/user-commandagi/assets/objaverse/000-059/8b8e83f1e44e4f63a3deeba703198474.glb" importer="glb" placement={{ position: [-4800, 0, 3181.529], quaternion: [0.5, 0.5, -0.5, -0.5], scale: 71.839 }} operation="new" />
    <externalPart id="light-6" name="ceiling light B2" fileName="cloud://home/user-commandagi/assets/objaverse/000-059/8b8e83f1e44e4f63a3deeba703198474.glb" importer="glb" placement={{ position: [-1600, 0, 3181.529], quaternion: [0.5, 0.5, -0.5, -0.5], scale: 71.839 }} operation="new" />
    <externalPart id="light-7" name="ceiling light B3" fileName="cloud://home/user-commandagi/assets/objaverse/000-059/8b8e83f1e44e4f63a3deeba703198474.glb" importer="glb" placement={{ position: [1600, 0, 3181.529], quaternion: [0.5, 0.5, -0.5, -0.5], scale: 71.839 }} operation="new" />
    <externalPart id="light-8" name="ceiling light B4" fileName="cloud://home/user-commandagi/assets/objaverse/000-059/8b8e83f1e44e4f63a3deeba703198474.glb" importer="glb" placement={{ position: [4800, 0, 3181.529], quaternion: [0.5, 0.5, -0.5, -0.5], scale: 71.839 }} operation="new" />
    <externalPart id="light-9" name="ceiling light C1" fileName="cloud://home/user-commandagi/assets/objaverse/000-059/8b8e83f1e44e4f63a3deeba703198474.glb" importer="glb" placement={{ position: [-4800, 3800, 3181.529], quaternion: [0.5, 0.5, -0.5, -0.5], scale: 71.839 }} operation="new" />
    <externalPart id="light-10" name="ceiling light C2" fileName="cloud://home/user-commandagi/assets/objaverse/000-059/8b8e83f1e44e4f63a3deeba703198474.glb" importer="glb" placement={{ position: [-1600, 3800, 3181.529], quaternion: [0.5, 0.5, -0.5, -0.5], scale: 71.839 }} operation="new" />
    <externalPart id="light-11" name="ceiling light C3" fileName="cloud://home/user-commandagi/assets/objaverse/000-059/8b8e83f1e44e4f63a3deeba703198474.glb" importer="glb" placement={{ position: [1600, 3800, 3181.529], quaternion: [0.5, 0.5, -0.5, -0.5], scale: 71.839 }} operation="new" />
    <externalPart id="light-12" name="ceiling light C4" fileName="cloud://home/user-commandagi/assets/objaverse/000-059/8b8e83f1e44e4f63a3deeba703198474.glb" importer="glb" placement={{ position: [4800, 3800, 3181.529], quaternion: [0.5, 0.5, -0.5, -0.5], scale: 71.839 }} operation="new" />

    <unit id="ws-ana" name="Workstation A1 (Accounting Ledger)" device="cloud://home/user-commandagi/global/devices/generic-computer/definition.tsx" position={[-5142,-2772,698]} rotation={3.1416} channels={[{ id: "computer", config: { platform: "ubuntu", template: "agent-desktop", starts_with: "terminal" } }]} />
    <unit id="ws-dev" name="Workstation A2 (Inventory Control)" device="cloud://home/user-commandagi/global/devices/generic-computer/definition.tsx" position={[-2742,-2772,698]} rotation={3.1416} channels={[{ id: "computer", config: { platform: "ubuntu", template: "agent-desktop", starts_with: "terminal" } }]} />
    <unit id="ws-ben" name="Workstation A3 (Production Scheduling)" device="cloud://home/user-commandagi/global/devices/generic-computer/definition.tsx" position={[-342,-2772,698]} rotation={3.1416} channels={[{ id: "computer", config: { platform: "windows", template: "agent-desktop", starts_with: "office" } }]} />
    <unit id="ws-cleo" name="Workstation B2 (Order Processing)" device="cloud://home/user-commandagi/global/devices/generic-computer/definition.tsx" position={[-3258,2772,698]} rotation={0} channels={[{ id: "computer", config: { platform: "windows", template: "agent-desktop", starts_with: "office" } }]} />
    <body id="floor-1" name="floor" engineering={{ material: "CONCRETE-DENSE" }} material={{"color":"#dfe3ea", "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/jersey_melange/1k/textures/jersey_melange_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/jersey_melange/1k/textures/jersey_melange_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/jersey_melange/1k/textures/jersey_melange_arm_1k.jpg", "ao":"cloud://home/user-commandagi/assets/polyhaven/textures/jersey_melange/1k/textures/jersey_melange_arm_1k.jpg", "size":[700, 700]}}} />
    <body id="ceiling-1" name="ceiling" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#efede6", "roughness":0.95, "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/tiled_floor_001/1k/textures/tiled_floor_001_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/tiled_floor_001/1k/textures/tiled_floor_001_rough_1k.jpg", "size":[6000, 3000]}}} />
    <body id="wall-front-1" name="front wall" engineering={{ material: "PLASTERBOARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_rough_1k.jpg", "size":[2000, 2000]}}} />
    <body id="wall-left-1" name="left wall" engineering={{ material: "PLASTERBOARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_rough_1k.jpg", "size":[2000, 2000]}}} />
    <body id="wall-back-1" name="back wall pier 1" engineering={{ material: "PLASTERBOARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_rough_1k.jpg", "size":[2000, 2000]}}} />
    <body id="wall-back-2" name="back wall under window 1" engineering={{ material: "PLASTERBOARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_rough_1k.jpg", "size":[2000, 2000]}}} />
    <body id="wall-back-3" name="back wall over window 1" engineering={{ material: "PLASTERBOARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_rough_1k.jpg", "size":[2000, 2000]}}} />
    <body id="window-glass-1" name="back window 1 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-1" name="back window 1 frame sill" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-2" name="back window 1 frame head" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-3" name="back window 1 frame left jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-4" name="back window 1 frame right jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-5" name="back window 1 frame mullion" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="wall-back-4" name="back wall pier 2" engineering={{ material: "PLASTERBOARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_rough_1k.jpg", "size":[2000, 2000]}}} />
    <body id="wall-back-5" name="back wall under window 2" engineering={{ material: "PLASTERBOARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_rough_1k.jpg", "size":[2000, 2000]}}} />
    <body id="wall-back-6" name="back wall over window 2" engineering={{ material: "PLASTERBOARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_rough_1k.jpg", "size":[2000, 2000]}}} />
    <body id="window-glass-2" name="back window 2 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-6" name="back window 2 frame sill" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-7" name="back window 2 frame head" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-8" name="back window 2 frame left jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-9" name="back window 2 frame right jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-10" name="back window 2 frame mullion" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="wall-back-7" name="back wall pier 3" engineering={{ material: "PLASTERBOARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_rough_1k.jpg", "size":[2000, 2000]}}} />
    <body id="wall-back-8" name="back wall under window 3" engineering={{ material: "PLASTERBOARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_rough_1k.jpg", "size":[2000, 2000]}}} />
    <body id="wall-back-9" name="back wall over window 3" engineering={{ material: "PLASTERBOARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_rough_1k.jpg", "size":[2000, 2000]}}} />
    <body id="window-glass-3" name="back window 3 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-11" name="back window 3 frame sill" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-12" name="back window 3 frame head" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-13" name="back window 3 frame left jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-14" name="back window 3 frame right jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-15" name="back window 3 frame mullion" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="wall-back-10" name="back wall pier 4" engineering={{ material: "PLASTERBOARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_rough_1k.jpg", "size":[2000, 2000]}}} />
    <body id="wall-back-11" name="back wall under window 4" engineering={{ material: "PLASTERBOARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_rough_1k.jpg", "size":[2000, 2000]}}} />
    <body id="wall-back-12" name="back wall over window 4" engineering={{ material: "PLASTERBOARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_rough_1k.jpg", "size":[2000, 2000]}}} />
    <body id="window-glass-4" name="back window 4 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-16" name="back window 4 frame sill" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-17" name="back window 4 frame head" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-18" name="back window 4 frame left jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-19" name="back window 4 frame right jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-20" name="back window 4 frame mullion" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="wall-back-13" name="back wall pier 5" engineering={{ material: "PLASTERBOARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_rough_1k.jpg", "size":[2000, 2000]}}} />
    <body id="wall-right-1" name="right wall pier 1" engineering={{ material: "PLASTERBOARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_rough_1k.jpg", "size":[2000, 2000]}}} />
    <body id="wall-right-2" name="right wall under window 1" engineering={{ material: "PLASTERBOARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_rough_1k.jpg", "size":[2000, 2000]}}} />
    <body id="wall-right-3" name="right wall over window 1" engineering={{ material: "PLASTERBOARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_rough_1k.jpg", "size":[2000, 2000]}}} />
    <body id="window-glass-5" name="right window 1 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-21" name="right window 1 frame sill" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-22" name="right window 1 frame head" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-23" name="right window 1 frame left jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-24" name="right window 1 frame right jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-25" name="right window 1 frame mullion" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="wall-right-4" name="right wall pier 2" engineering={{ material: "PLASTERBOARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_rough_1k.jpg", "size":[2000, 2000]}}} />
    <body id="wall-right-5" name="right wall under window 2" engineering={{ material: "PLASTERBOARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_rough_1k.jpg", "size":[2000, 2000]}}} />
    <body id="wall-right-6" name="right wall over window 2" engineering={{ material: "PLASTERBOARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_rough_1k.jpg", "size":[2000, 2000]}}} />
    <body id="window-glass-6" name="right window 2 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-26" name="right window 2 frame sill" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-27" name="right window 2 frame head" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-28" name="right window 2 frame left jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-29" name="right window 2 frame right jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-30" name="right window 2 frame mullion" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="wall-right-7" name="right wall pier 3" engineering={{ material: "PLASTERBOARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_rough_1k.jpg", "size":[2000, 2000]}}} />
    <body id="wall-right-8" name="right wall under window 3" engineering={{ material: "PLASTERBOARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_rough_1k.jpg", "size":[2000, 2000]}}} />
    <body id="wall-right-9" name="right wall over window 3" engineering={{ material: "PLASTERBOARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_rough_1k.jpg", "size":[2000, 2000]}}} />
    <body id="window-glass-7" name="right window 3 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-31" name="right window 3 frame sill" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-32" name="right window 3 frame head" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-33" name="right window 3 frame left jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-34" name="right window 3 frame right jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-35" name="right window 3 frame mullion" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="wall-right-10" name="right wall pier 4" engineering={{ material: "PLASTERBOARD" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/beige_wall_001/1k/textures/beige_wall_001_rough_1k.jpg", "size":[2000, 2000]}}} />
    <body id="cubicle-1" name="cubicle A1" engineering={{ material: "PLASTERBOARD" }} />
    <body id="chair-1" name="stool A1" engineering={{ material: "NYLON-6-6" }} />
    <body id="cubicle-2" name="cubicle A2" engineering={{ material: "PLASTERBOARD" }} />
    <body id="chair-2" name="stool A2" engineering={{ material: "NYLON-6-6" }} />
    <body id="cubicle-3" name="cubicle A3" engineering={{ material: "PLASTERBOARD" }} />
    <body id="chair-3" name="stool A3" engineering={{ material: "NYLON-6-6" }} />
    <body id="cubicle-4" name="cubicle A4" engineering={{ material: "PLASTERBOARD" }} />
    <body id="chair-4" name="chair A4" engineering={{ material: "NYLON-6-6" }} />
    <body id="cubicle-5" name="cubicle A5" engineering={{ material: "PLASTERBOARD" }} />
    <body id="chair-5" name="chair A5" engineering={{ material: "NYLON-6-6" }} />
    <body id="cubicle-6" name="cubicle B1" engineering={{ material: "PLASTERBOARD" }} />
    <body id="chair-6" name="chair B1" engineering={{ material: "NYLON-6-6" }} />
    <body id="cubicle-7" name="cubicle B2" engineering={{ material: "PLASTERBOARD" }} />
    <body id="chair-7" name="stool B2" engineering={{ material: "NYLON-6-6" }} />
    <body id="cubicle-8" name="cubicle B3" engineering={{ material: "PLASTERBOARD" }} />
    <body id="chair-8" name="chair B3" engineering={{ material: "NYLON-6-6" }} />
    <body id="cubicle-9" name="cubicle B4" engineering={{ material: "PLASTERBOARD" }} />
    <body id="chair-9" name="chair B4" engineering={{ material: "NYLON-6-6" }} />
    <body id="cubicle-10" name="cubicle B5" engineering={{ material: "PLASTERBOARD" }} />
    <body id="chair-10" name="chair B5" engineering={{ material: "NYLON-6-6" }} />
    <body id="cabinet-1" name="filing cabinet 1" engineering={{ material: "S235JR" }} />
    <body id="cabinet-2" name="filing cabinet 2" engineering={{ material: "S235JR" }} />
    <body id="cabinet-3" name="filing cabinet 3" engineering={{ material: "S235JR" }} />
    <body id="cabinet-4" name="filing cabinet 4" engineering={{ material: "S235JR" }} />
    <body id="desk-1" name="printer desk" engineering={{ material: "S235JR" }} />
  </part>
);
