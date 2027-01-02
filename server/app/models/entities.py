from datetime import datetime
from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime, ForeignKey, Text, event
from sqlalchemy import inspect as sa_inspect
from sqlalchemy.orm import relationship, Session
from app.database import Base
from sqlalchemy.types import TypeDecorator
from app.services.crypto import encrypt_text, decrypt_text

class EncryptedText(TypeDecorator):
    impl = Text
    cache_ok = True

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        return encrypt_text(str(value))

    def process_result_value(self, value, dialect):
        if value is None:
            return None
        return decrypt_text(str(value))

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    inbox_items = relationship("InboxItem", back_populates="user", cascade="all, delete-orphan")
    tasks = relationship("Task", back_populates="user", cascade="all, delete-orphan")
    pantry_items = relationship("PantryItem", back_populates="user", cascade="all, delete-orphan")
    shopping_items = relationship("ShoppingItem", back_populates="user", cascade="all, delete-orphan")
    recipes = relationship("Recipe", back_populates="user", cascade="all, delete-orphan")
    settings = relationship("UserSettings", back_populates="user", uselist=False, cascade="all, delete-orphan")

class UserSettings(Base):
    __tablename__ = "user_settings"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), unique=True, index=True, nullable=False)
    pantry_enabled = Column(Boolean, default=True)
    pantry_frequency = Column(String, default="weekly")  # "daily", "weekly", "monthly"
    tasks_enabled = Column(Boolean, default=True)
    tasks_time = Column(String, default="09:00")
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    user = relationship("User", back_populates="settings")

class InboxItem(Base):
    __tablename__ = "inbox_items"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    raw_text = Column(EncryptedText, nullable=False)
    source = Column(String, default="text")  # "voice" or "text"
    is_processed = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    deleted_at = Column(DateTime, nullable=True, index=True)
    version = Column(Integer, default=1, server_default="1", nullable=False)
    client_uid = Column(String, nullable=True, index=True)

    user = relationship("User", back_populates="inbox_items")

class Task(Base):
    __tablename__ = "tasks"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    title = Column(EncryptedText, nullable=False)
    description = Column(EncryptedText, nullable=True)
    timeframe = Column(String, default="today")  # "today", "soon", "1_6_months"
    due_date = Column(DateTime, nullable=True)
    is_completed = Column(Boolean, default=False)
    done = Column(Boolean, default=False, index=True)
    removed = Column(Boolean, default=False, index=True)
    completion_candidate = Column(Boolean, default=False, nullable=True)
    category = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    deleted_at = Column(DateTime, nullable=True, index=True)
    version = Column(Integer, default=1, server_default="1", nullable=False)
    client_uid = Column(String, nullable=True, index=True)

    user = relationship("User", back_populates="tasks")

class PantryItem(Base):
    __tablename__ = "pantry_items"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    name = Column(String, nullable=False, index=True)
    category = Column(String, nullable=False)  # "meat", "grains", "sugar", "oil", "spices", "other"
    quantity = Column(Float, nullable=True, default=None)
    unit = Column(String, default="шт")  # "кг", "мл", "шт"
    min_threshold = Column(Float, default=1.0)  # Порог, ниже которого подсвечивается как "заканчивается"
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    deleted_at = Column(DateTime, nullable=True, index=True)
    version = Column(Integer, default=1, server_default="1", nullable=False)
    client_uid = Column(String, nullable=True, index=True)

    user = relationship("User", back_populates="pantry_items")

class ShoppingItem(Base):
    __tablename__ = "shopping_items"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    name = Column(String, nullable=False)
    quantity = Column(Float, default=1.0)
    unit = Column(String, default="шт")
    is_bought = Column(Boolean, default=False)
    category = Column(String, default="Разное")
    from_pantry = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    deleted_at = Column(DateTime, nullable=True, index=True)
    version = Column(Integer, default=1, server_default="1", nullable=False)
    client_uid = Column(String, nullable=True, index=True)

    user = relationship("User", back_populates="shopping_items")

class Recipe(Base):
    __tablename__ = "recipes"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    title = Column(String, nullable=False)
    description = Column(Text, nullable=True)
    instructions = Column(Text, nullable=True)
    prep_time_minutes = Column(Integer, default=30)
    category = Column(String, default="main")  # "drinks", "soup", "main", "sauce", "dessert"
    is_favorite = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    deleted_at = Column(DateTime, nullable=True, index=True)
    version = Column(Integer, default=1, server_default="1", nullable=False)
    client_uid = Column(String, nullable=True, index=True)

    user = relationship("User", back_populates="recipes")
    ingredients = relationship("RecipeIngredient", back_populates="recipe", cascade="all, delete-orphan")

class RecipeIngredient(Base):
    __tablename__ = "recipe_ingredients"

    id = Column(Integer, primary_key=True, index=True)
    recipe_id = Column(Integer, ForeignKey("recipes.id"), nullable=False)
    name = Column(String, nullable=False)  # Например "Говяжий фарш"
    quantity = Column(Float, default=1.0)
    unit = Column(String, default="г")

    recipe = relationship("Recipe", back_populates="ingredients")

class AIChefCache(Base):
    __tablename__ = "ai_chef_cache"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    pantry_hash = Column(String(64), index=True, nullable=False)
    response_json = Column(Text, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    user = relationship("User")


SYNC_MODELS = (InboxItem, Task, PantryItem, ShoppingItem, Recipe)


@event.listens_for(Session, "before_flush")
def _stamp_sync_fields(session, flush_context, instances):
    """Автоматически обновляет updated_at и version для синхронизируемых сущностей."""
    now = datetime.utcnow()
    for obj in session.new:
        if isinstance(obj, SYNC_MODELS):
            if obj.version is None:
                obj.version = 1
            if obj.updated_at is None:
                obj.updated_at = now
    for obj in session.dirty:
        if not isinstance(obj, SYNC_MODELS):
            continue
        if not session.is_modified(obj, include_collections=False):
            continue
        state = sa_inspect(obj)
        changed = False
        for attr in state.attrs:
            if attr.key in ("version", "updated_at"):
                continue
            if attr.history.has_changes():
                changed = True
                break
        if changed:
            obj.version = (obj.version or 1) + 1
            obj.updated_at = now

