"""Hatchet: makes the rent invoices that are due, every hour."""

from datetime import timedelta

from django.db import close_old_connections
from foundation.jobs.hatchet import get_hatchet
from hatchet_sdk import Context, EmptyModel

hatchet = get_hatchet()


@hatchet.task(
    name="make-due-rent-invoices", on_crons=["0 * * * *"], execution_timeout=timedelta(minutes=10)
)
def make_due_rent_invoices_task(input: EmptyModel, ctx: Context) -> dict:
    from .rent import make_due_rent_invoices

    # Tasks run on worker threads, outside Django's request cycle that normally does this.
    close_old_connections()
    try:
        return make_due_rent_invoices()
    finally:
        close_old_connections()


TASKS = [make_due_rent_invoices_task]
