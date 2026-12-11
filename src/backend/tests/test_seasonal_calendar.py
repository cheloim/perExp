from datetime import date

from app.services.seasonal_calendar import easter_sunday, nth_weekday, seasonal_events


def test_easter_and_carnival_2026():
    assert easter_sunday(2026) == date(2026, 4, 5)

    events = seasonal_events(date(2026, 2, 1), date(2026, 2, 28), has_education=False)
    carnival = next(event for event in events if event["name"] == "Carnaval")

    assert carnival["date"] == "2026-02-16"
    assert carnival["end_date"] == "2026-02-17"
    assert carnival["suggested_category"] == "turismo"


def test_third_sunday_dates_for_family_dates():
    assert nth_weekday(2026, 6, 6, 3) == date(2026, 6, 21)
    assert nth_weekday(2026, 8, 6, 3) == date(2026, 8, 16)
    assert nth_weekday(2026, 10, 6, 3) == date(2026, 10, 18)

    events = seasonal_events(date(2026, 10, 1), date(2026, 10, 31), has_education=False)
    mothers_day = next(event for event in events if event["name"] == "Día de la Madre")

    assert mothers_day["date"] == "2026-10-18"
    assert mothers_day["suggested_category"] == "regalos"


def test_school_events_require_education_context():
    without_school = seasonal_events(date(2026, 12, 1), date(2026, 12, 31), has_education=False)
    with_school = seasonal_events(date(2026, 12, 1), date(2026, 12, 31), has_education=True)

    without_names = {event["name"] for event in without_school}
    with_names = {event["name"] for event in with_school}

    assert "Navidad" in without_names
    assert "Día de la Inmaculada" in without_names
    assert "Fin de clases" not in without_names
    assert "Fin de clases" in with_names


def test_window_excludes_events_outside_the_range():
    events = seasonal_events(date(2026, 1, 1), date(2026, 1, 10), has_education=False)
    names = {event["name"] for event in events}

    assert "Año Nuevo" in names
    assert "Reyes" in names
    assert "Día de la Madre" not in names


def test_cross_year_window_includes_both_years():
    events = seasonal_events(date(2026, 12, 20), date(2027, 1, 10), has_education=False)
    names = {event["name"] for event in events}

    assert "Navidad" in names
    assert "Año Nuevo" in names
    assert "Reyes" in names
