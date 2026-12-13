# Attribution & Robot Asset Provenance

This repository is licensed under the **MIT License** (`LICENSE`).

`embodied_computer_world/data/robots_catalog.json.gz` contains MIT-licensed descriptive metadata,
kinematic trees, joint limits, lumped inertial parameters, and pinned upstream URLs + SHA-256 digests
extracted from the **CommandAGI Assets Library** (`CommandAGI/commandagi`).

**No third-party 3D mesh files (STL, OBJ, GLB, DAE) or upstream GPL/CC-BY-SA archives are embedded
or redistributed in this repository.** When a user opts into `model_mode="upstream_mjcf"` or calls
`fetch_upstream_mjcf(robot_id)`, files are downloaded directly from each robot's original upstream
public repository (e.g. `google-deepmind/mujoco_menagerie`, `robot-descriptions`, or vendor GitHub
repositories) and verified against their pinned SHA-256 digests. Each robot's `source.license`,
`source.url`, and `source.publisher` are preserved in the catalog so downstream users can verify
compliance with upstream licenses.
