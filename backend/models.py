from typing import Optional
from sqlmodel import Field, SQLModel


class TodoBase(SQLModel):
    title: str
    description: str
    is_completed: bool = False
    # 'high' | 'medium' | 'low'  — defaults to 'medium' for new and existing rows
    priority: str = Field(default="medium")


class Todo(TodoBase, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: str = Field(index=True)  # Must be string to match Better Auth IDs


class TodoCreate(TodoBase):
    pass


class TodoUpdate(SQLModel):
    title: Optional[str] = None
    description: Optional[str] = None
    is_completed: Optional[bool] = None
    priority: Optional[str] = None
