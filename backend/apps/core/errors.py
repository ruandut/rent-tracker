class UserFacingError(Exception):
    """A failure whose message was written for the person using the app.

    Show `.message`, never `str()` of an exception: that could carry a library's internals (a
    server's reply, a path, a URL with a token in it). Only text written here is meant to be seen.
    """

    def __init__(self, message: str):
        super().__init__(message)
        self.message = message
