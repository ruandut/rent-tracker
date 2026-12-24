"""Getting a message out: SMTP or the Telegram Bot API. Failures raise DeliveryError."""

import json
import logging
import smtplib
import urllib.error
import urllib.parse
import urllib.request

from django.core.mail import EmailMessage, get_connection

from apps.core.errors import UserFacingError

from .crypto import UnreadableSecret, decrypt
from .models import DeliverySettings, SummarySchedule

logger = logging.getLogger(__name__)

TIMEOUT_SECONDS = 20
# Telegram rejects longer messages outright.
MAX_TELEGRAM_TEXT = 4096


class DeliveryError(UserFacingError):
    """A message couldn't go out. `.message` says why, in words for the realm's admins."""


def _secret(value: str) -> str:
    try:
        return decrypt(value)
    except UnreadableSecret as exc:
        raise DeliveryError("Saved credentials can't be read; enter them again.") from exc


def send_email(
    settings: DeliverySettings,
    to: str,
    subject: str,
    body: str,
    attachments: list[tuple[str, bytes, str]] | None = None,
    bcc: list[str] | None = None,
    reply_to: list[str] | None = None,
) -> None:
    if not settings.smtp_host or not settings.from_email:
        raise DeliveryError("Email isn't set up yet: add a mail server and from address.")
    connection = get_connection(
        "django.core.mail.backends.smtp.EmailBackend",
        host=settings.smtp_host,
        port=settings.smtp_port,
        username=settings.smtp_username,
        password=_secret(settings.smtp_password_encrypted),
        use_tls=settings.smtp_use_tls,
        timeout=TIMEOUT_SECONDS,
    )
    try:
        EmailMessage(
            subject,
            body,
            settings.from_email,
            [to],
            bcc=bcc,
            connection=connection,
            attachments=attachments,
            reply_to=reply_to,
        ).send()
    except (smtplib.SMTPException, OSError) as exc:
        # The server's own reply goes to the log, not the screen: it's written for whoever runs
        # the mail server, and can name internal hosts or software.
        logger.warning("Email to %s via %s failed", to, settings.smtp_host, exc_info=True)
        raise DeliveryError(_email_failure(exc, settings)) from exc
    except ValueError as exc:
        # Django refuses line breaks in headers, and Python hostnames that can't exist.
        logger.warning("Email to %s couldn't be made", to, exc_info=True)
        raise DeliveryError(
            "The email couldn't be made. Check the mail server's name, and that names on the "
            "email have no line breaks."
        ) from exc


def _email_failure(exc: Exception, settings: DeliverySettings) -> str:
    if isinstance(exc, smtplib.SMTPAuthenticationError):
        return "The mail server refused the username or password."
    if isinstance(exc, smtplib.SMTPSenderRefused):
        return f"The mail server won't send from {settings.from_email}."
    if isinstance(exc, smtplib.SMTPRecipientsRefused):
        return "The mail server refused the recipient's address."
    if isinstance(exc, smtplib.SMTPException) and not isinstance(
        exc, (smtplib.SMTPConnectError, smtplib.SMTPServerDisconnected)
    ):
        return "The mail server refused the email. Check the mail settings."
    return f"Could not reach the mail server at {settings.smtp_host}:{settings.smtp_port}."


def send_telegram(settings: DeliverySettings, chat_id: str, subject: str, body: str) -> None:
    token = _secret(settings.telegram_bot_token_encrypted)
    if not token:
        raise DeliveryError("Telegram isn't set up yet: add a bot token.")
    text = f"{subject}\n\n{body}"[:MAX_TELEGRAM_TEXT]
    data = urllib.parse.urlencode({"chat_id": chat_id, "text": text}).encode()
    request = urllib.request.Request(f"https://api.telegram.org/bot{token}/sendMessage", data=data)
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS):
            return
    except urllib.error.HTTPError as exc:
        # Telegram's own description ("chat not found") beats the status code.
        try:
            detail = json.load(exc).get("description")
        except ValueError:
            detail = None
        raise DeliveryError(detail or f"Telegram returned HTTP {exc.code}") from None
    except OSError as exc:
        # Never str(exc) a URL error blindly: the request URL holds the bot token.
        raise DeliveryError(f"Could not reach Telegram: {type(exc).__name__}") from None


def deliver(schedule: SummarySchedule, subject: str, body: str) -> None:
    settings = DeliverySettings.load(schedule.realm)
    if schedule.channel == SummarySchedule.Channel.EMAIL:
        send_email(settings, schedule.recipient, subject, body)
    else:
        send_telegram(settings, schedule.recipient, subject, body)
