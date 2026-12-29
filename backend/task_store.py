import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from threading import Lock
import os

from .schemas import Task


class TaskStore:
    def __init__(self, db_path: str | Path | None = None) -> None:
        self._tasks: dict[str, Task] = {}
        self._order: list[str] = []
        self._updated_at: dict[str, str] = {}
        self._lock = Lock()
        self._db_path = Path(db_path) if db_path else None
        if self._db_path is not None:
            self._init_db()
            self._load_all()

    def _init_db(self) -> None:
        assert self._db_path is not None
        self._db_path.parent.mkdir(parents=True, exist_ok=True)
        with sqlite3.connect(self._db_path) as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS tasks (
                    task_id TEXT PRIMARY KEY,
                    payload TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_tasks_updated_at ON tasks(updated_at DESC)"
            )
            conn.commit()

    def _load_all(self) -> None:
        assert self._db_path is not None
        with sqlite3.connect(self._db_path) as conn:
            rows = conn.execute(
                "SELECT task_id, payload, updated_at FROM tasks ORDER BY updated_at ASC LIMIT 200"
            ).fetchall()
        for task_id, payload, updated_at in rows:
            try:
                task = Task.model_validate_json(payload)
            except Exception:
                continue
            self._tasks[task_id] = task
            self._updated_at[task_id] = updated_at
            self._order.append(task_id)

    def _persist(self, task: Task, updated_at: str) -> None:
        if self._db_path is None:
            return
        with sqlite3.connect(self._db_path) as conn:
            conn.execute(
                """
                INSERT INTO tasks (task_id, payload, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(task_id) DO UPDATE SET
                    payload = excluded.payload,
                    updated_at = excluded.updated_at
                """,
                (task.task_id, task.model_dump_json(), updated_at),
            )
            conn.commit()

    def create(self, task: Task) -> Task:
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            if task.task_id in self._tasks:
                raise ValueError(f"task already exists: {task.task_id}")
            self._tasks[task.task_id] = task
            self._order.append(task.task_id)
            self._updated_at[task.task_id] = now
            self._persist(task, now)
            return task.model_copy(deep=True)

    def get(self, task_id: str) -> Task | None:
        with self._lock:
            task = self._tasks.get(task_id)
            return task.model_copy(deep=True) if task else None

    def replace(self, task: Task) -> Task:
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            if task.task_id not in self._tasks:
                raise KeyError(f"task not found: {task.task_id}")
            self._tasks[task.task_id] = task
            self._updated_at[task.task_id] = now
            if task.task_id in self._order:
                self._order.remove(task.task_id)
            self._order.append(task.task_id)
            self._persist(task, now)
            return task.model_copy(deep=True)

    def list_recent(self, limit: int = 30) -> list[dict[str, object]]:
        safe_limit = max(1, min(limit, 100))
        with self._lock:
            ids = list(reversed(self._order))[:safe_limit]
            items: list[dict[str, object]] = []
            for task_id in ids:
                task = self._tasks.get(task_id)
                if task is None:
                    continue
                items.append(
                    {
                        "task_id": task.task_id,
                        "state": task.state.value,
                        "requested_flow": task.requested_flow,
                        "flow_id": task.flow_id,
                        "text": task.text,
                        "language": task.language,
                        "updated_at": self._updated_at.get(task_id),
                        "has_evidence": task.evidence is not None,
                        "scheme_count": len(task.schemes),
                        "source_count": len(task.web_sources),
                    }
                )
            return items


_default_db_path = os.getenv("TASK_DB_PATH")
task_store = TaskStore(db_path=_default_db_path if _default_db_path else None)
