from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, ConfigDict, Field
from app.schemas.dto import InboxItemCreate, TaskCreate, PantryItemCreate, ShoppingItemCreate

class UserRegister(BaseModel):
    username: str = Field(..., min_length=3, max_length=50, pattern=r"^[A-Za-z0-9_.-]+$")
    password: str = Field(..., min_length=8, max_length=100)

class UserLogin(BaseModel):
    username: str
    password: str

class UserResponse(BaseModel):
    id: int
    username: str
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse

class SyncDataRequest(BaseModel):
    inbox_items: List[InboxItemCreate] = []
    tasks: List[TaskCreate] = []
    pantry_items: List[PantryItemCreate] = []
    shopping_items: List[ShoppingItemCreate] = []
    favorite_recipe_ids: List[int] = []

class SyncDataResponse(BaseModel):
    synced_inbox_count: int = 0
    synced_tasks_count: int = 0
    synced_pantry_count: int = 0
    synced_shopping_count: int = 0
    synced_favorites_count: int = 0
