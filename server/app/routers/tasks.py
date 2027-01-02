from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.entities import Task, User
from app.auth import get_current_user
from app.schemas.dto import TaskCreate, TaskUpdate, TaskResponse, TaskCandidatePayload, TaskConfirmPayload
from app.services.inbox_buffer import inbox_buffer

router = APIRouter(prefix="/tasks", tags=["Tasks"])

@router.get("", response_model=List[TaskResponse])
def get_tasks(
    timeframe: Optional[str] = None,  # "today", "soon", "1_6_months"
    completed: Optional[bool] = None,
    include_done: bool = True,
    include_removed: bool = False,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(Task).filter(
        Task.user_id == current_user.id,
        Task.deleted_at.is_(None),
    )

    # Исключаем удаленные по умолчанию (removed == 1 не показывать)
    if not include_removed:
        query = query.filter((Task.removed == False) | (Task.removed.is_(None)))

    # Исключаем выполненные, только если явно запрошено completed=False или include_done=False
    if completed is not None:
        query = query.filter((Task.done == completed) | (Task.is_completed == completed))
    elif not include_done:
        query = query.filter(
            ((Task.done == False) | (Task.done.is_(None))) &
            ((Task.is_completed == False) | (Task.is_completed.is_(None)))
        )

    if timeframe:
        query = query.filter(Task.timeframe == timeframe)

    tasks = query.order_by(Task.done.asc(), Task.is_completed.asc(), Task.created_at.desc()).all()

    # Исключение дублирующихся записей
    seen_ids = set()
    seen_titles = set()
    unique_tasks = []
    for t in tasks:
        title_key = t.title.strip().lower() if t.title else ""
        if t.id in seen_ids or (title_key and title_key in seen_titles):
            continue
        seen_ids.add(t.id)
        if title_key:
            seen_titles.add(title_key)
        unique_tasks.append(t)
    return unique_tasks

@router.post("", response_model=TaskResponse)
async def create_task(
    payload: TaskCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    clean_title = payload.title.strip()
    # Защита от дублирования: если такое же незавершенное и неудаленное дело уже существует у пользователя
    active_candidates = db.query(Task).filter(
        Task.user_id == current_user.id,
        Task.deleted_at.is_(None),
        (Task.removed == False) | (Task.removed.is_(None)),
        (Task.done == False) | (Task.done.is_(None)),
        (Task.is_completed == False) | (Task.is_completed.is_(None)),
    ).all()
    for candidate in active_candidates:
        if candidate.title and candidate.title.strip() == clean_title:
            return candidate

    data = payload.model_dump()
    data["user_id"] = current_user.id

    is_done = data.get("done") if data.get("done") is not None else data.get("is_completed", False)
    data["done"] = is_done
    data["is_completed"] = is_done
    data["removed"] = data.get("removed", False)

    task = Task(**data)
    db.add(task)
    db.commit()
    db.refresh(task)

    await inbox_buffer.broadcast_event(
        current_user.id,
        "TASKS_CHANGED",
        {"action": "create", "task_id": task.id}
    )
    return task

@router.patch("/{task_id}", response_model=TaskResponse)
async def update_task(
    task_id: int,
    payload: TaskUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    task = db.query(Task).filter(
        Task.id == task_id,
        Task.user_id == current_user.id,
        Task.deleted_at.is_(None),
    ).first()
    if not task:
        raise HTTPException(status_code=404, detail="Задача не найдена")

    data = payload.model_dump(exclude_unset=True)
    if "done" in data and "is_completed" not in data:
        data["is_completed"] = data["done"]
    elif "is_completed" in data and "done" not in data:
        data["done"] = data["is_completed"]

    for key, value in data.items():
        setattr(task, key, value)

    db.commit()
    db.refresh(task)

    await inbox_buffer.broadcast_event(
        current_user.id,
        "TASKS_CHANGED",
        {"action": "update", "task_id": task.id, "done": task.done, "is_completed": task.is_completed}
    )
    return task

@router.post("/{task_id}/toggle", response_model=TaskResponse)
async def toggle_task(
    task_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    task = db.query(Task).filter(
        Task.id == task_id,
        Task.user_id == current_user.id,
        Task.deleted_at.is_(None),
    ).first()
    if not task:
        raise HTTPException(status_code=404, detail="Задача не найдена")

    current_status = bool(task.done or task.is_completed)
    new_status = not current_status
    task.done = new_status
    task.is_completed = new_status

    db.commit()
    db.refresh(task)

    await inbox_buffer.broadcast_event(
        current_user.id,
        "TASKS_CHANGED",
        {"action": "toggle", "task_id": task.id, "done": new_status, "is_completed": new_status}
    )
    return task

@router.delete("/{task_id}")
async def delete_task(
    task_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    task = db.query(Task).filter(
        Task.id == task_id,
        Task.user_id == current_user.id,
        Task.deleted_at.is_(None),
    ).first()
    if not task:
        raise HTTPException(status_code=404, detail="Задача не найдена")

    task.removed = True
    task.deleted_at = datetime.utcnow()
    db.commit()

    await inbox_buffer.broadcast_event(
        current_user.id,
        "TASKS_CHANGED",
        {"action": "delete", "task_id": task_id}
    )
    return {"status": "deleted", "id": task_id, "removed": True, "done": task.done}

@router.post("/suggest-completion")
async def suggest_task_completion(
    payload: TaskCandidatePayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Отмечает список задач как 'претенденты на завершение' (из веб-версии)
    и рассылает WebSocket уведомление на мобильные устройства пользователя.
    """
    tasks = db.query(Task).filter(
        Task.user_id == current_user.id,
        Task.id.in_(payload.task_ids)
    ).all()

    for t in tasks:
        t.completion_candidate = payload.status

    db.commit()

    from app.services.inbox_buffer import inbox_buffer
    await inbox_buffer.broadcast_event(
        current_user.id,
        "TASK_COMPLETION_CANDIDATES",
        {"task_ids": payload.task_ids, "status": payload.status}
    )

    return {"status": "ok", "count": len(tasks), "task_ids": payload.task_ids}

@router.post("/confirm-completion")
async def confirm_task_completion(
    payload: TaskConfirmPayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Утверждает (action='complete') или отклоняет (action='dismiss')
    выполнение задач-претендентов с мобильного приложения.
    """
    tasks = db.query(Task).filter(
        Task.user_id == current_user.id,
        Task.id.in_(payload.task_ids)
    ).all()

    for t in tasks:
        t.completion_candidate = False
        if payload.action == "complete":
            t.done = True
            t.is_completed = True

    db.commit()

    from app.services.inbox_buffer import inbox_buffer
    await inbox_buffer.broadcast_event(
        current_user.id,
        "TASK_COMPLETION_CONFIRMED",
        {"task_ids": payload.task_ids, "action": payload.action}
    )
    await inbox_buffer.broadcast_event(
        current_user.id,
        "TASKS_CHANGED",
        {"action": "confirm_completion", "task_ids": payload.task_ids, "status": payload.action}
    )

    return {"status": "ok", "updated": len(tasks), "action": payload.action}
