"""Where a bill's charges go: split between the units, all to one unit, or to the owner.

A template section has an `allocation`, and each of its items can override it. A bill line finds
its item by charge type. Journals (balances moved onto the account, deposits) aren't anything a
tenant used, so they go to the owner unless an item of type "journal" says otherwise.
"""

SPLIT = "split"
UNIT = "unit"
OWNER = "owner"
TARGETS = [(SPLIT, "Split between units"), (UNIT, "One unit"), (OWNER, "Owner")]

DEFAULT = {"to": SPLIT}


def allocation_for(section: dict, charge_type: str) -> dict:
    """The allocation for a line of `charge_type` in `section` (a layout section)."""
    item = next(
        (item for item in section.get("items", []) if item["charge_type"] == charge_type), None
    )
    if item and item.get("allocation"):
        return item["allocation"]
    if charge_type == "journal":
        return {"to": OWNER}
    return section.get("allocation") or DEFAULT
