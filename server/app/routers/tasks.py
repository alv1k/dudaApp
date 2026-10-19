from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.entities import Task, User
from app.auth import get_optional_current_user
from app.schemas.dto import TaskCreate, TaskUpdate, TaskResponse

router = APIRouter(prefix="/tasks", tags=["Tasks"])

@router.get("", response_model=List[TaskResponse])
def get_tasks(
    timeframe: Optional[str] = None,  # "today", "soon", "1_6_months"
    completed: Optional[bool] = None,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(Task)
    if current_user:
        query = query.filter(Task.user_id == current_user.id)
    else:
        query = query.filter(Task.user_id.is_(None))

    if timeframe:
        query = query.filter(Task.timeframe == timeframe)
    if completed is not None:
        query = query.filter(Task.is_completed == completed)
    tasks = query.order_by(Task.is_completed.asc(), Task.created_at.desc()).all()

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
def create_task(
    payload: TaskCreate,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    clean_title = payload.title.strip()
    user_id = current_user.id if current_user else None

    # Защита от дублирования: если такое же незавершенное дело уже существует
    query = db.query(Task).filter(
        Task.title == clean_title,
        Task.is_completed == False,
    )
    if user_id:
        query = query.filter(Task.user_id == user_id)
    else:
        query = query.filter(Task.user_id.is_(None))

    existing = query.first()
    if existing:
        return existing

    data = payload.model_dump()
    data["user_id"] = user_id
    task = Task(**data)
    db.add(task)
    db.commit()
    db.refresh(task)
    return task

@router.patch("/{task_id}", response_model=TaskResponse)
def update_task(
    task_id: int,
    payload: TaskUpdate,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(Task).filter(Task.id == task_id)
    if current_user:
        query = query.filter(Task.user_id == current_user.id)
    else:
        query = query.filter(Task.user_id.is_(None))

    task = query.first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    data = payload.model_dump(exclude_unset=True)
    for key, value in data.items():
        setattr(task, key, value)

    db.commit()
    db.refresh(task)
    return task

@router.post("/{task_id}/toggle", response_model=TaskResponse)
def toggle_task(
    task_id: int,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(Task).filter(Task.id == task_id)
    if current_user:
        query = query.filter(Task.user_id == current_user.id)
    else:
        query = query.filter(Task.user_id.is_(None))

    task = query.first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    task.is_completed = not task.is_completed
    db.commit()
    db.refresh(task)
    return task

@router.delete("/{task_id}")
def delete_task(
    task_id: int,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(Task).filter(Task.id == task_id)
    if current_user:
        query = query.filter(Task.user_id == current_user.id)
    else:
        query = query.filter(Task.user_id.is_(None))

    task = query.first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    db.delete(task)
    db.commit()
    return {"status": "deleted"}
