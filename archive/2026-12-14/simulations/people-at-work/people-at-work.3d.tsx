// people-at-work: People at work. A design in code; its runs are simulated.
// The room is box features whose bodies say what they are made of (engineering.material: a grade of the materials
// tables, global/materials/building.csv, from which the simulation takes density and friction) and how they look
// (material.maps: Poly Haven's CC0 texture sets, read by address). Everything in it is a model placed from the Library
// by address; nothing is drawn from primitives but the room's own slabs, the glass and the window frames.
//
// People (4): human avatars (cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx) dressed for the
// decade, each run by its humanoid routine (a policy of the scene, docs/formats.md § a person in the scene); the
// scene agent Guide may take dev over.
//   ana: works at seat 1 (a stool at a desk, facing its screen): sits on its stool, types, stands and walks off and back
//   cleo: works at seat 2 (a stool at a desk, facing its screen): sits on its stool, types, stands and walks off and back
//   ben: walks his rounds across the room and back
//   dev: stands and looks about until the Guide gives him a goal
// A seat sat on is the Library's metal stool (metal_stool_02), fixed: a chair on castors threw who sat on it, and a
// padded block (an ottoman) pushed the shins of whoever turned on it.
//
// The seats an avatar can take (its pelvis over the point, facing the angle, 0° = +x, 90° = +y):
//   seat  1: [-1200, 1700, 460] mm, facing 90°: a stool at a desk, facing its screen
//   seat  2: [1200, 1700, 460] mm, facing 90°: a stool at a desk, facing its screen
// Walking aisles, clear of furniture:
//   the middle of the room, x = -2600 to 2600, y = -2400 to 900
//   in front of the desks, y = 600 to 1000
//
// Models (each placed by its address; a CC BY 4.0 model credits its author):
//   assets/objaverse/000-047/b7341ee22ddd43efaef9ad3016a224f3.glb: "(CS) Ascend - Sit-stand, Workstation, Black" by chairsolutions, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/b7341ee22ddd43efaef9ad3016a224f3
//   assets/objaverse/000-009/d61d0514dd70422596a3f15c3dae5682.glb: "Computer Monitor" by Sonic853, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/d61d0514dd70422596a3f15c3dae5682
//   assets/objaverse/000-001/f6e075923dd149858606a756e5961bc8.glb: "Space Gray Laptop" by Kaminton, CC-BY-4.0 (credit the author), https://sketchfab.com/3d-models/f6e075923dd149858606a756e5961bc8
//   assets/polyhaven/models/wooden_bookshelf_worn: "wooden bookshelf worn" by Poly Haven, CC0-1.0, https://polyhaven.com/a/wooden_bookshelf_worn
//   assets/polyhaven/models/potted_plant_01: "potted plant 01" by Poly Haven, CC0-1.0, https://polyhaven.com/a/potted_plant_01
//   assets/polyhaven/models/potted_plant_02: "potted plant 02" by Poly Haven, CC0-1.0, https://polyhaven.com/a/potted_plant_02
//   assets/polyhaven/models/modern_arm_chair_01: "modern arm chair 01" by Poly Haven, CC0-1.0, https://polyhaven.com/a/modern_arm_chair_01
//   assets/polyhaven/models/wall_clock: "wall clock" by Poly Haven, CC0-1.0, https://polyhaven.com/a/wall_clock
//   assets/polyhaven/models/modern_ceiling_lamp_01: "modern ceiling lamp 01" by Poly Haven, CC0-1.0, https://polyhaven.com/a/modern_ceiling_lamp_01
//   assets/polyhaven/models/metal_stool_02: "metal stool 02" by Poly Haven, CC0-1.0, https://polyhaven.com/a/metal_stool_02
//   textures: Poly Haven (CC0-1.0), https://polyhaven.com/textures, under cloud://home/user-commandagi/assets/polyhaven/textures/
export default () => (
  <part name="People at work">
    <slot name="description" value={"Four people in a small office, each a human avatar (cloud://home/user-commandagi/global/devices/human-avatar): rigged, dressed and moved only by its own joints' motors and its feet on the floor, with a balance aid that keeps its pelvis upright. Ana walks to her desk, sits, types, stands and walks off; Ben walks his rounds; Cleo works at the other desk; Dev looks about until someone gives him a goal: the scene agent Guide can take him over (its goals go to his harness). Each harness is a humanoid policy: its routine of goals is code in this file. The desks, stools, screens, shelf, plants and chair are Library models placed by address."} />
    <slot name="scene" value={{
    hz: 240, record_hz: 30, iterations: 16, gravity: [0, 0, -9.81], seed: 2025,
    robots: [
      {id: "ana", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [-2.4, -1.6, 0], yaw: 1.5708, look: {body: "masculine", age_years: 34, ethnicity: {african: 0.6, caucasian: 0.4}, height_m: 1.74, weight: 0.55, muscle: 0.55, hair_style: "short", outfit: "shirt_jeans", footwear: "leather_shoes", skin: [0.58, 0.4, 0.29], hair: [0.55, 0.38, 0.2], top: [0.3, 0.3, 0.32], bottom: [0.7, 0.64, 0.54], shoes: [0.5, 0.42, 0.34]}},
      {id: "cleo", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [1.6, 0.4, 0], yaw: 1.5708, look: {body: "feminine", age_years: 52, ethnicity: {african: 1}, height_m: 1.66, weight: 0.6, hair_style: "long", outfit: "blouse_skirt", footwear: "black_shoes", skin: [0.3, 0.2, 0.15], hair: [0.3, 0.18, 0.1], top: [0.9, 0.88, 0.82], bottom: [0.55, 0.5, 0.42], shoes: [0.93, 0.92, 0.9]}},
      {id: "ben", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [2.4, 0.2, 0], yaw: 3.1416, look: {body: "masculine", age_years: 61, ethnicity: {caucasian: 1}, height_m: 1.71, weight: 0.4, proportions: 0.6, hair_style: "short_swept", outfit: "suit_tie", footwear: "black_shoes", skin: [0.86, 0.66, 0.53], hair: [0.78, 0.66, 0.45], top: [0.83, 0.78, 0.68], bottom: [0.26, 0.26, 0.28], shoes: [0.5, 0.42, 0.34]}},
      {id: "dev", device: "cloud://home/user-commandagi/global/devices/human-avatar/definition.tsx", at: [0.4, -2.2, 0], yaw: 1.2043, look: {body: "feminine", age_years: 27, ethnicity: {african: 0.7, asian: 0.3}, height_m: 1.7, weight: 0.65, muscle: 0.6, hair_style: "ponytail", outfit: "fitted_tee_jeans", footwear: "white_trainers", skin: [0.42, 0.28, 0.2], hair: [0.1, 0.07, 0.05], top: [0.6, 0.66, 0.55], bottom: [0.7, 0.64, 0.54], shoes: [0.93, 0.92, 0.9]}},
    ],
    policies: [
      {id: "ana-day", kind: "humanoid", unit: "ana", repeat: true, routine: [{do: "walk", route: [[-2.4, 0.2], [-1.2, 0.8]]}, {do: "sit", seat: [-1.2, 1.7, 0.47], facing: 4.7124}, {do: "turn", heading: 1.5708}, {do: "idle", activity: "type", seconds: 14, at: [-1.2, 2.12, 0.8]}, {do: "idle", activity: "look", seconds: 4}, {do: "turn", heading: 4.7124}, {do: "stand"}, {do: "walk", route: [[-1.6, 0.2], [-2.4, -0.6], [-2.4, -1.6]]}, {do: "idle", activity: "look", seconds: 4, wait: 1}]},
      {id: "cleo-day", kind: "humanoid", unit: "cleo", repeat: true, routine: [{do: "walk", route: [[1.2, 0.4], [1.2, 0.8]]}, {do: "sit", seat: [1.2, 1.7, 0.47], facing: 4.7124}, {do: "turn", heading: 1.5708}, {do: "idle", activity: "type", seconds: 20, at: [1.2, 2.12, 0.8]}, {do: "idle", activity: "look", seconds: 4}, {do: "turn", heading: 4.7124}, {do: "stand"}, {do: "walk", route: [[1.9, 0.4], [2.4, -0.9]]}, {do: "idle", activity: "look", seconds: 4, wait: 1}]},
      {id: "ben-day", kind: "humanoid", unit: "ben", repeat: true, routine: [{do: "walk", route: [[1, -0.3], [-0.4, -0.6], [-1.4, -0.9]]}, {do: "idle", activity: "look", seconds: 3}, {do: "walk", route: [[-0.4, -0.6], [1, -0.3], [2.4, 0.2]]}, {do: "idle", activity: "look", seconds: 3}]},
      {id: "dev-day", kind: "humanoid", unit: "dev", repeat: false, routine: [{do: "idle", activity: "look"}]},
    ],
    agents: [
      {id: "guide", units: ["dev"], label: "Guide", instructions: "You can take over dev,  a person in this office. Give goals that keep to its aisles: the middle of the room,  x = -2600 to 2600,  y = -2400 to 900; in front of the desks,  y = 600 to 1000. Read your state before and after each goal."},
    ],
  }} />
    <slot name="dynamics" value={{ bindings: [{"feature":"floor-*","solver":"rigid","fixed":true},{"feature":"ceiling-*","solver":"rigid","fixed":true},{"feature":"wall-*","solver":"rigid","fixed":true},{"feature":"window-*","solver":"rigid","fixed":true},{"feature":"desk-1","solver":"rigid","fixed":true},{"feature":"monitor-1","solver":"rigid","fixed":true},{"feature":"laptop-1","solver":"rigid","fixed":true},{"feature":"desk-2","solver":"rigid","fixed":true},{"feature":"monitor-2","solver":"rigid","fixed":true},{"feature":"laptop-2","solver":"rigid","fixed":true},{"feature":"bookshelf-1","solver":"rigid","fixed":true},{"feature":"plant-1","solver":"rigid","fixed":true},{"feature":"plant-2","solver":"rigid","fixed":true},{"feature":"clock-1","solver":"rigid","fixed":true},{"feature":"pendant-1","solver":"rigid","fixed":true},{"feature":"pendant-2","solver":"rigid","fixed":true},{"feature":"chair-1","solver":"rigid","fixed":true},{"feature":"chair-2","solver":"rigid","fixed":true},{"feature":"armchair-1","solver":"rigid","mass":20}] }} />
    <box id="floor-1" name="floor" center={[0, 0, -100]} size={[7300, 6300, 200]} operation="new" />
    <box id="ceiling-1" name="ceiling" center={[0, 0, 2760]} size={[7300, 6300, 120]} operation="new" />
    <box id="wall-front-1" name="wall-front" center={[0, -3075, 1350]} size={[7300, 150, 2700]} operation="new" />
    <box id="wall-left-1" name="wall-left" center={[-3575, 0, 1350]} size={[150, 6000, 2700]} operation="new" />
    <box id="wall-back-1" name="wall-back" center={[-3275, 3075, 1350]} size={[450, 150, 2700]} operation="new" />
    <box id="wall-back-2" name="wall-back" center={[-1750, 3075, 425]} size={[2600, 150, 850]} operation="new" />
    <box id="wall-back-3" name="wall-back" center={[-1750, 3075, 2525]} size={[2600, 150, 350]} operation="new" />
    <box id="window-glass-1" name="window-glass" center={[-1750, 3075, 1600]} size={[2600, 8, 1500]} operation="new" />
    <box id="window-frame-1" name="window-frame" center={[-1750, 3075, 875]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-2" name="window-frame" center={[-1750, 3075, 2325]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-3" name="window-frame" center={[-3025, 3075, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="window-frame-4" name="window-frame" center={[-475, 3075, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="window-frame-5" name="window-frame" center={[-1750, 3075, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="wall-back-4" name="wall-back" center={[0, 3075, 1350]} size={[900, 150, 2700]} operation="new" />
    <box id="wall-back-5" name="wall-back" center={[1750, 3075, 425]} size={[2600, 150, 850]} operation="new" />
    <box id="wall-back-6" name="wall-back" center={[1750, 3075, 2525]} size={[2600, 150, 350]} operation="new" />
    <box id="window-glass-2" name="window-glass" center={[1750, 3075, 1600]} size={[2600, 8, 1500]} operation="new" />
    <box id="window-frame-6" name="window-frame" center={[1750, 3075, 875]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-7" name="window-frame" center={[1750, 3075, 2325]} size={[2600, 130, 50]} operation="new" />
    <box id="window-frame-8" name="window-frame" center={[475, 3075, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="window-frame-9" name="window-frame" center={[3025, 3075, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="window-frame-10" name="window-frame" center={[1750, 3075, 1600]} size={[50, 130, 1500]} operation="new" />
    <box id="wall-back-7" name="wall-back" center={[3275, 3075, 1350]} size={[450, 150, 2700]} operation="new" />
    <box id="wall-right-1" name="wall-right" center={[3575, -2775, 1350]} size={[150, 450, 2700]} operation="new" />
    <box id="wall-right-2" name="wall-right" center={[3575, -1500, 425]} size={[150, 2100, 850]} operation="new" />
    <box id="wall-right-3" name="wall-right" center={[3575, -1500, 2525]} size={[150, 2100, 350]} operation="new" />
    <box id="window-glass-3" name="window-glass" center={[3575, -1500, 1600]} size={[8, 2100, 1500]} operation="new" />
    <box id="window-frame-11" name="window-frame" center={[3575, -1500, 875]} size={[130, 2100, 50]} operation="new" />
    <box id="window-frame-12" name="window-frame" center={[3575, -1500, 2325]} size={[130, 2100, 50]} operation="new" />
    <box id="window-frame-13" name="window-frame" center={[3575, -2525, 1600]} size={[130, 50, 1500]} operation="new" />
    <box id="window-frame-14" name="window-frame" center={[3575, -475, 1600]} size={[130, 50, 1500]} operation="new" />
    <box id="window-frame-15" name="window-frame" center={[3575, -1500, 1600]} size={[130, 50, 1500]} operation="new" />
    <box id="wall-right-4" name="wall-right" center={[3575, 0, 1350]} size={[150, 900, 2700]} operation="new" />
    <box id="wall-right-5" name="wall-right" center={[3575, 1500, 425]} size={[150, 2100, 850]} operation="new" />
    <box id="wall-right-6" name="wall-right" center={[3575, 1500, 2525]} size={[150, 2100, 350]} operation="new" />
    <box id="window-glass-4" name="window-glass" center={[3575, 1500, 1600]} size={[8, 2100, 1500]} operation="new" />
    <box id="window-frame-16" name="window-frame" center={[3575, 1500, 875]} size={[130, 2100, 50]} operation="new" />
    <box id="window-frame-17" name="window-frame" center={[3575, 1500, 2325]} size={[130, 2100, 50]} operation="new" />
    <box id="window-frame-18" name="window-frame" center={[3575, 475, 1600]} size={[130, 50, 1500]} operation="new" />
    <box id="window-frame-19" name="window-frame" center={[3575, 2525, 1600]} size={[130, 50, 1500]} operation="new" />
    <box id="window-frame-20" name="window-frame" center={[3575, 1500, 1600]} size={[130, 50, 1500]} operation="new" />
    <box id="wall-right-7" name="wall-right" center={[3575, 2775, 1350]} size={[150, 450, 2700]} operation="new" />
    <externalPart id="desk-1" name="desk" fileName="cloud://home/user-commandagi/assets/objaverse/000-047/b7341ee22ddd43efaef9ad3016a224f3.glb" importer="glb" placement={{ position: [-1416.488, 2263.721, 0], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.020918 }} operation="new" />
    <externalPart id="monitor-1" name="monitor" fileName="cloud://home/user-commandagi/assets/objaverse/000-009/d61d0514dd70422596a3f15c3dae5682.glb" importer="glb" placement={{ position: [-1460.357, 2672.857, 363.929], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.019286 }} operation="new" />
    <externalPart id="laptop-1" name="laptop" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/f6e075923dd149858606a756e5961bc8.glb" importer="glb" placement={{ position: [-750, 2452.56, 744.64], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.16 }} operation="new" />
    <externalPart id="chair-1" name="seat" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_stool_02/1k/metal_stool_02_1k.gltf" importer="gltf" placement={{ position: [-1200, 1701.5, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="desk-2" name="desk" fileName="cloud://home/user-commandagi/assets/objaverse/000-047/b7341ee22ddd43efaef9ad3016a224f3.glb" importer="glb" placement={{ position: [983.512, 2263.721, 0], quaternion: [0, 0.7071068, 0.7071068, 0], scale: 0.020918 }} operation="new" />
    <externalPart id="monitor-2" name="monitor" fileName="cloud://home/user-commandagi/assets/objaverse/000-009/d61d0514dd70422596a3f15c3dae5682.glb" importer="glb" placement={{ position: [939.643, 2672.857, 363.929], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.019286 }} operation="new" />
    <externalPart id="laptop-2" name="laptop" fileName="cloud://home/user-commandagi/assets/objaverse/000-001/f6e075923dd149858606a756e5961bc8.glb" importer="glb" placement={{ position: [1650, 2452.56, 744.64], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 0.16 }} operation="new" />
    <externalPart id="chair-2" name="seat" fileName="cloud://home/user-commandagi/assets/polyhaven/models/metal_stool_02/1k/metal_stool_02_1k.gltf" importer="gltf" placement={{ position: [1200, 1701.5, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="bookshelf-1" name="bookshelf" fileName="cloud://home/user-commandagi/assets/polyhaven/models/wooden_bookshelf_worn/1k/wooden_bookshelf_worn_1k.gltf" importer="gltf" placement={{ position: [-3250, 400, 0], quaternion: [0.5, -0.5, -0.5, 0.5], scale: 0.87252 }} operation="new" />
    <externalPart id="plant-1" name="plant" fileName="cloud://home/user-commandagi/assets/polyhaven/models/potted_plant_01/1k/potted_plant_01_1k.gltf" importer="gltf" placement={{ position: [3044.5, -1747, 14], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="plant-2" name="plant" fileName="cloud://home/user-commandagi/assets/polyhaven/models/potted_plant_02/1k/potted_plant_02_1k.gltf" importer="gltf" placement={{ position: [-3003.5, -2641.5, 0], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="armchair-1" name="armchair" fileName="cloud://home/user-commandagi/assets/polyhaven/models/modern_arm_chair_01/1k/modern_arm_chair_01_1k.gltf" importer="gltf" placement={{ position: [2760.458, -2244.492, 0], quaternion: [0.2705981, 0.6532815, 0.6532815, 0.2705981], scale: 1 }} operation="new" />
    <externalPart id="clock-1" name="clock" fileName="cloud://home/user-commandagi/assets/polyhaven/models/wall_clock/1k/wall_clock_1k.gltf" importer="gltf" placement={{ position: [-22.031, -2980, 2150], quaternion: [0.5, 0.5, 0.5, 0.5], scale: 0.9375 }} operation="new" />
    <externalPart id="pendant-1" name="pendant" fileName="cloud://home/user-commandagi/assets/polyhaven/models/modern_ceiling_lamp_01/1k/modern_ceiling_lamp_01_1k.gltf" importer="gltf" placement={{ position: [-1200, 1801.5, 1527], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />
    <externalPart id="pendant-2" name="pendant" fileName="cloud://home/user-commandagi/assets/polyhaven/models/modern_ceiling_lamp_01/1k/modern_ceiling_lamp_01_1k.gltf" importer="gltf" placement={{ position: [1200, 1801.5, 1527], quaternion: [0.7071068, 0, 0, 0.7071068], scale: 1 }} operation="new" />

    <body id="floor-1" name="floor" engineering={{ material: "CONCRETE-DENSE" }} material={{"maps":{"color":"cloud://home/user-commandagi/assets/polyhaven/textures/white_oak_veneer/1k/textures/white_oak_veneer_diff_1k.jpg", "normal":"cloud://home/user-commandagi/assets/polyhaven/textures/white_oak_veneer/1k/textures/white_oak_veneer_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/white_oak_veneer/1k/textures/white_oak_veneer_arm_1k.jpg", "ao":"cloud://home/user-commandagi/assets/polyhaven/textures/white_oak_veneer/1k/textures/white_oak_veneer_arm_1k.jpg", "size":[1200, 1200]}}} />
    <body id="ceiling-1" name="ceiling" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f6f6f4", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/white_plaster_02/1k/textures/white_plaster_02_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/white_plaster_02/1k/textures/white_plaster_02_rough_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-front-1" name="wall-front" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f1ede6", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-left-1" name="wall-left" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f1ede6", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-back-1" name="wall-back" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f1ede6", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-back-2" name="wall-back" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f1ede6", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-back-3" name="wall-back" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f1ede6", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="window-glass-1" name="window-glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-1" name="window-frame" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-2" name="window-frame" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-3" name="window-frame" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-4" name="window-frame" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-5" name="window-frame" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="wall-back-4" name="wall-back" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f1ede6", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-back-5" name="wall-back" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f1ede6", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-back-6" name="wall-back" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f1ede6", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="window-glass-2" name="window-glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-6" name="window-frame" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-7" name="window-frame" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-8" name="window-frame" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-9" name="window-frame" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-10" name="window-frame" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="wall-back-7" name="wall-back" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f1ede6", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-right-1" name="wall-right" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f1ede6", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-right-2" name="wall-right" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f1ede6", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-right-3" name="wall-right" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f1ede6", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="window-glass-3" name="window-glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-11" name="window-frame" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-12" name="window-frame" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-13" name="window-frame" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-14" name="window-frame" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-15" name="window-frame" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="wall-right-4" name="wall-right" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f1ede6", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-right-5" name="wall-right" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f1ede6", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="wall-right-6" name="wall-right" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f1ede6", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="window-glass-4" name="window-glass" engineering={{ material: "GLASS-COMMON" }} material={{"preset":"glass", "thickness":6, "color":"#eef4f2"}} />
    <body id="window-frame-16" name="window-frame" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-17" name="window-frame" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-18" name="window-frame" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-19" name="window-frame" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="window-frame-20" name="window-frame" material={{"preset":"anodized-aluminum", "color":"#2d2f33"}} />
    <body id="wall-right-7" name="wall-right" engineering={{ material: "PLASTERBOARD" }} material={{"color":"#f1ede6", "maps":{"normal":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_nor_gl_1k.jpg", "roughness":"cloud://home/user-commandagi/assets/polyhaven/textures/painted_plaster_wall/1k/textures/painted_plaster_wall_arm_1k.jpg", "size":[1500, 1500]}}} />
    <body id="desk-1" name="desk" engineering={{ material: "OAK-WHITE" }} />
    <body id="chair-1" name="chair" engineering={{ material: "NYLON-6-6" }} />
    <body id="desk-2" name="desk" engineering={{ material: "OAK-WHITE" }} />
    <body id="chair-2" name="chair" engineering={{ material: "NYLON-6-6" }} />
  </part>
);
