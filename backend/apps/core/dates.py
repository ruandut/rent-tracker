"""Months, which bills, rent, readings and charges all go by. A month is stored as its 1st."""

from datetime import date, timedelta


def month_start(value: date) -> date:
    return value.replace(day=1)


def next_month(period: date) -> date:
    return month_start(period.replace(day=28) + timedelta(days=4))
