from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.models.entities import (
    InboxItem,
    PantryItem,
    Recipe,
    RecipeIngredient,
    ShoppingItem,
    Task,
    User,
)

router = APIRouter(prefix="/sync", tags=["Sync"])


class SyncChange(BaseModel):
    entity: str
    op: str = "upsert"
    id: Optional[int] = None
    client_uid: Optional[str] = None
    base_version: Optional[int] = None
    data: Optional[Dict[str, Any]] = None


class SyncPushRequest(BaseModel):
    changes: List[SyncChange] = Field(default_factory=list)


class SyncPushResult(BaseModel):
    entity: str
    client_uid: Optional[str] = None
    id: Optional[int] = None
    status: str
    version: Optional[int] = None
    record: Optional[Dict[str, Any]] = None
    error: Optional[str] = None


class SyncPushResponse(BaseModel):
    results: List[SyncPushResult]
    server_time: datetime


def _iso(value: Optional[datetime]) -> Optional[str]:
    return value.isoformat() if value else None


def _coerce_datetime(value: Any) -> Optional[datetime]:
    if value is None or isinstance(value, datetime):
        if isinstance(value, datetime) and value.tzinfo is not None:
            return value.astimezone(timezone.utc).replace(tzinfo=None)
        return value
    text = str(value).strip()
    if not text:
        return None
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    dt = datetime.fromisoformat(text)
    if dt.tzinfo is not None:
        dt = dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


def _base_sync(obj) -> Dict[str, Any]:
    deleted_at = obj.deleted_at
    if getattr(obj, "removed", False) and deleted_at is None:
        deleted_at = obj.updated_at or obj.created_at
    return {
        "id": obj.id,
        "client_uid": obj.client_uid,
        "version": obj.version or 1,
        "updated_at": _iso(obj.updated_at),
        "deleted_at": _iso(deleted_at),
    }


def _serialize_task(obj: Task) -> Dict[str, Any]:
    data = _base_sync(obj)
    data.update({
        "title": obj.title,
        "description": obj.description,
        "timeframe": obj.timeframe,
        "due_date": _iso(obj.due_date),
        "is_completed": obj.is_completed,
        "done": obj.done,
        "removed": obj.removed,
        "completion_candidate": obj.completion_candidate,
        "category": obj.category,
        "created_at": _iso(obj.created_at),
    })
    return data


def _serialize_inbox(obj: InboxItem) -> Dict[str, Any]:
    data = _base_sync(obj)
    data.update({
        "raw_text": obj.raw_text,
        "source": obj.source,
        "is_processed": obj.is_processed,
        "created_at": _iso(obj.created_at),
    })
    return data


def _serialize_pantry(obj: PantryItem) -> Dict[str, Any]:
    data = _base_sync(obj)
    data.update({
        "name": obj.name,
        "category": obj.category,
        "quantity": obj.quantity,
        "unit": obj.unit,
        "min_threshold": obj.min_threshold,
    })
    return data


def _serialize_shopping(obj: ShoppingItem) -> Dict[str, Any]:
    data = _base_sync(obj)
    data.update({
        "name": obj.name,
        "quantity": obj.quantity,
        "unit": obj.unit,
        "is_bought": obj.is_bought,
        "category": obj.category,
        "from_pantry": obj.from_pantry,
        "created_at": _iso(obj.created_at),
    })
    return data


def _serialize_recipe(obj: Recipe) -> Dict[str, Any]:
    data = _base_sync(obj)
    data.update({
        "title": obj.title,
        "description": obj.description,
        "instructions": obj.instructions,
        "prep_time_minutes": obj.prep_time_minutes,
        "category": obj.category,
        "is_favorite": obj.is_favorite,
        "created_at": _iso(obj.created_at),
        "ingredients": [
            {"id": ing.id, "name": ing.name, "quantity": ing.quantity, "unit": ing.unit}
            for ing in (obj.ingredients or [])
        ],
    })
    return data


def _apply_task(obj: Task, data: Dict[str, Any]) -> None:
    for field in ("title", "description", "timeframe", "is_completed", "done",
                  "removed", "completion_candidate", "category"):
        if field in data:
            setattr(obj, field, data[field])
    if "due_date" in data:
        obj.due_date = _coerce_datetime(data.get("due_date"))
    if "done" in data and "is_completed" not in data:
        obj.is_completed = data["done"]
    elif "is_completed" in data and "done" not in data:
        obj.done = data["is_completed"]


def _apply_inbox(obj: InboxItem, data: Dict[str, Any]) -> None:
    for field in ("raw_text", "source", "is_processed"):
        if field in data:
            setattr(obj, field, data[field])


def _apply_pantry(obj: PantryItem, data: Dict[str, Any]) -> None:
    for field in ("name", "category", "quantity", "unit", "min_threshold"):
        if field in data:
            setattr(obj, field, data[field])


def _apply_shopping(obj: ShoppingItem, data: Dict[str, Any]) -> None:
    for field in ("name", "quantity", "unit", "is_bought", "category", "from_pantry"):
        if field in data:
            setattr(obj, field, data[field])


def _apply_recipe(obj: Recipe, data: Dict[str, Any]) -> None:
    for field in ("title", "description", "instructions", "prep_time_minutes",
                  "category", "is_favorite"):
        if field in data:
            setattr(obj, field, data[field])
    if "ingredients" in data and isinstance(data.get("ingredients"), list):
        ingredients = []
        for item in data["ingredients"]:
            if not isinstance(item, dict) or not item.get("name"):
                continue
            ingredients.append(RecipeIngredient(
                name=str(item["name"]),
                quantity=item.get("quantity", 1.0),
                unit=item.get("unit", "г"),
            ))
        obj.ingredients = ingredients
        obj.version = (obj.version or 1) + 1
        obj.updated_at = datetime.utcnow()


ENTITY_SPECS = {
    "tasks": {
        "model": Task,
        "serialize": _serialize_task,
        "apply": _apply_task,
        "required": ("title",),
    },
    "inbox_items": {
        "model": InboxItem,
        "serialize": _serialize_inbox,
        "apply": _apply_inbox,
        "required": ("raw_text",),
    },
    "pantry_items": {
        "model": PantryItem,
        "serialize": _serialize_pantry,
        "apply": _apply_pantry,
        "required": ("name", "category"),
        "defaults": {"category": "other"},
    },
    "shopping_items": {
        "model": ShoppingItem,
        "serialize": _serialize_shopping,
        "apply": _apply_shopping,
        "required": ("name",),
    },
    "recipes": {
        "model": Recipe,
        "serialize": _serialize_recipe,
        "apply": _apply_recipe,
        "required": ("title",),
    },
}


def _find_record(db: Session, model, user_id: int, change: SyncChange):
    if change.id is not None:
        record = db.query(model).filter(
            model.id == change.id,
            model.user_id == user_id,
        ).first()
        if record is not None:
            return record
    if change.client_uid:
        return db.query(model).filter(
            model.user_id == user_id,
            model.client_uid == change.client_uid,
        ).first()
    return None


@router.get("")
def pull_sync(
    since: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    since_dt = None
    if since:
        try:
            since_dt = _coerce_datetime(since)
        except ValueError:
            raise HTTPException(status_code=400, detail="Некорректный параметр since")

    entities: Dict[str, List[Dict[str, Any]]] = {}
    for name, spec in ENTITY_SPECS.items():
        model = spec["model"]
        query = db.query(model).filter(model.user_id == current_user.id)
        if since_dt is not None:
            query = query.filter(model.updated_at > since_dt)
        rows = query.order_by(model.updated_at.asc(), model.id.asc()).all()
        entities[name] = [spec["serialize"](row) for row in rows]

    return {"server_time": datetime.utcnow(), "entities": entities}


@router.post("", response_model=SyncPushResponse)
def push_sync(
    payload: SyncPushRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    results: List[SyncPushResult] = []

    for change in payload.changes:
        spec = ENTITY_SPECS.get(change.entity)
        if spec is None:
            results.append(SyncPushResult(
                entity=change.entity,
                client_uid=change.client_uid,
                id=change.id,
                status="error",
                error="unknown entity",
            ))
            continue

        model = spec["model"]
        try:
            record = _find_record(db, model, current_user.id, change)

            if change.op == "delete":
                if record is None:
                    results.append(SyncPushResult(
                        entity=change.entity,
                        client_uid=change.client_uid,
                        id=change.id,
                        status="ok",
                    ))
                    continue
                if change.base_version is not None and change.base_version != (record.version or 1):
                    results.append(SyncPushResult(
                        entity=change.entity,
                        client_uid=record.client_uid,
                        id=record.id,
                        status="conflict",
                        version=record.version,
                        record=spec["serialize"](record),
                    ))
                    continue
                record.deleted_at = datetime.utcnow()
                if hasattr(record, "removed"):
                    record.removed = True
                db.flush()
                result_record = spec["serialize"](record)
                db.commit()
                results.append(SyncPushResult(
                    entity=change.entity,
                    client_uid=result_record.get("client_uid"),
                    id=result_record.get("id"),
                    status="ok",
                    version=result_record.get("version"),
                    record=result_record,
                ))
                continue

            if change.op != "upsert":
                results.append(SyncPushResult(
                    entity=change.entity,
                    client_uid=change.client_uid,
                    id=change.id,
                    status="error",
                    error="unknown op",
                ))
                continue

            data = change.data or {}
            if record is not None:
                if change.base_version is not None and change.base_version != (record.version or 1):
                    results.append(SyncPushResult(
                        entity=change.entity,
                        client_uid=record.client_uid,
                        id=record.id,
                        status="conflict",
                        version=record.version,
                        record=spec["serialize"](record),
                    ))
                    continue
                spec["apply"](record, data)
                record.deleted_at = None
                if hasattr(record, "removed") and "removed" not in data:
                    record.removed = False
            else:
                missing = [f for f in spec["required"] if not data.get(f)]
                if missing:
                    results.append(SyncPushResult(
                        entity=change.entity,
                        client_uid=change.client_uid,
                        id=change.id,
                        status="error",
                        error=f"missing required fields: {', '.join(missing)}",
                    ))
                    continue
                record = model(user_id=current_user.id, client_uid=change.client_uid)
                for key, value in (spec.get("defaults") or {}).items():
                    setattr(record, key, value)
                spec["apply"](record, data)
                db.add(record)

            db.flush()
            result_record = spec["serialize"](record)
            db.commit()
            results.append(SyncPushResult(
                entity=change.entity,
                client_uid=result_record.get("client_uid"),
                id=result_record.get("id"),
                status="ok",
                version=result_record.get("version"),
                record=result_record,
            ))
        except Exception as exc:
            db.rollback()
            results.append(SyncPushResult(
                entity=change.entity,
                client_uid=change.client_uid,
                id=change.id,
                status="error",
                error=str(exc)[:300],
            ))

    return SyncPushResponse(results=results, server_time=datetime.utcnow())
