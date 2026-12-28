from rest_framework.exceptions import NotFound

from apps.core.errors import UserFacingError
from apps.core.handlers import exception_handler


def test_a_refusal_is_a_400_with_its_message():
    res = exception_handler(UserFacingError("Mark it unpaid first."), {})
    assert (res.status_code, res.data) == (400, {"detail": "Mark it unpaid first."})


def test_a_refusal_about_one_field_says_which():
    res = exception_handler(UserFacingError("Choose another month.", field="period"), {})
    assert (res.status_code, res.data) == (400, {"period": ["Choose another month."]})


def test_other_errors_are_left_to_the_framework():
    assert exception_handler(NotFound(), {}).status_code == 404
    assert exception_handler(ValueError("a path, a token"), {}) is None  # a 500, saying nothing
