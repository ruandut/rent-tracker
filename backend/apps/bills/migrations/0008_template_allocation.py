"""Gives every template section an explicit allocation, "split", which is what bills did before.

Items get none, so they follow their section. Bills' own layouts are left alone: allocations
only decide where a PDF's lines go when a bill is drafted.
"""

from django.db import migrations


def add_allocations(apps, schema_editor):
    BillTemplate = apps.get_model("bills", "BillTemplate")
    for template in BillTemplate.objects.all():
        for section in template.definition.get("sections", []):
            section.setdefault("allocation", {"to": "split"})
            for item in section.get("items", []):
                item.setdefault("allocation", None)
        template.save(update_fields=["definition"])


def remove_allocations(apps, schema_editor):
    BillTemplate = apps.get_model("bills", "BillTemplate")
    for template in BillTemplate.objects.all():
        for section in template.definition.get("sections", []):
            section.pop("allocation", None)
            for item in section.get("items", []):
                item.pop("allocation", None)
        template.save(update_fields=["definition"])


class Migration(migrations.Migration):
    dependencies = [("bills", "0007_owner_share_and_journals")]

    operations = [migrations.RunPython(add_allocations, remove_allocations)]
