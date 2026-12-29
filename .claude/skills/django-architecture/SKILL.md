---
name: "django-architecture"
description: "Use when writing, reviewing, refactoring or scaffolding any Django or DRF backend code (models, querysets, services, views, serializers, Hatchet tasks, tests) or a backend CLAUDE.md."
---

# Django architecture

How to structure a Django backend that serves a React frontend. The aim is that every rule lives in one predictable place, so the API, background tasks and the Django admin all obey it.

## Before you write code

1. Read the project's `CLAUDE.md` and `backend/CLAUDE.md` if they exist. Where they differ from this skill, the project's files win.
2. Look at the app you are changing. Reuse its existing methods and helpers.
3. In an existing project that doesn't follow this structure, apply it to the code you are touching. Don't restructure the rest unless asked.
4. Decide whether the project has realms (several customer organisations sharing one app). If it has only one, skip the Realms section and everything marked *(realms)*.

## Stack

| Concern | Use | Instead of |
|---|---|---|
| API | Django, Django REST Framework, SimpleJWT | Other API frameworks |
| Database, cache | Postgres | Redis, other stores |
| Background work | Hatchet | Celery, RQ, threads |
| Python tooling | uv, ruff, pytest | pip, poetry, black, flake8 |

## Principles

- Write each rule once. When something is needed a second time, move it somewhere shared.
- Group by feature: one Django app per area of the product.
- Dependencies point one way. Features use shared code; shared code never imports a feature.
- Keep the edges thin. Views and tasks pass work on; the rules live underneath.
- The server decides. The browser may preview a rule but is never the only place it is enforced.
- A rule that matters has a test that fails when someone skips it.
- A file past about 400 lines is usually doing two jobs. Split it.
- Names explain the code. Comment only a reason the code can't show.

## Where logic goes

Ask what the rule touches. That decides where it lives.

| It touches | Put it in | Example |
|---|---|---|
| One record | A method on the model | `order.cancel(on)` |
| Many rows of one model | A method on its queryset | `Order.objects.in_realm(realm).unpaid()` |
| Several models, or an outside system such as email | A function in `services.py` | `cancel_order(order)` |
| Only the shape of a request | The serializer | "Must be more than zero." |

Views, tasks, the Django admin and management commands hold no rules. They only call one of these.

## Apps

One app per area of the product, in `backend/apps/`.

```
apps/orders/
  models.py       tables, constraints, methods about one record
  querysets.py    one QuerySet per model
  services.py     actions that span models or reach outside
  serializers.py  check the input, shape the output
  views.py        thin endpoints
  tasks.py        background work
  admin.py        Django admin
  test_*.py       tests, next to the code
```

- Platform apps (`core`, `accounts`, `realms`) hold shared plumbing and never import a product app.
- Product apps import downward only. A lower app tells a higher one something by sending its own signal.
- Other apps may use an app's models, querysets and services, but not its views or serializers.

## Models

- A method that changes a record checks the rule, sets the fields and saves them.
- When the rule isn't met, it raises a `UserFacingError` that says what to do instead.
- A rule that must never break is a database constraint too.

## Querysets

- One `models.QuerySet` per model, attached with `objects = OrderQuerySet.as_manager()`. *(realms)* Extend `TenantQuerySet` instead.
- Methods chain, and are named for what they select: `unpaid()`, `for_customer(customer)`.
- A filter that means something to the business is a named method. Views and services chain those methods.
- Totals, bulk updates and creating rows by a rule, such as the next free number, live here too.
- `select_related` and `prefetch_related` belong here, so a list costs the same number of queries at any length.
- Django ignores `Meta.ordering` on grouped queries, so give those their own `order_by`.

## Services

- One function per action, named as a verb: `cancel_order`, `invite_member`.
- It runs in `transaction.atomic`, and locks the rows it is about to check and change.
- It calls model and queryset methods. It never repeats their rules.
- It takes objects and plain values, never `request`, and never returns a `Response`.
- Emails, webhooks and tasks start in `transaction.on_commit`, so nothing goes out for work that was undone.
- Don't write a service that only wraps one method. Call the method.

## Views, serializers, tasks and the admin

- Views check permission, validate with a serializer, make one call and return the response.
- Permission checks name a permission, never a role. One file says which role has which permissions.
- Serializers validate and shape. They save plain fields of one record at most, and never query per row.
- Tasks take ids only *(realms: the realm's id included)*. They are safe to run twice, and call the same code as the API.
- The admin saves and deletes through that same code, so it can't get around a rule.
- Model signals such as `pre_save` and `post_delete` never hold a rule. They also run in cascades and in the admin, where the error can't be shown.

## The layers together

This example is for a project with realms. Without them, use `models.QuerySet`, `models.Model` and a plain DRF viewset, and drop `in_realm`.

```python
# querysets.py: many rows of one model
class OrderQuerySet(TenantQuerySet):
    def unpaid(self):
        return self.filter(paid_on__isnull=True, cancelled_on__isnull=True)

    def listed(self):
        return self.select_related("customer").order_by("-placed_on", "-id")


# models.py: one record
class Order(TenantModel):
    objects = OrderQuerySet.as_manager()

    def cancel(self, on):
        if self.shipped_on:
            raise UserFacingError("This order has shipped. Arrange a return instead.")
        self.cancelled_on = on
        self.save(update_fields=["cancelled_on"])


# services.py: several models and an email
@transaction.atomic
def cancel_order(order):
    order = Order.objects.in_realm(order.realm_id).select_for_update().get(pk=order.pk)
    order.cancel(on=timezone.localdate())
    order.items.release_stock()
    transaction.on_commit(lambda: email_cancelled(order.pk))
    return order


# views.py: one call
class OrderViewSet(RealmScopedViewSet):
    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        order = cancel_order(self.get_object())
        return Response(OrderSerializer(order).data)
```

## Realms: keeping customers apart

A realm is one customer organisation and all its data.

- Every product model subclasses `TenantModel`, which adds the realm foreign key.
- Their querysets extend `TenantQuerySet`, so every query starts with `in_realm(realm)`. Running one without it raises `UnscopedQuery`.
- `across_realms()` is the only way around that, for platform-wide work. A test lists every use with its reason.
- The default permission class works out the realm and refuses non-members. Views use `request.realm`.
- `RealmScopedViewSet` and `RealmScopedSerializer` are the base classes that keep rows and links in the realm.
- Another realm's record answers 404, just like one that doesn't exist.
- Names are unique per realm, through a constraint that includes the realm. Never `unique=True`.
- Protect records in use with `on_delete=RESTRICT`, not `PROTECT`, so a whole realm can still be deleted.

`TenantModel`, `TenantQuerySet`, `UnscopedQuery`, `RealmScopedViewSet`, `RealmScopedSerializer` and `UserFacingError` are the project's own classes, not part of Django or DRF. Find them in the platform apps. If they don't exist yet, build them there first.

## Errors, money and dates

- Every error shown to people subclasses one `UserFacingError`. One handler turns it into a 400 with its message. Never return `str(exc)`.
- Money is `Decimal` and `DecimalField`, never a float. One helper rounds it and one formats it.
- Date rules, such as the first day of a month, have one helper too.

## Tests

Test a rule where it lives: on the model, queryset or service. Every endpoint also has tests that:

1. it works, and returns only the fields it should;
2. signed out gets a 401, and the wrong role a 403;
3. *(realms)* another realm's records stay out of lists, answer 404, and can't be linked to;
4. bad input gets a 400 that says what to fix;
5. a list runs the same number of queries for one row as for ten.

Guard tests fail when someone skips the structure:

- *(realms)* every route checks the realm, or is listed as public with a reason;
- *(realms)* every model is a `TenantModel`, or is listed with a reason;
- every app imports only the apps it is allowed to.

## Finished when

- Every piece of logic sits in the layer and app that owns it, and none of it is written twice.
- New rules and endpoints have tests, and all tests, lint and type checks pass.
- The `CLAUDE.md` files still match, if a rule, an app or a tool changed.

## Setting up a new project's CLAUDE.md files

When asked to set up a new project or write its rules files:

- Root `CLAUDE.md`: the principles, the stack and the "Finished when" list, plus what the project does, its commands, and decisions the code can't show.
- `backend/CLAUDE.md`: the backend rules above that apply, plus a table of the project's apps and what each one owns.
- Keep each file short: only what isn't obvious from the code, one rule per line.
- Never put a rule in two files. Link to it instead.
- Setup and deployment go in `README.md`.
- These rules cover architecture only. Ask for the project's own rules on secrets, branches and releases.