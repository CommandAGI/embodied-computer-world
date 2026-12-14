// office-1970s: An office of the 1970s. A design in code; its runs are simulated.
// The room is box features whose bodies say what they are made of (engineering.material: a grade of the materials
// tables, global/materials/building.csv, from which the simulation takes density and friction) and how they look
// (material.maps: Poly Haven's CC0 texture sets, read by address). Everything in it is a model placed from the Library
// by address; nothing is drawn from primitives but the room's own slabs, the glass and the window frames. Each model
// stands on what holds it at the height measured from that model's mesh.
// It opens on a camera at eye height, from the front left corner by the water cooler, across the rows of steel desks to the manager's desk by the windows: eye [-6600, -4600, 1600] mm, looking at [1750, 1200, 900].
//
// People (8): human avatars (cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx) dressed for the
// decade, each run by its humanoid routine (a policy of the scene, docs/formats.md § a person in the scene); the
// scene agent Guide may take fay over. They move only by their joints' torques and their contacts (balance: "joints"):
// the clerks start seated in their chairs (their entry's starting joints), their hips on the seat, their lower back
// on the backrest and their feet on the floor, nothing holding them; each clerk works at their desk and the standing
// staff remain at their stations. scripts/sim/seated.mjs checks the clerks; scripts/sim/feet-on-floor.mjs the others.
//   ana: seated facing the desk (+y) in the chair at [-1950, -3280] mm, types at the IBM Selectric on steel desk A2
//   ben: seated facing the desk (+y) in the chair at [5320, -3330] mm, writes on the notepad on steel desk A4
//   cleo: seated facing the desk (+y) in the chair at [5420, -468] mm, writes on the notepad on steel desk B4
//   dev: seated facing the desk (+y) in the chair at [-1620, -518] mm, reads the binder on steel desk B2, turning a page every 7 s
//   eli: seated facing the desk (+y) in the chair at [-1860, 2456] mm, types at the manual typewriter on steel desk C2
//   fay: stands at the water cooler, looking at it
//   gus: stands and talks with hana
//   hana: stands and talks with gus
// A chair a clerk sits in is the Library's steel-framed office chair, its seat set to the sitter's height and fixed on
// the carpet; the rest are free.
//
// Walking aisles, clear of furniture:
//   the front cross aisle, y = -4700 to -3800, x = -7000 to 7500
//   three aisles between the desk columns, x = -3500, 0 and 3500 (1.4 m wide), y = -4700 to 4300
//   the back aisle under the windows, y = 3900 to 5200
//
// Models (each placed by its address; a CC BY 4.0 model credits its author):
//   assets/polyhaven/models/metal_office_desk: "Metal Office Desk" by Ulan Cabanilla, CC0-1.0, https://polyhaven.com/a/metal_office_desk
//   assets/objaverse/000-043/f8339a2f7ea849b8afbebb76a40e1759.glb: "Typewriter" by Francesco Coldesina, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/f8339a2f7ea849b8afbebb76a40e1759
//   assets/objaverse/000-016/8344a44f7bb547c4882c20a8270b068a.glb: "Rotary Phone" by bri, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/8344a44f7bb547c4882c20a8270b068a
//   assets/polyhaven/models/office_notepads: "Office Notepads" by Ulan Cabanilla, CC0-1.0, https://polyhaven.com/a/office_notepads
//   assets/objaverse/000-000/0149261afb9040a18d99c348e2e13d62.glb: "ashtray" by maxdragonn, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/0149261afb9040a18d99c348e2e13d62
//   assets/objaverse/000-001/d1d82eaefc084cbea3dc33b302d5ef31.glb: "Office Chair - Free" by Ferlin Rains, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/d1d82eaefc084cbea3dc33b302d5ef31
//   assets/objaverse/000-062/bef0f699a5374ca1a8fe8e27fb77788a.glb: "IBM Selectric II Typewriter" by maxdragonn, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/bef0f699a5374ca1a8fe8e27fb77788a
//   assets/polyhaven/models/binder_notebook: "Binder Notebook" by DaDrood, CC0-1.0, https://polyhaven.com/a/binder_notebook
//   assets/polyhaven/models/desk_lamp_arm_01: "Desk Lamp Arm 01" by Yann Kervran, Kuutti Siitonen, CC0-1.0, https://polyhaven.com/a/desk_lamp_arm_01
//   assets/polyhaven/models/book_encyclopedia_set_01: "Book Encyclopedia Set 01" by John Malcolm, CC0-1.0, https://polyhaven.com/a/book_encyclopedia_set_01
//   assets/objaverse/000-009/c55d1fbcc0aa4538b31d1acf43cb0825.glb: "Office Chair" by Alain Pierre, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/c55d1fbcc0aa4538b31d1acf43cb0825
//   assets/polyhaven/models/wooden_bookshelf_worn: "Wooden Bookshelf Worn" by Ulan Cabanilla, CC0-1.0, https://polyhaven.com/a/wooden_bookshelf_worn
//   assets/objaverse/000-097/e4f60c5558eb458d84cf561e6d144fda.glb: "Water Cooler" by Loquacious_Lemming, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/e4f60c5558eb458d84cf561e6d144fda
//   assets/objaverse/000-017/cb8fc6499d694c789550fe829e573887.glb: "Coat Rack" by martn00, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/cb8fc6499d694c789550fe829e573887
//   assets/polyhaven/models/wall_clock: "Wall Clock" by PierreB3D, CC0-1.0, https://polyhaven.com/a/wall_clock
//   assets/polyhaven/models/fire_alarm: "Fire Alarm" by Slinc, CC0-1.0, https://polyhaven.com/a/fire_alarm
//   assets/polyhaven/models/potted_plant_01: "Potted Plant 01" by Rico Cilliers, CC0-1.0, https://polyhaven.com/a/potted_plant_01
//   assets/polyhaven/models/potted_plant_02: "Potted Plant 02" by Rico Cilliers, CC0-1.0, https://polyhaven.com/a/potted_plant_02
//   assets/polyhaven/models/korean_fire_extinguisher_01: "Korean Fire Extinguisher 01" by UM JOORIN, CC0-1.0, https://polyhaven.com/a/korean_fire_extinguisher_01
//   assets/polyhaven/models/cigarette_pack: "Cigarette Pack" by Ulrich Büch, CC0-1.0, https://polyhaven.com/a/cigarette_pack (placed by the details file)
//   assets/polyhaven/models/cardboard_box_01: "Cardboard Box 01" by Rahul Chaudhary, CC0-1.0, https://polyhaven.com/a/cardboard_box_01 (placed by the details file)
// Textures (each read by its address):
//   cloud://home/user-commandagi/assets/polyhaven/textures/caban: "Caban" by colormass, Rico Cilliers, CC0-1.0, https://polyhaven.com/a/caban
//   cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer: "Walnut Veneer" by Jenelle van Heerden, CC0-1.0, https://polyhaven.com/a/walnut_veneer
//   cloud://home/user-commandagi/assets/polyhaven/textures/dirty_carpet: "Dirty Carpet" by Rohit Seervi, CC0-1.0, https://polyhaven.com/a/dirty_carpet
//   cloud://home/user-commandagi/assets/polyhaven/textures/ceiling_interior: "Ceiling Interior" by Dimitrios Savva, CC0-1.0, https://polyhaven.com/a/ceiling_interior
export default () => (
  <part name="An office of the 1970s">
    <slot name="description" value={"A 1970s open bullpen: burnt-orange shag carpet, walnut-panelled walls under a suspended ceiling of white 2 × 4 ft tiles with recessed fluorescent troffers behind prismatic lenses, venetian blinds let down to uneven heights in the windows onto a courtyard of housing blocks, rows of steel desks with IBM Selectric and manual typewriters, rotary desk telephones and ashtrays, a manager's desk by the window, putty-grey four-drawer filing cabinets along the wall, a bookcase of encyclopedias, a water cooler and a coat stand."} />
    <slot name="view" value={{camera: {yaw: -2.5345, pitch: 0.0687, distance: 10191, target: [1750, 1200, 900]}, quality: "realistic", cut_mm: 2550}} />
    <slot name="lighting" value={{
      floor: { z: 0, reflect: true },
      bounds: { min: [-8000, -5500, 0], max: [8000, 5500, 2700] },
      // Seen through the windows: a courtyard of 1970s housing blocks (Poly Haven's "Urban Courtyard 02", CC0, Sergej
      // Majboroda: https://polyhaven.com/a/urban_courtyard_02, its tone-mapped panorama at 4096 × 2048).
      daylight: { sunAzimuthDeg: 58, sunElevationDeg: 26, sunLux: 21000, skyLux: 9000, groundReflectance: 0.2, view: "cloud://home/user-commandagi/global/simulations/office-1970s/urban_courtyard_02.jpg", viewBearingDeg: -15 },
      exposure: { meterLux: 460, whiteK: 4600 },
      haze: 0,
      wear: { dust: 0.12, grime: 0.3, stains: 0.22, traffic: [[-7000, -4250, 7500, -4250, 900], [-3500, -4600, -3500, 4300, 1000], [0, -4600, 0, 4300, 1100], [3500, -4600, 3500, 4300, 1000], [-7000, 4500, 7000, 4500, 900], [-7300, -4000, -7300, -2900, 700]] },
      openings: [
        { id: "win-b1", at: [-6000, 5500, 1600], size: [2500, 1400], inward: [0, -1, 0], xAxis: [1, 0, 0], transmission: 0.38, bodies: ["window-glass-1"] },
        { id: "win-b2", at: [-2000, 5500, 1600], size: [2500, 1400], inward: [0, -1, 0], xAxis: [1, 0, 0], transmission: 0.38, bodies: ["window-glass-2"] },
        { id: "win-b3", at: [2000, 5500, 1600], size: [2500, 1400], inward: [0, -1, 0], xAxis: [1, 0, 0], transmission: 0.38, bodies: ["window-glass-3"] },
        { id: "win-b4", at: [6000, 5500, 1600], size: [2500, 1400], inward: [0, -1, 0], xAxis: [1, 0, 0], transmission: 0.38, bodies: ["window-glass-4"] },
        { id: "win-r1", at: [8000, -3667, 1600], size: [2500, 1400], inward: [-1, 0, 0], xAxis: [0, 1, 0], transmission: 0.38, bodies: ["window-glass-5"] },
        { id: "win-r2", at: [8000, 0, 1600], size: [2500, 1400], inward: [-1, 0, 0], xAxis: [0, 1, 0], transmission: 0.38, bodies: ["window-glass-6"] },
        { id: "win-r3", at: [8000, 3667, 1600], size: [2500, 1400], inward: [-1, 0, 0], xAxis: [0, 1, 0], transmission: 0.38, bodies: ["window-glass-7"] },
      ],
      // The ceiling's recessed troffers are the details file's luminaires (office-1970s-details.3d.tsx), each with its lens.
      luminaires: [
        { id: "mgr-task", at: [4880, 3260, 1280], aim: [0.3, -0.2, -1], lumens: 500, cctK: 2700, size: [180, 180], shadows: true, distribution: { kind: "cosine", exponent: 2.2, cutoffDeg: 75 } },
      ],
    }} />
    <slot name="scene" value={{
    hz: 240, record_hz: 30, iterations: 16, gravity: [0, 0, -9.81], seed: 1970, balance: "joints", contact_hz: 120,
    parameters: {
      agent_assist: { value: 0, min: 0, max: 2, step: 0.1, label: "Computaco agent assistance (0 manual, 1 co-pilot, 2 multi-agent)" },
      meeting_hours: { value: 2.5, min: 0.5, max: 5, step: 0.25, unit: "h/day", label: "Daily synchronous meeting hours" },
      approval_layers: { value: 5, min: 1, max: 5, step: 1, label: "Organizational sign-off depth" },
      remote_share: { value: 0, min: 0, max: 1, step: 0.05, label: "Distributed / async work share" },
      erp_sync: { value: 0, min: 0, max: 1, step: 0.05, label: "Real-time Computaco ERP-to-factory dispatch" },
      era_digital: { value: 0.35, min: 0.2, max: 2, step: 0.05, label: "Era compute & communication substrate" },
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
      {id: "ana", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [-1.95, -3.291, 0], yaw: 1.5708, look: {body: "masculine", age_years: 27, ethnicity: {african: 0.6, caucasian: 0.4}, height_m: 1.74, weight: 0.5, hair_style: "short_swept", outfit: "suit_tie", footwear: "leather_shoes", skin: [0.58, 0.4, 0.29], hair: [0.55, 0.38, 0.2], top: [0.88, 0.8, 0.62], bottom: [0.22, 0.16, 0.11], shoes: [0.16, 0.1, 0.07]}, joints: {hip_l: 1.5, hip_r: 1.5, knee_l: 1.5, knee_r: 1.5, ankle_l: 0, ankle_r: 0, shoulder_l: 1.116, elbow_l: 0.384, wrist_l: -0.083, shoulder_r: 1.236, elbow_r: 0.187, wrist_r: -0.05}},
      {id: "ben", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [5.32, -3.333, 0], yaw: 1.5708, look: {body: "feminine", age_years: 34, ethnicity: {african: 1}, height_m: 1.66, weight: 0.66, hair_style: "long", outfit: "blouse_skirt", footwear: "boots", skin: [0.3, 0.2, 0.15], hair: [0.3, 0.18, 0.1], top: [0.66, 0.36, 0.14], bottom: [0.55, 0.43, 0.27], shoes: [0.3, 0.18, 0.1]}, joints: {hip_l: 1.5, hip_r: 1.5, knee_l: 1.5, knee_r: 1.5, ankle_l: 0, ankle_r: 0, shoulder_l: 0.752, elbow_l: 0.882, wrist_l: -0.107, shoulder_r: 0.747, elbow_r: 0.862, wrist_r: -0.157}},
      {id: "cleo", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [5.42, -0.474, 0], yaw: 1.5708, look: {body: "masculine", age_years: 46, ethnicity: {asian: 1}, height_m: 1.71, weight: 0.38, hair_style: "afro", outfit: "shirt_jeans", footwear: "boots", skin: [0.86, 0.66, 0.53], hair: [0.78, 0.66, 0.45], top: [0.45, 0.28, 0.16], bottom: [0.22, 0.16, 0.11], shoes: [0.16, 0.1, 0.07]}, joints: {hip_l: 1.5, hip_r: 1.5, knee_l: 1.5, knee_r: 1.5, ankle_l: 0, ankle_r: 0, shoulder_l: 1.051, elbow_l: 0.29, wrist_l: 0.162, shoulder_r: 1.131, elbow_r: 0.165, wrist_r: 0.164}},
      {id: "dev", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [-1.62, -0.524, 0], yaw: 1.5708, look: {body: "feminine", age_years: 58, ethnicity: {african: 0.6, caucasian: 0.4}, height_m: 1.7, weight: 0.8, hair_style: "afro", outfit: "shirt_jeans", footwear: "leather_shoes", skin: [0.42, 0.28, 0.2], hair: [0.1, 0.07, 0.05], top: [0.8, 0.6, 0.16], bottom: [0.55, 0.43, 0.27], shoes: [0.3, 0.18, 0.1]}, joints: {hip_l: 1.5, hip_r: 1.5, knee_l: 1.5, knee_r: 1.5, ankle_l: 0, ankle_r: 0, shoulder_l: 0.825, elbow_l: 0.709, wrist_l: -0.015, shoulder_r: 0.833, elbow_r: 0.704, wrist_r: -0.018}},
      {id: "eli", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [-1.86, 2.449, 0], yaw: 1.5708, look: {body: "masculine", age_years: 31, ethnicity: {asian: 1}, height_m: 1.74, weight: 0.5, hair_style: "short", outfit: "longsleeve_jeans", footwear: "leather_shoes", skin: [0.84, 0.63, 0.5], hair: [0.16, 0.11, 0.07], top: [0.46, 0.11, 0.13], bottom: [0.22, 0.16, 0.11], shoes: [0.16, 0.1, 0.07]}, joints: {hip_l: 1.5, hip_r: 1.5, knee_l: 1.5, knee_r: 1.5, ankle_l: 0, ankle_r: 0, shoulder_l: 1.117, elbow_l: 0.421, wrist_l: -0.109, shoulder_r: 1.338, elbow_r: 0.036, wrist_r: 0.009}},
      {id: "fay", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [-6.85, -4.25, 0], yaw: 3.1416, look: {body: "feminine", age_years: 66, ethnicity: {asian: 0.5, caucasian: 0.5}, height_m: 1.66, weight: 0.5, hair_style: "bob", outfit: "fitted_tee_jeans", footwear: "boots", skin: [0.72, 0.52, 0.39], hair: [0.08, 0.06, 0.05], top: [0.88, 0.8, 0.62], bottom: [0.55, 0.43, 0.27], shoes: [0.3, 0.18, 0.1]}},
      {id: "gus", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [6.9, -3.9, 0], yaw: -1.5708, look: {body: "masculine", age_years: 41, ethnicity: {asian: 1}, height_m: 1.71, weight: 0.66, hair_style: "short_swept", outfit: "suit_tie", footwear: "boots", skin: [0.92, 0.72, 0.6], hair: [0.62, 0.6, 0.57], top: [0.66, 0.36, 0.14], bottom: [0.22, 0.16, 0.11], shoes: [0.16, 0.1, 0.07]}},
      {id: "hana", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [6.9, -4.9, 0], yaw: 1.5708, look: {body: "feminine", age_years: 52, ethnicity: {caucasian: 1}, height_m: 1.7, weight: 0.38, hair_style: "long", outfit: "blouse_skirt", footwear: "leather_shoes", skin: [0.96, 0.8, 0.69], hair: [0.55, 0.38, 0.2], top: [0.45, 0.28, 0.16], bottom: [0.55, 0.43, 0.27], shoes: [0.3, 0.18, 0.1]}},
    ],
    policies: [
      {id: "ana-day", kind: "humanoid", unit: "ana", repeat: true, routine: [{do: "idle", activity: "type", seconds: 30, at: [-1.99, -2.7, 0.95]}]},
      {id: "ben-day", kind: "humanoid", unit: "ben", repeat: true, routine: [{do: "idle", activity: "write", seconds: 30, at: [5.45, -2.84, 0.8]}]},
      {id: "cleo-day", kind: "humanoid", unit: "cleo", repeat: true, routine: [{do: "idle", activity: "write", seconds: 30, at: [5.53, 0.08, 0.8]}]},
      {id: "dev-day", kind: "humanoid", unit: "dev", repeat: true, routine: [{do: "idle", activity: "page", seconds: 30, at: [-1.55, 0.04, 0.8]}]},
      {id: "eli-day", kind: "humanoid", unit: "eli", repeat: true, routine: [{do: "idle", activity: "type", seconds: 30, at: [-1.96, 3.03, 0.93]}]},
      {id: "fay-day", kind: "humanoid", unit: "fay", repeat: true, routine: [{do: "idle", activity: "look", seconds: 30, at: [-7.6, -4.25, 1.0]}]},
      {id: "gus-day", kind: "humanoid", unit: "gus", repeat: true, routine: [{do: "idle", activity: "talk", with: "hana", seconds: 30}]},
      {id: "hana-day", kind: "humanoid", unit: "hana", repeat: true, routine: [{do: "idle", activity: "talk", with: "gus", seconds: 30}]},
    ],
    agents: [
      {id: "guide", units: ["fay"], label: "Guide", instructions: "You can take over fay, a person in this office, standing by the water cooler. People here move only by their joints' torques and do not walk yet: give her look, talk or reach goals where she stands. Read your state before and after each goal."},
    ],
  }} />
    <slot name="dynamics" value={{ bindings: [{"feature":"office-details","solver":"rigid","fixed":true},{"feature":"floor-*","solver":"rigid","fixed":true},{"feature":"ceiling-*","solver":"rigid","fixed":true},{"feature":"wall-*","solver":"rigid","fixed":true},{"feature":"window-*","solver":"rigid","fixed":true},{"feature":"desk-1","solver":"rigid","fixed":true},{"feature":"typewriter-1","solver":"rigid","fixed":true},{"feature":"telephone-1","solver":"rigid","fixed":true},{"feature":"papers-1","solver":"rigid","fixed":true},{"feature":"ashtray-1","solver":"rigid","fixed":true},{"feature":"desk-2","solver":"rigid","fixed":true},{"feature":"typewriter-2","solver":"rigid","fixed":true},{"feature":"telephone-2","solver":"rigid","fixed":true},{"feature":"papers-2","solver":"rigid","fixed":true},{"feature":"ashtray-2","solver":"rigid","fixed":true},{"feature":"desk-3","solver":"rigid","fixed":true},{"feature":"typewriter-3","solver":"rigid","fixed":true},{"feature":"telephone-3","solver":"rigid","fixed":true},{"feature":"papers-3","solver":"rigid","fixed":true},{"feature":"ashtray-3","solver":"rigid","fixed":true},{"feature":"desk-4","solver":"rigid","fixed":true},{"feature":"typewriter-4","solver":"rigid","fixed":true},{"feature":"telephone-4","solver":"rigid","fixed":true},{"feature":"papers-4","solver":"rigid","fixed":true},{"feature":"ashtray-4","solver":"rigid","fixed":true},{"feature":"desk-5","solver":"rigid","fixed":true},{"feature":"typewriter-5","solver":"rigid","fixed":true},{"feature":"telephone-5","solver":"rigid","fixed":true},{"feature":"papers-5","solver":"rigid","fixed":true},{"feature":"ashtray-5","solver":"rigid","fixed":true},{"feature":"desk-6","solver":"rigid","fixed":true},{"feature":"typewriter-6","solver":"rigid","fixed":true},{"feature":"telephone-6","solver":"rigid","fixed":true},{"feature":"papers-6","solver":"rigid","fixed":true},{"feature":"ashtray-6","solver":"rigid","fixed":true},{"feature":"desk-7","solver":"rigid","fixed":true},{"feature":"typewriter-7","solver":"rigid","fixed":true},{"feature":"telephone-7","solver":"rigid","fixed":true},{"feature":"papers-7","solver":"rigid","fixed":true},{"feature":"ashtray-7","solver":"rigid","fixed":true},{"feature":"desk-8","solver":"rigid","fixed":true},{"feature":"typewriter-8","solver":"rigid","fixed":true},{"feature":"telephone-8","solver":"rigid","fixed":true},{"feature":"papers-8","solver":"rigid","fixed":true},{"feature":"ashtray-8","solver":"rigid","fixed":true},{"feature":"desk-9","solver":"rigid","fixed":true},{"feature":"typewriter-9","solver":"rigid","fixed":true},{"feature":"telephone-9","solver":"rigid","fixed":true},{"feature":"papers-9","solver":"rigid","fixed":true},{"feature":"ashtray-9","solver":"rigid","fixed":true},{"feature":"desk-10","solver":"rigid","fixed":true},{"feature":"typewriter-10","solver":"rigid","fixed":true},{"feature":"telephone-10","solver":"rigid","fixed":true},{"feature":"papers-10","solver":"rigid","fixed":true},{"feature":"ashtray-10","solver":"rigid","fixed":true},{"feature":"desk-11","solver":"rigid","fixed":true},{"feature":"typewriter-11","solver":"rigid","fixed":true},{"feature":"telephone-11","solver":"rigid","fixed":true},{"feature":"papers-11","solver":"rigid","fixed":true},{"feature":"ashtray-11","solver":"rigid","fixed":true},{"feature":"desk-12","solver":"rigid","fixed":true},{"feature":"lamp-1","solver":"rigid","fixed":true},{"feature":"telephone-12","solver":"rigid","fixed":true},{"feature":"ashtray-12","solver":"rigid","fixed":true},{"feature":"bookcase-1","solver":"rigid","fixed":true},{"feature":"books-2","solver":"rigid","fixed":true},{"feature":"water-cooler-1","solver":"rigid","fixed":true},{"feature":"coat-stand-1","solver":"rigid","fixed":true},{"feature":"clock-1","solver":"rigid","fixed":true},{"feature":"fire-alarm-1","solver":"rigid","fixed":true},{"feature":"plant-1","solver":"rigid","fixed":true},{"feature":"plant-2","solver":"rigid","fixed":true},{"feature":"extinguisher-1","solver":"rigid","fixed":true},{"feature":"chair-2","solver":"rigid","fixed":true},{"feature":"chair-3","solver":"rigid","mass":9},{"feature":"chair-7","solver":"rigid","mass":9},{"feature":"chair-1","solver":"rigid","mass":9},{"feature":"chair-4","solver":"rigid","fixed":true},{"feature":"chair-5","solver":"rigid","mass":9},{"feature":"chair-6","solver":"rigid","fixed":true},{"feature":"chair-8","solver":"rigid","fixed":true},{"feature":"chair-9","solver":"rigid","mass":9},{"feature":"chair-10","solver":"rigid","fixed":true},{"feature":"chair-11","solver":"rigid","mass":9},{"feature":"chair-12","solver":"rigid","mass":16}] }} />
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
    <externalPart id="desk-1" name="desk A1" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_office_desk/1k/metal_office_desk_1k.gltf" importer="gltf" placement={{ position: [-5215, -2615.5, 0], quaternion: [0.7070196, -0.0111068, -0.0111068, 0.7070196], scale: 1 }} operation="new" />
    <externalPart id="typewriter-1" name="typewriter A1" fileName="cloud://home/user-commandagi/assets/objaverse/000-043/f8339a2f7ea849b8afbebb76a40e1759.glb" importer="glb" placement={{ position: [-5447.807, -2511.859, 787], quaternion: [0.7070196, -0.0111068, -0.0111068, 0.7070196], scale: 0.01175 }} operation="new" />
    <externalPart id="telephone-1" name="telephone A1" fileName="cloud://home/user-commandagi/assets/objaverse/000-016/8344a44f7bb547c4882c20a8270b068a.glb" importer="glb" placement={{ position: [-4560.75, -2490.489, 861.444], quaternion: [0.6943496, -0.1337107, -0.1337107, 0.6943496], scale: 0.0034334 }} operation="new" />
    <externalPart id="papers-1" name="papers A1" fileName="cloud://home/user-commandagi/assets/polyhaven/models/office_notepads/1k/office_notepads_1k.gltf" importer="gltf" placement={{ position: [-4837.897, -2832.689, 787], quaternion: [0.706072, 0.0382395, 0.0382395, 0.706072], scale: 1 }} operation="new" />
    <externalPart id="ashtray-1" name="ashtray A1" fileName="cloud://home/user-commandagi/assets/objaverse/000-000/0149261afb9040a18d99c348e2e13d62.glb" importer="glb" placement={{ position: [-4462.385, -2862.438, 787], quaternion: [0.7070196, -0.0111068, -0.0111068, 0.7070196], scale: 0.012276 }} operation="new" />
    <externalPart id="chair-1" name="chair A1" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/d1d82eaefc084cbea3dc33b302d5ef31.glb" importer="glb" placement={{ position: [-5524.475, -3591.764, 438.598], quaternion: [0.1818203, 0.6833311, 0.6833311, 0.1818203], scale: 0.24168 }} operation="new" />
    <externalPart id="desk-2" name="desk A2" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_office_desk/1k/metal_office_desk_1k.gltf" importer="gltf" placement={{ position: [-1740, -2590.5, 0], quaternion: [0.7070971, 0.0037024, 0.0037024, 0.7070971], scale: 1 }} operation="new" />
    <externalPart id="typewriter-2" name="typewriter A2" fileName="cloud://home/user-commandagi/assets/objaverse/000-062/bef0f699a5374ca1a8fe8e27fb77788a.glb" importer="glb" placement={{ position: [-1991.135, -2483.451, 786.829], quaternion: [0.7070971, 0.0037024, 0.0037024, 0.7070971], scale: 0.017109 }} operation="new" />
    <externalPart id="telephone-2" name="telephone A2" fileName="cloud://home/user-commandagi/assets/objaverse/000-016/8344a44f7bb547c4882c20a8270b068a.glb" importer="glb" placement={{ position: [-1091.559, -2438.201, 861.444], quaternion: [0.6969976, -0.11914, -0.11914, 0.6969976], scale: 0.0034334 }} operation="new" />
    <externalPart id="papers-2" name="papers A2" fileName="cloud://home/user-commandagi/assets/polyhaven/models/binder_notebook/1k/binder_notebook_1k.gltf" importer="gltf" placement={{ position: [-1491.612, -2810.881, 788.1], quaternion: [0.7051164, 0.053018, 0.053018, 0.7051164], scale: 1 }} operation="new" />
    <externalPart id="ashtray-2" name="ashtray A2" fileName="cloud://home/user-commandagi/assets/objaverse/000-000/0149261afb9040a18d99c348e2e13d62.glb" importer="glb" placement={{ position: [-977.705, -2805.705, 787], quaternion: [0.7070971, 0.0037024, 0.0037024, 0.7070971], scale: 0.012276 }} operation="new" />
    <externalPart id="chair-2" name="chair A2" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/d1d82eaefc084cbea3dc33b302d5ef31.glb" importer="glb" placement={{ position: [-1950.0, -3280.0, 382.107], quaternion: [-1.3e-06,  0.7071068,  0.7071068,  -1.3e-06], scale: 0.210552 }} operation="new" />
    <externalPart id="desk-3" name="desk A3" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_office_desk/1k/metal_office_desk_1k.gltf" importer="gltf" placement={{ position: [1742, -2589.5, 0], quaternion: [0.7071001, -0.0030853, -0.0030853, 0.7071001], scale: 1 }} operation="new" />
    <externalPart id="typewriter-3" name="typewriter A3" fileName="cloud://home/user-commandagi/assets/objaverse/000-062/bef0f699a5374ca1a8fe8e27fb77788a.glb" importer="glb" placement={{ position: [1492.967, -2477.65, 786.829], quaternion: [0.7071001, -0.0030853, -0.0030853, 0.7071001], scale: 0.017109 }} operation="new" />
    <externalPart id="telephone-3" name="telephone A3" fileName="cloud://home/user-commandagi/assets/objaverse/000-016/8344a44f7bb547c4882c20a8270b068a.glb" importer="glb" placement={{ position: [2393.245, -2449.678, 861.444], quaternion: [0.6958218, -0.1258251, -0.1258251, 0.6958218], scale: 0.0034334 }} operation="new" />
    <externalPart id="papers-3" name="papers A3" fileName="cloud://home/user-commandagi/assets/polyhaven/models/office_notepads/1k/office_notepads_1k.gltf" importer="gltf" placement={{ position: [2123.933, -2798.078, 787], quaternion: [0.7055928, 0.046247, 0.046247, 0.7055928], scale: 1 }} operation="new" />
    <externalPart id="ashtray-3" name="ashtray A3" fileName="cloud://home/user-commandagi/assets/objaverse/000-000/0149261afb9040a18d99c348e2e13d62.glb" importer="glb" placement={{ position: [2500.024, -2819.3, 787], quaternion: [0.7071001, -0.0030853, -0.0030853, 0.7071001], scale: 0.012276 }} operation="new" />
    <externalPart id="chair-3" name="chair A3" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/d1d82eaefc084cbea3dc33b302d5ef31.glb" importer="glb" placement={{ position: [1620.0, -3580.0, 377.194], quaternion: [-0.0861746,  0.7018361,  0.7018361,  -0.0861746], scale: 0.207845 }} operation="new" />
    <externalPart id="desk-4" name="desk A4" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_office_desk/1k/metal_office_desk_1k.gltf" importer="gltf" placement={{ position: [5210, -2565.5, 0], quaternion: [0.7069517, 0.0148085, 0.0148085, 0.7069517], scale: 1 }} operation="new" />
    <externalPart id="typewriter-4" name="typewriter A4" fileName="cloud://home/user-commandagi/assets/objaverse/000-043/f8339a2f7ea849b8afbebb76a40e1759.glb" importer="glb" placement={{ position: [4970.227, -2479.188, 787], quaternion: [0.7069517, 0.0148085, 0.0148085, 0.7069517], scale: 0.01175 }} operation="new" />
    <externalPart id="telephone-4" name="telephone A4" fileName="cloud://home/user-commandagi/assets/objaverse/000-016/8344a44f7bb547c4882c20a8270b068a.glb" importer="glb" placement={{ position: [5853.337, -2392.908, 861.444], quaternion: [0.6987829, -0.1081773, -0.1081773, 0.6987829], scale: 0.0034334 }} operation="new" />
    <externalPart id="papers-4" name="papers A4" fileName="cloud://home/user-commandagi/assets/polyhaven/models/binder_notebook/1k/binder_notebook_1k.gltf" importer="gltf" placement={{ position: [5465.188, -2777.97, 788.1], quaternion: [0.7041966, 0.0640869, 0.0640869, 0.7041966], scale: 1 }} operation="new" />
    <externalPart id="ashtray-4" name="ashtray A4" fileName="cloud://home/user-commandagi/assets/objaverse/000-000/0149261afb9040a18d99c348e2e13d62.glb" importer="glb" placement={{ position: [5978.679, -2756.655, 787], quaternion: [0.7069517, 0.0148085, 0.0148085, 0.7069517], scale: 0.012276 }} operation="new" />
    <externalPart id="chair-4" name="chair A4" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/d1d82eaefc084cbea3dc33b302d5ef31.glb" importer="glb" placement={{ position: [5320.0, -3330.4, 338.905], quaternion: [-1.3e-06,  0.7071068,  0.7071068,  -1.3e-06], scale: 0.186746 }} operation="new" />
    <externalPart id="desk-5" name="desk B1" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_office_desk/1k/metal_office_desk_1k.gltf" importer="gltf" placement={{ position: [-5225, 344.5, 0], quaternion: [0.707068, 0.0074047, 0.0074047, 0.707068], scale: 1 }} operation="new" />
    <externalPart id="typewriter-5" name="typewriter B1" fileName="cloud://home/user-commandagi/assets/objaverse/000-062/bef0f699a5374ca1a8fe8e27fb77788a.glb" importer="glb" placement={{ position: [-5477.242, 448.913, 786.829], quaternion: [0.707068, 0.0074047, 0.0074047, 0.707068], scale: 0.017109 }} operation="new" />
    <externalPart id="telephone-5" name="telephone B1" fileName="cloud://home/user-commandagi/assets/objaverse/000-016/8344a44f7bb547c4882c20a8270b068a.glb" importer="glb" placement={{ position: [-4578.19, 503.581, 861.444], quaternion: [0.6976118, -0.1154889, -0.1154889, 0.6976118], scale: 0.0034334 }} operation="new" />
    <externalPart id="papers-5" name="papers B1" fileName="cloud://home/user-commandagi/assets/polyhaven/models/office_notepads/1k/office_notepads_1k.gltf" importer="gltf" placement={{ position: [-4837.047, 147.344, 787], quaternion: [0.7048291, 0.0567092, 0.0567092, 0.7048291], scale: 1 }} operation="new" />
    <externalPart id="ashtray-5" name="ashtray B1" fileName="cloud://home/user-commandagi/assets/objaverse/000-000/0149261afb9040a18d99c348e2e13d62.glb" importer="glb" placement={{ position: [-4460.493, 137.289, 787], quaternion: [0.707068, 0.0074047, 0.0074047, 0.707068], scale: 0.012276 }} operation="new" />
    <externalPart id="chair-5" name="chair B1" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/d1d82eaefc084cbea3dc33b302d5ef31.glb" importer="glb" placement={{ position: [-5442.211, -595.097, 438.598], quaternion: [-0.0812728, 0.7024206, 0.7024206, -0.0812728], scale: 0.24168 }} operation="new" />
    <externalPart id="desk-6" name="desk B2" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_office_desk/1k/metal_office_desk_1k.gltf" importer="gltf" placement={{ position: [-1780, 289.5, 0], quaternion: [0.7069248, -0.0160424, -0.0160424, 0.7069248], scale: 1 }} operation="new" />
    <externalPart id="typewriter-6" name="typewriter B2" fileName="cloud://home/user-commandagi/assets/objaverse/000-062/bef0f699a5374ca1a8fe8e27fb77788a.glb" importer="glb" placement={{ position: [-2024.768, 410.401, 786.829], quaternion: [0.7069248, -0.0160424, -0.0160424, 0.7069248], scale: 0.017109 }} operation="new" />
    <externalPart id="telephone-6" name="telephone B2" fileName="cloud://home/user-commandagi/assets/objaverse/000-016/8344a44f7bb547c4882c20a8270b068a.glb" importer="glb" placement={{ position: [-1124.069, 405.364, 861.444], quaternion: [0.6933992, -0.1385548, -0.1385548, 0.6933992], scale: 0.0034334 }} operation="new" />
    <externalPart id="papers-6" name="papers B2" fileName="cloud://home/user-commandagi/assets/polyhaven/models/binder_notebook/1k/binder_notebook_1k.gltf" importer="gltf" placement={{ position: [-1544.301, 55.597, 788.1], quaternion: [0.7063218, 0.0333093, 0.0333093, 0.7063218], scale: 1 }} operation="new" />
    <externalPart id="ashtray-6" name="ashtray B2" fileName="cloud://home/user-commandagi/assets/objaverse/000-000/0149261afb9040a18d99c348e2e13d62.glb" importer="glb" placement={{ position: [-1030.906, 32.078, 787], quaternion: [0.7069248, -0.0160424, -0.0160424, 0.7069248], scale: 0.012276 }} operation="new" />
    <externalPart id="chair-6" name="chair B2" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/d1d82eaefc084cbea3dc33b302d5ef31.glb" importer="glb" placement={{ position: [-1620.0, -517.5, 351.361], quaternion: [-1.3e-06,  0.7071068,  0.7071068,  -1.3e-06], scale: 0.19361 }} operation="new" />
    <externalPart id="desk-7" name="desk B3" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_office_desk/1k/metal_office_desk_1k.gltf" importer="gltf" placement={{ position: [1756, 296.5, 0], quaternion: [0.7071025, 0.0024683, 0.0024683, 0.7071025], scale: 1 }} operation="new" />
    <externalPart id="typewriter-7" name="typewriter B3" fileName="cloud://home/user-commandagi/assets/objaverse/000-043/f8339a2f7ea849b8afbebb76a40e1759.glb" importer="glb" placement={{ position: [1519.386, 391.127, 787], quaternion: [0.7071025, 0.0024683, 0.0024683, 0.7071025], scale: 0.01175 }} operation="new" />
    <externalPart id="telephone-7" name="telephone B3" fileName="cloud://home/user-commandagi/assets/objaverse/000-016/8344a44f7bb547c4882c20a8270b068a.glb" importer="glb" placement={{ position: [2404.968, 446.534, 861.444], quaternion: [0.6967886, -0.1203563, -0.1203563, 0.6967886], scale: 0.0034334 }} operation="new" />
    <externalPart id="papers-7" name="papers B3" fileName="cloud://home/user-commandagi/assets/polyhaven/models/office_notepads/1k/office_notepads_1k.gltf" importer="gltf" placement={{ position: [2141.162, 93.947, 787], quaternion: [0.7052078, 0.0517873, 0.0517873, 0.7052078], scale: 1 }} operation="new" />
    <externalPart id="ashtray-7" name="ashtray B3" fileName="cloud://home/user-commandagi/assets/objaverse/000-000/0149261afb9040a18d99c348e2e13d62.glb" importer="glb" placement={{ position: [2517.54, 78.635, 787], quaternion: [0.7071025, 0.0024683, 0.0024683, 0.7071025], scale: 0.012276 }} operation="new" />
    <externalPart id="chair-7" name="chair B3" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/d1d82eaefc084cbea3dc33b302d5ef31.glb" importer="glb" placement={{ position: [1860.0, -720.0, 377.194], quaternion: [0.1167063,  0.6974092,  0.6974092,  0.1167063], scale: 0.207845 }} operation="new" />
    <externalPart id="desk-8" name="desk B4" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_office_desk/1k/metal_office_desk_1k.gltf" importer="gltf" placement={{ position: [5300, 314.5, 0], quaternion: [0.7070742, -0.0067876, -0.0067876, 0.7070742], scale: 1 }} operation="new" />
    <externalPart id="typewriter-8" name="typewriter B4" fileName="cloud://home/user-commandagi/assets/objaverse/000-062/bef0f699a5374ca1a8fe8e27fb77788a.glb" importer="glb" placement={{ position: [5052.152, 428.952, 786.829], quaternion: [0.7070742, -0.0067876, -0.0067876, 0.7070742], scale: 0.017109 }} operation="new" />
    <externalPart id="telephone-8" name="telephone B4" fileName="cloud://home/user-commandagi/assets/objaverse/000-016/8344a44f7bb547c4882c20a8270b068a.glb" importer="glb" placement={{ position: [5952.673, 447.495, 861.444], quaternion: [0.6951535, -0.1294667, -0.1294667, 0.6951535], scale: 0.0034334 }} operation="new" />
    <externalPart id="papers-8" name="papers B4" fileName="cloud://home/user-commandagi/assets/polyhaven/models/binder_notebook/1k/binder_notebook_1k.gltf" importer="gltf" placement={{ position: [5541.741, 86.847, 788.1], quaternion: [0.7058253, 0.0425519, 0.0425519, 0.7058253], scale: 1 }} operation="new" />
    <externalPart id="ashtray-8" name="ashtray B4" fileName="cloud://home/user-commandagi/assets/objaverse/000-000/0149261afb9040a18d99c348e2e13d62.glb" importer="glb" placement={{ position: [6055.576, 76.775, 787], quaternion: [0.7070742, -0.0067876, -0.0067876, 0.7070742], scale: 0.012276 }} operation="new" />
    <externalPart id="chair-8" name="chair B4" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/d1d82eaefc084cbea3dc33b302d5ef31.glb" importer="glb" placement={{ position: [5420.0, -468.5, 356.361], quaternion: [-1.3e-06,  0.7071068,  0.7071068,  -1.3e-06], scale: 0.196365 }} operation="new" />
    <externalPart id="desk-9" name="desk C1" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_office_desk/1k/metal_office_desk_1k.gltf" importer="gltf" placement={{ position: [-5270, 3239.5, 0], quaternion: [0.7069991, 0.0123407, 0.0123407, 0.7069991], scale: 1 }} operation="new" />
    <externalPart id="typewriter-9" name="typewriter C1" fileName="cloud://home/user-commandagi/assets/objaverse/000-062/bef0f699a5374ca1a8fe8e27fb77788a.glb" importer="glb" placement={{ position: [-5523.675, 3340.381, 786.829], quaternion: [0.7069991, 0.0123407, 0.0123407, 0.7069991], scale: 0.017109 }} operation="new" />
    <externalPart id="telephone-9" name="telephone C1" fileName="cloud://home/user-commandagi/assets/objaverse/000-016/8344a44f7bb547c4882c20a8270b068a.glb" importer="glb" placement={{ position: [-4625.474, 3407.596, 861.444], quaternion: [0.6984011, -0.1106159, -0.1106159, 0.6984011], scale: 0.0034334 }} operation="new" />
    <externalPart id="papers-9" name="papers C1" fileName="cloud://home/user-commandagi/assets/polyhaven/models/office_notepads/1k/office_notepads_1k.gltf" importer="gltf" placement={{ position: [-4879.332, 3047.78, 787], quaternion: [0.704416, 0.0616284, 0.0616284, 0.704416], scale: 1 }} operation="new" />
    <externalPart id="ashtray-9" name="ashtray C1" fileName="cloud://home/user-commandagi/assets/objaverse/000-000/0149261afb9040a18d99c348e2e13d62.glb" importer="glb" placement={{ position: [-4502.674, 3042.984, 787], quaternion: [0.7069991, 0.0123407, 0.0123407, 0.7069991], scale: 0.012276 }} operation="new" />
    <externalPart id="chair-9" name="chair C1" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/d1d82eaefc084cbea3dc33b302d5ef31.glb" importer="glb" placement={{ position: [-5513.128, 2266.762, 438.598], quaternion: [0.092296, 0.7010574, 0.7010574, 0.092296], scale: 0.24168 }} operation="new" />
    <externalPart id="desk-10" name="desk C2" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_office_desk/1k/metal_office_desk_1k.gltf" importer="gltf" placement={{ position: [-1710, 3174.5, 0], quaternion: [0.707085, -0.0055535, -0.0055535, 0.707085], scale: 1 }} operation="new" />
    <externalPart id="typewriter-10" name="typewriter C2" fileName="cloud://home/user-commandagi/assets/objaverse/000-043/f8339a2f7ea849b8afbebb76a40e1759.glb" importer="glb" placement={{ position: [-1944.407, 3274.471, 787], quaternion: [0.707085, -0.0055535, -0.0055535, 0.707085], scale: 0.01175 }} operation="new" />
    <externalPart id="telephone-10" name="telephone C2" fileName="cloud://home/user-commandagi/assets/objaverse/000-016/8344a44f7bb547c4882c20a8270b068a.glb" importer="glb" placement={{ position: [-1057.795, 3309.772, 861.444], quaternion: [0.6953784, -0.1282532, -0.1282532, 0.6953784], scale: 0.0034334 }} operation="new" />
    <externalPart id="papers-10" name="papers C2" fileName="cloud://home/user-commandagi/assets/polyhaven/models/binder_notebook/1k/binder_notebook_1k.gltf" importer="gltf" placement={{ position: [-1467.466, 2947.692, 788.1], quaternion: [0.7057499, 0.0437838, 0.0437838, 0.7057499], scale: 1 }} operation="new" />
    <externalPart id="ashtray-10" name="ashtray C2" fileName="cloud://home/user-commandagi/assets/objaverse/000-000/0149261afb9040a18d99c348e2e13d62.glb" importer="glb" placement={{ position: [-953.599, 2939.414, 787], quaternion: [0.707085, -0.0055535, -0.0055535, 0.707085], scale: 0.012276 }} operation="new" />
    <externalPart id="chair-10" name="chair C2" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/d1d82eaefc084cbea3dc33b302d5ef31.glb" importer="glb" placement={{ position: [-1860.0, 2455.7, 362.194], quaternion: [-1.3e-06,  0.7071068,  0.7071068,  -1.3e-06], scale: 0.199579 }} operation="new" />
    <externalPart id="desk-11" name="desk C3" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_office_desk/1k/metal_office_desk_1k.gltf" importer="gltf" placement={{ position: [1735, 3224.5, 0], quaternion: [0.7068481, 0.0191267, 0.0191267, 0.7068481], scale: 1 }} operation="new" />
    <externalPart id="typewriter-11" name="typewriter C3" fileName="cloud://home/user-commandagi/assets/objaverse/000-062/bef0f699a5374ca1a8fe8e27fb77788a.glb" importer="glb" placement={{ position: [1479.435, 3320.493, 786.829], quaternion: [0.7068481, 0.0191267, 0.0191267, 0.7068481], scale: 0.017109 }} operation="new" />
    <externalPart id="telephone-11" name="telephone C3" fileName="cloud://home/user-commandagi/assets/objaverse/000-016/8344a44f7bb547c4882c20a8270b068a.glb" importer="glb" placement={{ position: [2376.18, 3404.938, 861.444], quaternion: [0.6994307, -0.1039067, -0.1039067, 0.6994307], scale: 0.0034334 }} operation="new" />
    <externalPart id="papers-11" name="papers C3" fileName="cloud://home/user-commandagi/assets/polyhaven/models/office_notepads/1k/office_notepads_1k.gltf" importer="gltf" placement={{ position: [2129.276, 3040.315, 787], quaternion: [0.703792, 0.0683874, 0.0683874, 0.703792], scale: 1 }} operation="new" />
    <externalPart id="ashtray-11" name="ashtray C3" fileName="cloud://home/user-commandagi/assets/objaverse/000-000/0149261afb9040a18d99c348e2e13d62.glb" importer="glb" placement={{ position: [2505.957, 3042.75, 787], quaternion: [0.7068481, 0.0191267, 0.0191267, 0.7068481], scale: 0.012276 }} operation="new" />
    <externalPart id="chair-11" name="chair C3" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/d1d82eaefc084cbea3dc33b302d5ef31.glb" importer="glb" placement={{ position: [1419.168, 2094.121, 438.598], quaternion: [0.3259581, 0.627496, 0.627496, 0.3259581], scale: 0.24168 }} operation="new" />
    <externalPart id="desk-12" name="manager's desk" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_office_desk/1k/metal_office_desk_1k.gltf" importer="gltf" placement={{ position: [5310, 3164.5, 0], quaternion: [0.7065616, -0.0277609, -0.0277609, 0.7065616], scale: 1 }} operation="new" />
    <externalPart id="lamp-1" name="manager's desk lamp" fileName="cloud://home/user-commandagi/assets/polyhaven/models/desk_lamp_arm_01/1k/desk_lamp_arm_01_1k.gltf" importer="gltf" placement={{ position: [4609.366, 3349.844, 875], quaternion: [-0.095354, 0.700648, 0.700648, -0.095354], scale: 1 }} operation="new" />
    <externalPart id="telephone-12" name="manager's telephone" fileName="cloud://home/user-commandagi/assets/objaverse/000-016/8344a44f7bb547c4882c20a8270b068a.glb" importer="glb" placement={{ position: [5746.491, 2975.17, 861.444], quaternion: [0.7041404, 0.0647015, 0.0647015, 0.7041404], scale: 0.0034334 }} operation="new" />
    <externalPart id="ashtray-12" name="manager's ashtray" fileName="cloud://home/user-commandagi/assets/objaverse/000-000/0149261afb9040a18d99c348e2e13d62.glb" importer="glb" placement={{ position: [5340.83, 2918.956, 787], quaternion: [0.7065616, -0.0277609, -0.0277609, 0.7065616], scale: 0.013152 }} operation="new" />
    <externalPart id="chair-12" name="manager's chair" fileName="cloud://home/user-commandagi/assets/objaverse/000-009/c55d1fbcc0aa4538b31d1acf43cb0825.glb" importer="glb" placement={{ position: [5279.026, 2101.227, -0.871], quaternion: [0.0769805, 0.702904, 0.702904, 0.0769805], scale: 0.72594 }} operation="new" />
    <externalPart id="bookcase-1" name="bookcase" fileName="cloud://home/user-commandagi/assets/polyhaven/models/wooden_bookshelf_worn/1k/wooden_bookshelf_worn_1k.gltf" importer="gltf" placement={{ position: [-7680, 3600, 0], quaternion: [0.5, -0.5, -0.5, 0.5], scale: 1 }} operation="new" />
    <externalPart id="books-2" name="encyclopedias" fileName="cloud://home/user-commandagi/assets/polyhaven/models/book_encyclopedia_set_01/1k/book_encyclopedia_set_01_1k.gltf" importer="gltf" placement={{ position: [-7650.55, 3856.35, 1657], quaternion: [0.5, -0.5, -0.5, 0.5], scale: 1 }} operation="new" />
    <externalPart id="water-cooler-1" name="water cooler" fileName="cloud://home/user-commandagi/assets/objaverse/000-097/e4f60c5558eb458d84cf561e6d144fda.glb" importer="glb" placement={{ position: [-7979.48, -3698.244, 0], quaternion: [0.5, -0.5, -0.5, 0.5], scale: 0.7507 }} operation="new" />
    <externalPart id="coat-stand-1" name="coat stand" fileName="cloud://home/user-commandagi/assets/objaverse/000-017/cb8fc6499d694c789550fe829e573887.glb" importer="glb" placement={{ position: [-6201.54, -5046.179, 800.065], quaternion: [0.6952662, 0.12886, 0.12886, 0.6952662], scale: 0.23517 }} operation="new" />
    <externalPart id="clock-1" name="wall clock" fileName="cloud://home/user-commandagi/assets/polyhaven/models/wall_clock/1k/wall_clock_1k.gltf" importer="gltf" placement={{ position: [-7998.6, -100, 2310.2], quaternion: [0.5, 0.5, 0.5, 0.5], scale: 1 }} operation="new" />
    <externalPart id="fire-alarm-1" name="fire alarm" fileName="cloud://home/user-commandagi/assets/polyhaven/models/fire_alarm/1k/fire_alarm_1k.gltf" importer="gltf" placement={{ position: [-7993.55, -4900, 1577.4], quaternion: [0.5, 0.5, 0.5, 0.5], scale: 1 }} operation="new" />
    <externalPart id="plant-1" name="plant by the front right corner" fileName="cloud://home/user-commandagi/assets/polyhaven/models/potted_plant_01/1k/potted_plant_01_1k.gltf" importer="gltf" placement={{ position: [7594.7, -5046.9, 13.7], quaternion: [0.6484594, 0.2819582, 0.2819582, 0.6484594], scale: 1 }} operation="new" />
    <externalPart id="plant-2" name="plant by the bookcase" fileName="cloud://home/user-commandagi/assets/polyhaven/models/potted_plant_02/1k/potted_plant_02_1k.gltf" importer="gltf" placement={{ position: [-7453.9, 4908.4, -0.1], quaternion: [0.6029077, -0.3694623, -0.3694623, 0.6029077], scale: 1 }} operation="new" />
    <externalPart id="extinguisher-1" name="fire extinguisher" fileName="cloud://home/user-commandagi/assets/polyhaven/models/korean_fire_extinguisher_01/1k/korean_fire_extinguisher_01_1k.gltf" importer="gltf" placement={{ position: [-1000, -5239.5, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="office-details" name="1970s office architecture and lived-in clutter" fileName="./office-1970s-details.3d.tsx" importer="3d" placement={{ position: [0, 0, 0], quaternion: [0, 0, 0, 1], scale: 1 }} operation="new" />

    <body id="floor-1" name="floor" engineering={{ material: "CONCRETE-DENSE" }} material={{"color":"#a8735a", "roughness":0.97, "metalness":0, "envIntensity":0.45, "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/caban/1k/textures/caban_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/dirty_carpet/1k/textures/dirty_carpet_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/dirty_carpet/1k/textures/dirty_carpet_arm_1k.jpg", "ao":"cloud://home/user-commandagi/assets/polyhaven/textures/dirty_carpet/1k/textures/dirty_carpet_arm_1k.jpg", "size":[760, 760]}}} />
    <body id="ceiling-1" name="ceiling" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#eeebe4", "roughness":1, "metalness":0, "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/ceiling_interior/1k/textures/ceiling_interior_nor_gl_1k.jpg", "size":[610, 610]}}} />
    <body id="wall-front-1" name="front wall" engineering={{ material: "PLYWOOD" }} material={{"color":"#9c7a60", "roughness":0.82, "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_diff_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_arm_1k.jpg", "size":[1220, 2440]}}} />
    <body id="wall-left-1" name="left wall" engineering={{ material: "PLYWOOD" }} material={{"color":"#9c7a60", "roughness":0.82, "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_diff_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_arm_1k.jpg", "size":[1220, 2440]}}} />
    <body id="wall-back-1" name="back wall pier 1" engineering={{ material: "PLYWOOD" }} material={{"color":"#9c7a60", "roughness":0.82, "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_diff_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_arm_1k.jpg", "size":[1220, 2440]}}} />
    <body id="wall-back-2" name="back wall under window 1" engineering={{ material: "PLYWOOD" }} material={{"color":"#9c7a60", "roughness":0.82, "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_diff_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_arm_1k.jpg", "size":[1220, 2440]}}} />
    <body id="wall-back-3" name="back wall over window 1" engineering={{ material: "PLYWOOD" }} material={{"color":"#9c7a60", "roughness":0.82, "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_diff_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_arm_1k.jpg", "size":[1220, 2440]}}} />
    <body id="window-glass-1" name="back window 1 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-1" name="back window 1 frame sill" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-2" name="back window 1 frame head" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-3" name="back window 1 frame left jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-4" name="back window 1 frame right jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-5" name="back window 1 frame mullion" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="wall-back-4" name="back wall pier 2" engineering={{ material: "PLYWOOD" }} material={{"color":"#9c7a60", "roughness":0.82, "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_diff_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_arm_1k.jpg", "size":[1220, 2440]}}} />
    <body id="wall-back-5" name="back wall under window 2" engineering={{ material: "PLYWOOD" }} material={{"color":"#9c7a60", "roughness":0.82, "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_diff_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_arm_1k.jpg", "size":[1220, 2440]}}} />
    <body id="wall-back-6" name="back wall over window 2" engineering={{ material: "PLYWOOD" }} material={{"color":"#9c7a60", "roughness":0.82, "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_diff_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_arm_1k.jpg", "size":[1220, 2440]}}} />
    <body id="window-glass-2" name="back window 2 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-6" name="back window 2 frame sill" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-7" name="back window 2 frame head" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-8" name="back window 2 frame left jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-9" name="back window 2 frame right jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-10" name="back window 2 frame mullion" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="wall-back-7" name="back wall pier 3" engineering={{ material: "PLYWOOD" }} material={{"color":"#9c7a60", "roughness":0.82, "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_diff_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_arm_1k.jpg", "size":[1220, 2440]}}} />
    <body id="wall-back-8" name="back wall under window 3" engineering={{ material: "PLYWOOD" }} material={{"color":"#9c7a60", "roughness":0.82, "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_diff_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_arm_1k.jpg", "size":[1220, 2440]}}} />
    <body id="wall-back-9" name="back wall over window 3" engineering={{ material: "PLYWOOD" }} material={{"color":"#9c7a60", "roughness":0.82, "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_diff_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_arm_1k.jpg", "size":[1220, 2440]}}} />
    <body id="window-glass-3" name="back window 3 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-11" name="back window 3 frame sill" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-12" name="back window 3 frame head" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-13" name="back window 3 frame left jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-14" name="back window 3 frame right jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-15" name="back window 3 frame mullion" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="wall-back-10" name="back wall pier 4" engineering={{ material: "PLYWOOD" }} material={{"color":"#9c7a60", "roughness":0.82, "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_diff_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_arm_1k.jpg", "size":[1220, 2440]}}} />
    <body id="wall-back-11" name="back wall under window 4" engineering={{ material: "PLYWOOD" }} material={{"color":"#9c7a60", "roughness":0.82, "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_diff_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_arm_1k.jpg", "size":[1220, 2440]}}} />
    <body id="wall-back-12" name="back wall over window 4" engineering={{ material: "PLYWOOD" }} material={{"color":"#9c7a60", "roughness":0.82, "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_diff_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_arm_1k.jpg", "size":[1220, 2440]}}} />
    <body id="window-glass-4" name="back window 4 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-16" name="back window 4 frame sill" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-17" name="back window 4 frame head" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-18" name="back window 4 frame left jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-19" name="back window 4 frame right jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-20" name="back window 4 frame mullion" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="wall-back-13" name="back wall pier 5" engineering={{ material: "PLYWOOD" }} material={{"color":"#9c7a60", "roughness":0.82, "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_diff_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_arm_1k.jpg", "size":[1220, 2440]}}} />
    <body id="wall-right-1" name="right wall pier 1" engineering={{ material: "PLYWOOD" }} material={{"color":"#9c7a60", "roughness":0.82, "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_diff_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_arm_1k.jpg", "size":[1220, 2440]}}} />
    <body id="wall-right-2" name="right wall under window 1" engineering={{ material: "PLYWOOD" }} material={{"color":"#9c7a60", "roughness":0.82, "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_diff_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_arm_1k.jpg", "size":[1220, 2440]}}} />
    <body id="wall-right-3" name="right wall over window 1" engineering={{ material: "PLYWOOD" }} material={{"color":"#9c7a60", "roughness":0.82, "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_diff_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_arm_1k.jpg", "size":[1220, 2440]}}} />
    <body id="window-glass-5" name="right window 1 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-21" name="right window 1 frame sill" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-22" name="right window 1 frame head" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-23" name="right window 1 frame left jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-24" name="right window 1 frame right jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-25" name="right window 1 frame mullion" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="wall-right-4" name="right wall pier 2" engineering={{ material: "PLYWOOD" }} material={{"color":"#9c7a60", "roughness":0.82, "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_diff_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_arm_1k.jpg", "size":[1220, 2440]}}} />
    <body id="wall-right-5" name="right wall under window 2" engineering={{ material: "PLYWOOD" }} material={{"color":"#9c7a60", "roughness":0.82, "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_diff_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_arm_1k.jpg", "size":[1220, 2440]}}} />
    <body id="wall-right-6" name="right wall over window 2" engineering={{ material: "PLYWOOD" }} material={{"color":"#9c7a60", "roughness":0.82, "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_diff_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_arm_1k.jpg", "size":[1220, 2440]}}} />
    <body id="window-glass-6" name="right window 2 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-26" name="right window 2 frame sill" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-27" name="right window 2 frame head" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-28" name="right window 2 frame left jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-29" name="right window 2 frame right jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-30" name="right window 2 frame mullion" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="wall-right-7" name="right wall pier 3" engineering={{ material: "PLYWOOD" }} material={{"color":"#9c7a60", "roughness":0.82, "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_diff_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_arm_1k.jpg", "size":[1220, 2440]}}} />
    <body id="wall-right-8" name="right wall under window 3" engineering={{ material: "PLYWOOD" }} material={{"color":"#9c7a60", "roughness":0.82, "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_diff_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_arm_1k.jpg", "size":[1220, 2440]}}} />
    <body id="wall-right-9" name="right wall over window 3" engineering={{ material: "PLYWOOD" }} material={{"color":"#9c7a60", "roughness":0.82, "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_diff_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_arm_1k.jpg", "size":[1220, 2440]}}} />
    <body id="window-glass-7" name="right window 3 glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-31" name="right window 3 frame sill" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-32" name="right window 3 frame head" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-33" name="right window 3 frame left jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-34" name="right window 3 frame right jamb" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="window-frame-35" name="right window 3 frame mullion" material={{"preset":"aluminum", "color":"#c9ccd0", "roughness":0.45}} />
    <body id="wall-right-10" name="right wall pier 4" engineering={{ material: "PLYWOOD" }} material={{"color":"#9c7a60", "roughness":0.82, "maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_diff_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/walnut_veneer/1k/textures/walnut_veneer_arm_1k.jpg", "size":[1220, 2440]}}} />
    <body id="desk-1" name="desk A1" engineering={{ material: "S235JR" }} />
    <body id="chair-1" name="chair A1" engineering={{ material: "LEATHER" }} />
    <body id="desk-2" name="desk A2" engineering={{ material: "S235JR" }} />
    <body id="chair-2" name="chair A2" engineering={{ material: "LEATHER" }} />
    <body id="desk-3" name="desk A3" engineering={{ material: "S235JR" }} />
    <body id="chair-3" name="chair A3" engineering={{ material: "LEATHER" }} />
    <body id="desk-4" name="desk A4" engineering={{ material: "S235JR" }} />
    <body id="chair-4" name="chair A4" engineering={{ material: "LEATHER" }} />
    <body id="desk-5" name="desk B1" engineering={{ material: "S235JR" }} />
    <body id="chair-5" name="chair B1" engineering={{ material: "LEATHER" }} />
    <body id="desk-6" name="desk B2" engineering={{ material: "S235JR" }} />
    <body id="chair-6" name="chair B2" engineering={{ material: "LEATHER" }} />
    <body id="desk-7" name="desk B3" engineering={{ material: "S235JR" }} />
    <body id="chair-7" name="chair B3" engineering={{ material: "LEATHER" }} />
    <body id="desk-8" name="desk B4" engineering={{ material: "S235JR" }} />
    <body id="chair-8" name="chair B4" engineering={{ material: "LEATHER" }} />
    <body id="desk-9" name="desk C1" engineering={{ material: "S235JR" }} />
    <body id="chair-9" name="chair C1" engineering={{ material: "LEATHER" }} />
    <body id="desk-10" name="desk C2" engineering={{ material: "S235JR" }} />
    <body id="chair-10" name="chair C2" engineering={{ material: "LEATHER" }} />
    <body id="desk-11" name="desk C3" engineering={{ material: "S235JR" }} />
    <body id="chair-11" name="chair C3" engineering={{ material: "LEATHER" }} />
    <body id="desk-12" name="manager's desk" engineering={{ material: "S235JR" }} />
    <body id="chair-12" name="manager's chair" engineering={{ material: "NYLON-6-6" }} />
  </part>
);
