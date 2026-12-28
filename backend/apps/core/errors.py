class UserFacingError(Exception):
    """Something that can't be done, with a message written for the person using the app.

    Rules raise it to refuse, saying what to do instead. The API answers with a 400 (handlers.py)
    and the Django admin shows it as a message (realms/admin.py). `field` names the input it's
    about, if it's about one.

    Show `.message`, never `str()` of an exception: that could carry a library's internals (a
    server's reply, a path, a URL with a token in it). Only text written here is meant to be seen.
    """

    def __init__(self, message: str, field: str = ""):
        super().__init__(message)
        self.message = message
        self.field = field
