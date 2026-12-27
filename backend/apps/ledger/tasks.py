"""Hatchet tasks for the ledger.

Placeholder for the planned email ingestion: a task will read bank / municipal emails and
create Transactions with source=EMAIL. For now it only proves the worker wiring works:
trigger `ledger-ping` from the Hatchet dashboard and it reports the transaction count.
"""

from foundation.jobs.hatchet import get_hatchet
from hatchet_sdk import Context

hatchet = get_hatchet()


@hatchet.task(name="ledger-ping")
def ledger_ping(input: None, ctx: Context) -> dict:
    from .models import Transaction

    return {"transactions": Transaction.objects.across_realms().count()}


TASKS = [ledger_ping]
