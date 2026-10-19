from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.entities import Task
from app.schemas.dto import TaskCreate, TaskUpdate, TaskResponse

router = APIRouter(prefix="/tasks", tags=["Tasks"])

@router.get("", response_model=List[TaskResponse])
def get_tasks(
    timeframe: Optional[str] = None,  # "today", "soon", "1_6_months"
    completed: Optional[bool] = None,
    db: Session = Depends(get_db)
):
    query = db.query(Task)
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
def create_task(payload: TaskCreate, db: Session = Depends(get_db)):
    # Защита от дублирования: если такое же незавершенное дело уже существует
    clean_title = payload.title.strip()
    existing = (
        db.query(Task)
        .filter(
            Task.title == clean_title,
            Task.is_completed == False,
        )
        .first()
    )
    if existing:
        return existing

    task = Task(**payload.model_dump())
    db.add(task)
    db.commit()
    db.refresh(task)
    return task

@router.patch("/{task_id}", response_model=TaskResponse)
def update_task(task_id: int, payload: TaskUpdate, db: Session = Depends(get_db)):
    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    data = payload.model_dump(exclude_unset=True)
    for key, value in data.items():
        setattr(task, key, value)

    db.commit()
    db.refresh(task)
    return task

@router.post("/{task_id}/toggle", response_model=TaskResponse)
def toggle_task(task_id: int, db: Session = Depends(get_db)):
    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    task.is_completed = not task.is_completed
    db.commit()
    db.refresh(task)
    return task

@router.delete("/{task_id}")
def delete_task(task_id: int, db: Session = Depends(get_db)):
    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    db.delete(task)
    db.commit()
    return {"status": "deleted"}
