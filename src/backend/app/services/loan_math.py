"""Pure French-amortization math shared by the loans service and snapshots.

Keeping these functions free of FastAPI and SQLAlchemy lets the contractual
snapshot reconstruction use exactly the same rounding rules as the live
schedule without importing the HTTP-facing service module.
"""

from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal, localcontext

TWO_PLACES = Decimal("0.01")
FOUR_PLACES = Decimal("0.0001")
SIX_PLACES = Decimal("0.000001")


def _dec(value: Decimal | int | float | str) -> Decimal:
    if isinstance(value, Decimal):
        return value
    return Decimal(str(value))


def _money(value: Decimal | int | float | str) -> Decimal:
    return _dec(value).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


def _rate(value: Decimal | int | float | str) -> Decimal:
    return _dec(value).quantize(FOUR_PLACES, rounding=ROUND_HALF_UP)


def _uva_value(value: Decimal | int | float | str) -> Decimal:
    return _dec(value).quantize(SIX_PLACES, rounding=ROUND_HALF_UP)


def _float(value: Decimal | int | float | None) -> float | None:
    return None if value is None else float(value)


def monthly_rate(tna: Decimal | int | float | str) -> Decimal:
    return _dec(tna) / Decimal(100) / Decimal(12)


def french_payment(principal: Decimal, tna: Decimal, installments: int) -> Decimal:
    """Fixed French-system payment for ``installments`` months at ``tna`` percent."""
    balance = _dec(principal)
    if installments <= 0 or balance <= 0:
        return _money(0)
    rate = monthly_rate(tna)
    if rate == 0:
        return _money(balance / Decimal(installments))
    with localcontext() as ctx:
        ctx.prec = 28
        factor = Decimal(1) - (Decimal(1) + rate) ** (-installments)
        return _money(balance * rate / factor)


def amortization_rows(
    principal: Decimal, tna: Decimal, installments: int
) -> list[dict[str, Decimal]]:
    """Capital/interest breakdown for a French loan.

    The last row clears the remaining balance exactly, so the sum of capital
    always equals the principal even after per-row rounding.
    """
    balance = _money(principal)
    if installments <= 0:
        return []
    rate = monthly_rate(tna)
    payment = french_payment(balance, tna, installments)
    rows: list[dict[str, Decimal]] = []
    for number in range(1, installments + 1):
        interest = _money(balance * rate)
        if number == installments:
            capital = balance
        else:
            capital = _money(payment - interest)
            if capital <= 0:
                # Degenerate cases (very small balance / high rounding) must
                # still produce a valid schedule instead of a zero amortization.
                capital = _money(balance / Decimal(installments - number + 1))
        capital = min(capital, balance)
        amount = _money(capital + interest)
        balance = _money(balance - capital)
        if balance < 0:
            balance = _money(0)
        rows.append(
            {
                "amount": amount,
                "capital": capital,
                "interest": interest,
                "balance": balance,
            }
        )
    return rows
