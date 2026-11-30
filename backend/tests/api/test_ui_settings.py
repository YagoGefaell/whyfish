"""Interface settings (phase 6.5): defaults, saving and validation."""

from fastapi.testclient import TestClient

from app.api.ui_settings import KEYS
from app.settings_store import set_setting


def test_defaults_then_saved(client: TestClient) -> None:
    assert client.get("/api/settings/ui").json() == {
        "color_mode": "system",
        "board": "brown",
        "pieces": "cburnett",
        "sound": True,
        "volume": 70,
        "reduced_motion": False,
    }
    chosen = {
        "color_mode": "dark",
        "board": "slate",
        "pieces": "rhosgfx",
        "sound": False,
        "volume": 35,
        "reduced_motion": True,
    }
    assert client.put("/api/settings/ui", json=chosen).json() == chosen
    assert client.get("/api/settings/ui").json() == chosen


OK = {
    "color_mode": "light",
    "board": "brown",
    "pieces": "cburnett",
    "sound": True,
    "volume": 50,
    "reduced_motion": False,
}


def test_rejects_unknown_values(client: TestClient) -> None:
    for bad in ({"color_mode": "sepia"}, {"pieces": "merida"}, {"volume": 101}, {"volume": -1}):
        assert client.put("/api/settings/ui", json={**OK, **bad}).status_code == 422


def test_stale_stored_value_falls_back_to_default(client: TestClient) -> None:
    db = client.app.state.db_engine  # type: ignore[attr-defined]
    set_setting(db, KEYS["board"], "marble")  # a board that no longer exists
    assert client.get("/api/settings/ui").json()["board"] == "brown"


def test_sound_default_comes_from_the_environment(client: TestClient) -> None:
    client.app.state.settings.ui_sound_default = False  # type: ignore[attr-defined]
    assert client.get("/api/settings/ui").json()["sound"] is False
