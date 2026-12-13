"""Catalog integrity tests over ALL 591 CommandAGI Assets Library robots."""
from embodied_computer_world import get_robot, list_robots, load_catalog, search_robots


def test_catalog_contains_all_commandagi_robots():
    cat = load_catalog()
    assert len(cat) >= 590, f"Expected >= 590 articulated robots, got {len(cat)}"
    cats = cat.categories()
    for expected_cat in ("arm", "humanoid", "dexterous_hand", "dual_arm", "quadruped", "mobile_manipulator", "gripper"):
        assert cats.get(expected_cat, 0) > 0, f"Missing category {expected_cat}"


def test_featured_and_first_party_robots_present():
    required = [
        "unitree-g1",
        "unitree-g1-dex3",
        "franka-emika-panda",
        "universal-robots-ur5e",
        "ufactory-xarm7",
        "shadow-hand-right",
        "wonik-allegro-hand-right",
        "boston-dynamics-spot",
        "apptronik-apollo",
        "booster-t1",
        "reachy-2",
        "so101",
        "stanford-tidybot",
        "commandagi-centaur-001",
        "commandagi-centaur-002",
        "commandagi-deskassistant-002",
    ]
    for rid in required:
        spec = get_robot(rid)
        assert spec.id == rid
        assert spec.dof > 0
        assert len(spec.joints) == spec.dof


def test_aliases_and_search_and_filters():
    assert get_robot("g1").id == "unitree-g1"
    assert get_robot("franka").id == "franka-emika-panda"
    assert get_robot("ur5e").id == "universal-robots-ur5e"
    assert get_robot("centaur").id == "commandagi-centaur-001"

    humanoids = list_robots(category="humanoid", min_dof=10)
    assert len(humanoids) >= 20
    assert all(r.category == "humanoid" and r.dof >= 10 for r in humanoids)

    hits = search_robots("unitree")
    assert any(r.id == "unitree-g1" for r in hits)
