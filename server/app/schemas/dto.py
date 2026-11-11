from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, ConfigDict

# --- Inbox Schemas ---
class InboxItemBase(BaseModel):
    raw_text: str
    source: Optional[str] = "text"

class InboxItemUpdate(BaseModel):
    raw_text: Optional[str] = None
    is_processed: Optional[bool] = None

class InboxItemCreate(InboxItemBase):
    pass

class InboxItemResponse(InboxItemBase):
    id: int
    is_processed: bool
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)

class InboxItemConvert(BaseModel):
    target_type: str  # "task", "pantry", "shopping", "recipe"
    # Для задачи:
    timeframe: Optional[str] = "today"
    # Для продукта:
    category: Optional[str] = "other"
    quantity: Optional[float] = 1.0
    unit: Optional[str] = "шт"
    title: Optional[str] = None

# --- Task Schemas ---
class TaskBase(BaseModel):
    title: str
    description: Optional[str] = None
    timeframe: Optional[str] = "today"  # "today", "soon", "1_6_months"
    due_date: Optional[datetime] = None
    is_completed: Optional[bool] = False
    done: Optional[bool] = False
    removed: Optional[bool] = False
    completion_candidate: Optional[bool] = False
    category: Optional[str] = None

class TaskCreate(TaskBase):
    pass

class TaskUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    timeframe: Optional[str] = None
    due_date: Optional[datetime] = None
    is_completed: Optional[bool] = None
    done: Optional[bool] = None
    removed: Optional[bool] = None
    completion_candidate: Optional[bool] = None
    category: Optional[str] = None

class TaskCandidatePayload(BaseModel):
    task_ids: List[int]
    status: bool = True

class TaskConfirmPayload(BaseModel):
    task_ids: List[int]
    action: str = "complete"  # "complete" or "dismiss"

class TaskResponse(TaskBase):
    id: int
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)

from enum import Enum

class PantryUnit(str, Enum):
    KG = "кг"
    ML = "мл"
    PCS = "шт"

# --- Pantry Schemas ---
class PantryItemBase(BaseModel):
    name: str
    category: Optional[str] = "Бакалея"
    quantity: Optional[float] = None
    unit: str = PantryUnit.PCS.value
    min_threshold: float = 1.0

class PantryItemCreate(PantryItemBase):
    pass

class PantryItemUpdate(BaseModel):
    name: Optional[str] = None
    category: Optional[str] = None
    quantity: Optional[float] = None
    unit: Optional[str] = None
    min_threshold: Optional[float] = None

class PantryItemAdjust(BaseModel):
    delta: float  # +0.5 или -0.2

class PantryItemResponse(PantryItemBase):
    id: int
    updated_at: Optional[datetime] = None
    is_low: bool = False
    model_config = ConfigDict(from_attributes=True)

class NotificationSettingsDTO(BaseModel):
    pantry_enabled: bool = True
    pantry_frequency: str = "weekly"  # "daily", "weekly", "monthly"
    tasks_enabled: bool = True
    tasks_time: str = "09:00"  # "09:00", "13:00", "19:00", "21:00"
    model_config = ConfigDict(from_attributes=True)

# --- Shopping Schemas ---
class ShoppingItemBase(BaseModel):
    name: str
    quantity: float = 1.0
    unit: str = "шт"
    is_bought: bool = False
    category: Optional[str] = "Разное"
    from_pantry: bool = False

class ShoppingItemCreate(ShoppingItemBase):
    pass

class ShoppingItemUpdate(BaseModel):
    name: Optional[str] = None
    quantity: Optional[float] = None
    unit: Optional[str] = None
    is_bought: Optional[bool] = None
    category: Optional[str] = None

class ShoppingItemResponse(ShoppingItemBase):
    id: int
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)

# --- Recipe Schemas ---
class RecipeIngredientBase(BaseModel):
    name: str
    quantity: Optional[float] = 1.0
    unit: str = "г"

class RecipeIngredientCreate(RecipeIngredientBase):
    pass

class RecipeIngredientResponse(RecipeIngredientBase):
    id: int
    model_config = ConfigDict(from_attributes=True)

class RecipeBase(BaseModel):
    title: str
    description: Optional[str] = None
    instructions: Optional[str] = None
    prep_time_minutes: int = 30
    category: Optional[str] = "main"  # "drinks", "soup", "main", "sauce", "dessert"
    is_favorite: Optional[bool] = False

class RecipeCreate(RecipeBase):
    ingredients: List[RecipeIngredientCreate] = []

class RecipeResponse(RecipeBase):
    id: int
    created_at: datetime
    ingredients: List[RecipeIngredientResponse] = []
    can_cook: bool = False  # Вычисляемое свойство: хватает ли всех продуктов в Pantry
    missing_ingredients_count: int = 0
    missing_ingredients: List[str] = []
    available_ingredients: List[str] = []
    model_config = ConfigDict(from_attributes=True)

# --- AI Chef Schemas ---
class AIChefIngredient(BaseModel):
    name: str
    quantity: Optional[float] = 1.0
    unit: Optional[str] = "шт"
    is_missing: bool = False

class AIChefRecipeIdea(BaseModel):
    id: Optional[str] = None
    title: str
    description: str
    prep_time_minutes: int = 20
    category: str = "main"
    instructions: str
    used_pantry_ingredients: List[str] = []
    missing_ingredients: List[str] = []

class AIChefRequest(BaseModel):
    items: Optional[List[PantryItemCreate]] = None

class AIChefResponse(BaseModel):
    chef_greeting: str = ""
    ideas: List[AIChefRecipeIdea] = []
    general_shopping_tip: Optional[str] = None
    is_fallback: bool = False
    task_id: Optional[str] = None
    status: Optional[str] = "ready"  # "ready" | "processing" | "failed"
    stage: Optional[str] = None
    progress: Optional[int] = 100

class AIChefTaskStatusResponse(BaseModel):
    task_id: str
    status: str  # "processing" | "ready" | "failed"
    stage: str
    progress: int
    result: Optional[AIChefResponse] = None
    error: Optional[str] = None


