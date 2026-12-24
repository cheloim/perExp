import calendar as cal_module
from datetime import date

from app.dates import _normalize_date_str  # noqa: F401 — re-exported for existing callers

MONTHS_ES = {
    1: "Enero",
    2: "Febrero",
    3: "Marzo",
    4: "Abril",
    5: "Mayo",
    6: "Junio",
    7: "Julio",
    8: "Agosto",
    9: "Septiembre",
    10: "Octubre",
    11: "Noviembre",
    12: "Diciembre",
}


def add_months(dt: date, months: int) -> date:
    month = dt.month - 1 + months
    year = dt.year + month // 12
    month = month % 12 + 1
    day = min(dt.day, cal_module.monthrange(year, month)[1])
    return dt.replace(year=year, month=month, day=day)
