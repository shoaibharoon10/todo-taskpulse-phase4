import os
from contextlib import asynccontextmanager
from typing import List

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlmodel import Session, select

from database import create_db_and_tables, engine
from models import Todo, TodoCreate, TodoUpdate


def get_session():
    with Session(engine) as session:
        yield session


@asynccontextmanager
async def lifespan(app: FastAPI):
    print("Creating tables..")
    create_db_and_tables()
    yield
    print("Tables created.")


app = FastAPI(lifespan=lifespan)

ALLOWED_ORIGINS = os.getenv("ALLOWED_ORIGINS", "http://localhost:3000").split(",")

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Health Check ─────────────────────────────────────────────────────────────
@app.get("/health")
def health():
    return {"status": "ok"}


# ── Todo Endpoints ────────────────────────────────────────────────────────────
class TodoCreateWithUserId(TodoCreate):
    user_id: str


@app.post("/todos/", response_model=Todo)
def create_todo(todo: TodoCreateWithUserId, session: Session = Depends(get_session)):
    db_todo = Todo.model_validate(todo)
    session.add(db_todo)
    session.commit()
    session.refresh(db_todo)
    return db_todo


@app.get("/todos/", response_model=List[Todo])
def read_todos(
    user_id: str = Query(..., description="Filter todos by owner user ID"),
    session: Session = Depends(get_session),
):
    todos = session.exec(select(Todo).where(Todo.user_id == user_id)).all()
    return todos


@app.get("/todos/{todo_id}", response_model=Todo)
def read_todo(
    todo_id: int,
    user_id: str = Query(..., description="Owner user ID"),
    session: Session = Depends(get_session),
):
    todo = session.get(Todo, todo_id)
    if not todo:
        raise HTTPException(status_code=404, detail="Todo not found")
    if todo.user_id != user_id:
        raise HTTPException(status_code=403, detail="Not authorized")
    return todo


@app.patch("/todos/{todo_id}", response_model=Todo)
def update_todo(
    todo_id: int,
    todo: TodoUpdate,
    user_id: str = Query(..., description="Owner user ID"),
    session: Session = Depends(get_session),
):
    db_todo = session.get(Todo, todo_id)
    if not db_todo:
        raise HTTPException(status_code=404, detail="Todo not found")
    if db_todo.user_id != user_id:
        raise HTTPException(status_code=403, detail="Not authorized")
    todo_data = todo.model_dump(exclude_unset=True)
    for key, value in todo_data.items():
        setattr(db_todo, key, value)
    session.add(db_todo)
    session.commit()
    session.refresh(db_todo)
    return db_todo


@app.delete("/todos/{todo_id}")
def delete_todo(
    todo_id: int,
    user_id: str = Query(..., description="Owner user ID"),
    session: Session = Depends(get_session),
):
    todo = session.get(Todo, todo_id)
    if not todo:
        raise HTTPException(status_code=404, detail="Todo not found")
    if todo.user_id != user_id:
        raise HTTPException(status_code=403, detail="Not authorized")
    session.delete(todo)
    session.commit()
    return {"ok": True}
