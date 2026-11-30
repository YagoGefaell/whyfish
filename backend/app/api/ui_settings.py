"""Interface settings (phase 6.5): colour mode, board, pieces, sound and motion (AppSetting)."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from sqlalchemy import Engine as DbEngine

from app.api.deps import get_settings_dep
from app.config import UI, Settings
from app.settings_store import get_setting, set_setting

router = APIRouter()

ColorMode = Literal["system", "light", "dark"]
BoardTheme = Literal["brown", "blue", "gray", "wood", "slate"]
PieceSet = Literal["cburnett", "mpchess", "chessnut", "rhosgfx"]

COLOR_MODES: tuple[str, ...] = ("system", "light", "dark")
BOARDS: tuple[str, ...] = ("brown", "blue", "gray", "wood", "slate")
PIECE_SETS: tuple[str, ...] = ("cburnett", "mpchess", "chessnut", "rhosgfx")

KEYS = {
    "color_mode": "ui_color_mode",
    "board": "ui_board",
    "pieces": "ui_pieces",
    "sound": "ui_sound",
    "volume": "ui_volume",
    "reduced_motion": "ui_reduced_motion",
}


class UiSettings(BaseModel):
    color_mode: ColorMode
    board: BoardTheme
    pieces: PieceSet
    sound: bool
    volume: int = Field(ge=0, le=100)
    reduced_motion: bool


def get_db(request: Request) -> DbEngine:
    db: DbEngine = request.app.state.db_engine
    return db


Db = Annotated[DbEngine, Depends(get_db)]
Config = Annotated[Settings, Depends(get_settings_dep)]


def _pick(db: DbEngine, key: str, default: str, allowed: tuple[str, ...]) -> str:
    """A stored value, or the default if missing or no longer valid (e.g. a removed board)."""
    value = get_setting(db, key, default)
    return value if value in allowed else default


def _flag(db: DbEngine, key: str, default: bool) -> bool:
    return get_setting(db, key, "1" if default else "0") == "1"


def _volume(db: DbEngine) -> int:
    try:
        return max(0, min(100, int(get_setting(db, KEYS["volume"], str(UI.volume)))))
    except ValueError:
        return UI.volume


def read_ui_settings(db: DbEngine, config: Settings) -> UiSettings:
    return UiSettings.model_validate(
        {
            "color_mode": _pick(db, KEYS["color_mode"], UI.color_mode, COLOR_MODES),
            "board": _pick(db, KEYS["board"], UI.board, BOARDS),
            "pieces": _pick(db, KEYS["pieces"], UI.pieces, PIECE_SETS),
            "sound": _flag(db, KEYS["sound"], config.ui_sound_default),
            "volume": _volume(db),
            "reduced_motion": _flag(db, KEYS["reduced_motion"], UI.reduced_motion),
        }
    )


@router.get("/settings/ui")
def get_ui_settings(db: Db, config: Config) -> UiSettings:
    return read_ui_settings(db, config)


@router.put("/settings/ui")
def put_ui_settings(body: UiSettings, db: Db, config: Config) -> UiSettings:
    for field, key in KEYS.items():
        value = getattr(body, field)
        set_setting(db, key, ("1" if value else "0") if isinstance(value, bool) else str(value))
    return read_ui_settings(db, config)
