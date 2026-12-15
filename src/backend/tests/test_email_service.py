from app.services import email as email_service


def _capture_resend(monkeypatch):
    monkeypatch.setattr("resend.api_key", "re_test_placeholder")
    sent = {}

    def fake_send(params):
        sent.update(params)
        return {"id": "email_123"}

    monkeypatch.setattr("resend.Emails.send", fake_send)
    return sent


def test_email_sender_falls_back_when_smtp_from_is_empty(monkeypatch):
    monkeypatch.setenv("EMAIL_API_KEY", "re_test_key")
    monkeypatch.setenv("SMTP_FROM", "")
    monkeypatch.setenv("SMTP_FROM_ADDRESS", "noreply@contact.oikonomia.ar")
    sent = _capture_resend(monkeypatch)

    result = email_service.send_password_reset_email(
        "user@example.com", "token", "https://platform.oikonomia.ar"
    )

    assert result is True
    assert sent["from"] == "NikoFin <noreply@contact.oikonomia.ar>"


def test_email_sender_falls_back_when_sender_settings_are_blank(monkeypatch):
    monkeypatch.setenv("EMAIL_API_KEY", "re_test_key")
    monkeypatch.setenv("SMTP_FROM", "   ")
    monkeypatch.setenv("SMTP_FROM_ADDRESS", "")
    sent = _capture_resend(monkeypatch)

    result = email_service.send_verification_email(
        "user@example.com", "token", "https://platform.oikonomia.ar"
    )

    assert result is True
    assert sent["from"] == "NikoFin <noreply@resend.dev>"


def test_email_sender_uses_configured_from_values(monkeypatch):
    monkeypatch.setenv("EMAIL_API_KEY", "re_test_key")
    monkeypatch.setenv("SMTP_FROM", "Oikonomia")
    monkeypatch.setenv("SMTP_FROM_ADDRESS", "hola@oikonomia.ar")
    sent = _capture_resend(monkeypatch)

    result = email_service.send_verification_email(
        "user@example.com", "token", "https://platform.oikonomia.ar"
    )

    assert result is True
    assert sent["from"] == "Oikonomia <hola@oikonomia.ar>"


def test_email_is_not_sent_without_api_key(monkeypatch):
    monkeypatch.delenv("EMAIL_API_KEY", raising=False)
    sent = _capture_resend(monkeypatch)

    result = email_service.send_verification_email(
        "user@example.com", "token", "https://platform.oikonomia.ar"
    )

    assert result is False
    assert sent == {}
