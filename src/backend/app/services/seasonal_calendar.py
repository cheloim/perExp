"""Deterministic Argentine seasonal calendar for the monthly report.

The report never asks the LLM for dates: this module owns the holidays,
commercial dates and school windows. The caller filters relevance with the
user's own data (for example, school events only when the user has education
spend).
"""

from __future__ import annotations

from datetime import date, timedelta

# event = {
#   "date": ISO date,
#   "end_date": ISO date | None,
#   "name": str,
#   "kind": "holiday" | "commercial" | "school",
#   "note": str,
#   "suggested_category": "ocio" | "regalos" | "educacion" | "turismo" | None,
#   "weight": int,
# }


def easter_sunday(year: int) -> date:
    """Anonymous Gregorian algorithm; used for Carnival and Easter windows."""
    a = year % 19
    b = year // 100
    c = year % 100
    d = b // 4
    e = b % 4
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i = c // 4
    k = c % 4
    l = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451
    month = (h + l - 7 * m + 114) // 31
    day = ((h + l - 7 * m + 114) % 31) + 1
    return date(year, month, day)


def nth_weekday(year: int, month: int, weekday: int, n: int) -> date:
    """Return the n-th weekday (Monday=0) of a month. n is 1-based."""
    first = date(year, month, 1)
    offset = (weekday - first.weekday()) % 7
    return first + timedelta(days=offset + (n - 1) * 7)


def _event(
    day: date,
    name: str,
    kind: str,
    note: str,
    suggested_category: str | None,
    weight: int,
    end_date: date | None = None,
) -> dict:
    return {
        "date": day.isoformat(),
        "end_date": end_date.isoformat() if end_date else None,
        "name": name,
        "kind": kind,
        "note": note,
        "suggested_category": suggested_category,
        "weight": weight,
    }


def _year_events(year: int, *, has_education: bool) -> list[dict]:
    events: list[dict] = [
        _event(
            date(year, 1, 1),
            "Año Nuevo",
            "holiday",
            "Salidas y celebraciones de cierre.",
            "ocio",
            3,
        ),
        _event(
            date(year, 1, 6), "Reyes", "commercial", "Regalos para los más chicos.", "regalos", 2
        ),
        _event(
            date(year, 2, 14),
            "San Valentín",
            "commercial",
            "Regalos y salidas en pareja.",
            "regalos",
            1,
        ),
        _event(date(year, 3, 24), "Día de la Memoria", "holiday", "Feriado nacional.", None, 1),
        _event(
            date(year, 4, 2),
            "Día del Veterano de Malvinas",
            "holiday",
            "Feriado nacional.",
            None,
            1,
        ),
        _event(date(year, 5, 1), "Día del Trabajador", "holiday", "Feriado nacional.", None, 1),
        _event(date(year, 5, 25), "Revolución de Mayo", "holiday", "Feriado nacional.", None, 1),
        _event(date(year, 6, 20), "Día de la Bandera", "holiday", "Feriado nacional.", None, 1),
        _event(
            date(year, 7, 9), "Día de la Independencia", "holiday", "Feriado nacional.", None, 1
        ),
        _event(
            date(year, 7, 20), "Día del Amigo", "commercial", "Salidas y encuentros.", "ocio", 1
        ),
        _event(date(year, 8, 17), "Día de San Martín", "holiday", "Feriado nacional.", None, 1),
        _event(
            date(year, 10, 12),
            "Día de la Diversidad Cultural",
            "holiday",
            "Feriado nacional.",
            None,
            1,
        ),
        _event(date(year, 11, 20), "Día de la Soberanía", "holiday", "Feriado nacional.", None, 1),
        _event(date(year, 12, 8), "Día de la Inmaculada", "holiday", "Feriado nacional.", None, 1),
        _event(date(year, 12, 25), "Navidad", "holiday", "Regalos, cena y salidas.", "regalos", 3),
        _event(
            date(year, 12, 31), "Año Nuevo", "commercial", "Salidas y cierre de año.", "ocio", 3
        ),
    ]

    sunday = 6
    events.extend(
        [
            _event(
                nth_weekday(year, 6, sunday, 3),
                "Día del Padre",
                "commercial",
                "Regalos y salidas familiares.",
                "regalos",
                2,
            ),
            _event(
                nth_weekday(year, 8, sunday, 3),
                "Día del Niño",
                "commercial",
                "Regalos y actividades para chicos.",
                "regalos",
                2,
            ),
            _event(
                nth_weekday(year, 10, sunday, 3),
                "Día de la Madre",
                "commercial",
                "Regalos y salidas familiares.",
                "regalos",
                3,
            ),
        ]
    )

    easter = easter_sunday(year)
    carnival_monday = easter - timedelta(days=48)
    carnival_tuesday = easter - timedelta(days=47)
    events.extend(
        [
            _event(
                carnival_monday,
                "Carnaval",
                "holiday",
                "Feriado y fin de semana largo; salidas y turismo.",
                "turismo",
                2,
                end_date=carnival_tuesday,
            ),
            _event(
                nth_weekday(year, 11, 4, 4),
                "Black Friday",
                "commercial",
                "Ofertas y compras; ojo con los gastos impulsivos.",
                "ocio",
                2,
            ),
        ]
    )
    black_friday = nth_weekday(year, 11, 4, 4)
    events.append(
        _event(
            black_friday + timedelta(days=3),
            "Cyber Monday",
            "commercial",
            "Ofertas online; revisá si ya estaba en el presupuesto.",
            "ocio",
            1,
        )
    )

    if has_education:
        events.extend(
            [
                _event(
                    date(year, 2, 1),
                    "Colonias de verano",
                    "school",
                    "Actividades y cuidado durante el verano.",
                    "educacion",
                    2,
                    end_date=date(year, 2, 28),
                ),
                _event(
                    date(year, 3, 1),
                    "Inicio de clases",
                    "school",
                    "Útiles, matrícula y transporte; fecha según calendario escolar.",
                    "educacion",
                    3,
                ),
                _event(
                    date(year, 7, 1),
                    "Vacaciones de invierno",
                    "school",
                    "Salidas, colonias y viajes; fecha según calendario escolar.",
                    "turismo",
                    2,
                    end_date=date(year, 7, 31),
                ),
                _event(
                    date(year, 12, 20),
                    "Fin de clases",
                    "school",
                    "Cierre de año y colonias de verano; fecha según calendario escolar.",
                    "educacion",
                    2,
                ),
            ]
        )

    return events


def seasonal_events(start: date, end: date, *, has_education: bool) -> list[dict]:
    """Events overlapping ``start..end``, sorted by date and weight."""
    events = _year_events(start.year, has_education=has_education)
    if end.year != start.year:
        events += _year_events(end.year, has_education=has_education)

    filtered: list[dict] = []
    for event in events:
        event_start = date.fromisoformat(event["date"])
        event_end = date.fromisoformat(event["end_date"]) if event["end_date"] else event_start
        if event_end < start or event_start > end:
            continue
        filtered.append(event)

    filtered.sort(key=lambda item: (item["date"], -int(item["weight"])))
    return filtered
