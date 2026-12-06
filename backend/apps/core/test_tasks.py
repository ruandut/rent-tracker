"""The worker's tasks, imported and registered as `manage.py hatchet_worker` does.

No other test imports the tasks modules, so without this a hatchet-sdk upgrade that breaks
them (as 2.0 did, by removing `EmptyModel`) passes CI and only fails when the worker starts.
"""

import base64
import json
from importlib import import_module

import pytest
from foundation.jobs.hatchet import get_hatchet
from foundation.jobs.registry import discover_tasks


def _invented_token() -> str:
    """Shaped like a Hatchet API token: the SDK reads the tenant and addresses from it."""
    claims = {
        "sub": "00000000-0000-0000-0000-000000000000",
        "server_url": "http://hatchet.invalid",
        "grpc_broadcast_address": "hatchet.invalid:7077",
    }

    def part(data: dict) -> str:
        return base64.urlsafe_b64encode(json.dumps(data).encode()).decode().rstrip("=")

    return f"{part({'alg': 'none'})}.{part(claims)}.tests-only"


@pytest.fixture
def hatchet(monkeypatch):
    monkeypatch.setenv("HATCHET_CLIENT_TOKEN", _invented_token())
    get_hatchet.cache_clear()
    yield get_hatchet()
    get_hatchet.cache_clear()


def test_the_worker_registers_every_task(hatchet):
    tasks = discover_tasks()
    assert {task.name for task in tasks} >= {
        "ledger-ping",
        "make-due-rent-invoices",
        "send-due-summaries",
        "backup-database",
        "restore-database",
    }
    worker = hatchet.worker("tests", slots=1, workflows=tasks)
    assert worker.name.endswith("tests")


@pytest.mark.parametrize(
    "task",
    [
        "apps.ledger.tasks.ledger_ping",
        "apps.invoices.tasks.make_due_rent_invoices_task",
        "apps.notifications.tasks.send_due_summaries_task",
    ],
)
def test_each_task_runs_with_no_input(hatchet, transactional_db, task):
    # transactional_db, because the tasks call close_old_connections(), which closes the
    # connection a test transaction runs on.
    module, name = task.rsplit(".", 1)
    runnable = getattr(import_module(module), name)
    assert isinstance(runnable.mock_run(), dict)
