from django.db import migrations

# Frozen here rather than imported, as a migration must keep meaning the same thing.
DEFINITION = {
    "recognise": ["standardbank.co.za", "STATEMENT OPENING BALANCE"],
    "date_format": "DD MMM YY",
    "opening_label": "STATEMENT OPENING BALANCE",
    "account_label": "Account number:",
    "from_label": "From:",
    "to_label": "To:",
    "payments_label": "Payments",
    "deposits_label": "Deposits",
    "transfer_words": ["IB TRANSFER TO", "IB TRANSFER FROM"],
}


def create_defaults(apps, schema_editor):
    """For the realms that were there before statements were."""
    Realm = apps.get_model("realms", "Realm")
    StatementTemplate = apps.get_model("statements", "StatementTemplate")
    StatementTemplate.objects.bulk_create(
        StatementTemplate(realm=realm, name="Standard Bank", is_default=True, definition=DEFINITION)
        for realm in Realm.objects.all()
    )


class Migration(migrations.Migration):
    dependencies = [("statements", "0001_initial")]

    operations = [migrations.RunPython(create_defaults, migrations.RunPython.noop)]
