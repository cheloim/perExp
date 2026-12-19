"""Pydantic contracts for the loans API.

Money inputs are ``Decimal`` so the amortization service never receives a
binary float. TNA/TEA consistency is validated here (and again in the service
for partial updates) with the tolerance agreed in the spec: 0.05 percentage
points.
"""

import datetime as dt
from decimal import Decimal, localcontext
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

LoanType = Literal["hipotecario", "prendario", "personal"]
LoanUnit = Literal["ARS", "UVA"]
LoanStatus = Literal["active", "paid_off", "canceled"]
PrepaymentStrategy = Literal["reduce_installment", "reduce_term"]

TNA_TEA_TOLERANCE = Decimal("0.05")


def expected_tea(tna: Decimal) -> Decimal:
    """Effective annual rate implied by a nominal annual rate compounded monthly."""
    with localcontext() as ctx:
        ctx.prec = 28
        monthly = tna / Decimal(1200)
        return ((Decimal(1) + monthly) ** 12 - Decimal(1)) * Decimal(100)


def validate_tna_tea(tna: Decimal, tea: Decimal) -> None:
    """Raise ``ValueError`` when TEA is not the one implied by TNA."""
    expected = expected_tea(tna)
    if abs(tea - expected) > TNA_TEA_TOLERANCE:
        raise ValueError(
            f"La TEA {tea} no es consistente con la TNA {tna}: "
            f"se esperaba {expected.quantize(Decimal('0.01'))} (±{TNA_TEA_TOLERANCE})"
        )


def _clean_entity(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("La entidad es obligatoria")
    return cleaned


class LoanCreate(BaseModel):
    type: LoanType
    entity: str
    unit: LoanUnit
    tna: Decimal = Field(ge=0)
    tea: Decimal = Field(ge=0)
    paid_installments: int = Field(default=0, ge=0)
    principal: Decimal | None = Field(default=None, gt=0)
    term_total: int | None = Field(default=None, ge=1)
    first_due_date: dt.date | None = None
    current_balance: Decimal | None = Field(default=None, gt=0)
    remaining_installments: int | None = Field(default=None, ge=1)
    next_due_date: dt.date | None = None
    fee_rate: Decimal = Field(default=Decimal("0.0363"), ge=0, le=1)
    notes: str = ""

    @field_validator("entity")
    @classmethod
    def _entity(cls, value: str) -> str:
        cleaned = _clean_entity(value)
        assert cleaned is not None
        return cleaned

    @model_validator(mode="after")
    def _validate_mode(self) -> "LoanCreate":
        validate_tna_tea(self.tna, self.tea)
        if self.paid_installments == 0:
            missing = [
                name
                for name, value in (
                    ("principal", self.principal),
                    ("term_total", self.term_total),
                    ("first_due_date", self.first_due_date),
                )
                if value is None
            ]
            if missing:
                raise ValueError("Un crédito nuevo requiere " + ", ".join(missing))
        else:
            missing = [
                name
                for name, value in (
                    ("current_balance", self.current_balance),
                    ("remaining_installments", self.remaining_installments),
                    ("next_due_date", self.next_due_date),
                )
                if value is None
            ]
            if missing:
                raise ValueError("Un crédito ya comenzado requiere " + ", ".join(missing))
            assert self.remaining_installments is not None
            derived_total = self.paid_installments + self.remaining_installments
            if self.term_total is not None and self.term_total != derived_total:
                raise ValueError(
                    "term_total se deriva de paid_installments + remaining_installments"
                )
        return self


class LoanUpdate(BaseModel):
    entity: str | None = None
    current_balance: Decimal | None = Field(default=None, gt=0)
    term_total: int | None = Field(default=None, ge=1)
    paid_installments: int | None = Field(default=None, ge=0)
    next_due_date: dt.date | None = None
    tna: Decimal | None = Field(default=None, ge=0)
    tea: Decimal | None = Field(default=None, ge=0)
    fee_rate: Decimal | None = Field(default=None, ge=0, le=1)
    notes: str | None = None

    @field_validator("entity")
    @classmethod
    def _entity(cls, value: str | None) -> str | None:
        return _clean_entity(value)

    @model_validator(mode="after")
    def _validate_rates(self) -> "LoanUpdate":
        if self.tna is not None and self.tea is not None:
            validate_tna_tea(self.tna, self.tea)
        return self


class LoanPayRequest(BaseModel):
    paid_at: dt.date | None = None
    paid_amount: Decimal | None = Field(default=None, gt=0)


class LoanPrepaymentCreate(BaseModel):
    amount: Decimal = Field(gt=0)
    unit: LoanUnit = "ARS"
    date: dt.date = Field(default_factory=dt.date.today)
    notes: str = ""


class LoanPrepaymentUpdate(BaseModel):
    amount: Decimal | None = Field(default=None, gt=0)
    unit: LoanUnit | None = None
    date: dt.date | None = None
    notes: str | None = None


class LoanCancelRequest(BaseModel):
    date: dt.date | None = None
    notes: str | None = None


class LoanInstallmentResponse(BaseModel):
    id: int
    number: int
    due_date: dt.date
    amount: float
    amount_ars: float | None
    capital: float
    interest: float
    balance: float
    status: str
    paid_at: dt.datetime | None
    paid_amount: float | None
    paid_amount_ars: float | None


class LoanResponse(BaseModel):
    id: int
    user_id: int
    user_name: str | None
    type: str
    entity: str
    unit: str
    principal: float | None
    current_balance: float
    current_balance_ars: float | None
    payment: float
    payment_ars: float | None
    tna: float
    tea: float
    term_total: int
    contract_term_total: int
    paid_installments: int
    remaining_installments: int
    start_date: dt.date
    next_due_date: dt.date
    status: str
    fee_rate: float
    notes: str | None
    uva_value: float | None
    uva_date: dt.date | None
    created_at: dt.datetime | None
    updated_at: dt.datetime | None


class LoanScheduleResponse(BaseModel):
    loan_id: int
    unit: str
    uva_value: float | None
    uva_date: dt.date | None
    installments: list[LoanInstallmentResponse]


class LoanNextInstallmentUpdate(BaseModel):
    amount: Decimal = Field(gt=0)


class LoanPrepaymentImpact(BaseModel):
    balance_before: float
    balance_after: float
    payment_before: float
    payment_after: float
    next_interest_before: float
    next_interest_after: float
    interest_saved_next_period: float
    remaining_installments_before: int
    remaining_installments_after: int
    total_interest_saved: float
    uva_value: float | None = None


class LoanPrepaymentItem(BaseModel):
    id: int
    loan_id: int
    date: dt.date
    amount: float
    amount_ars: float | None
    fee: float
    strategy: str
    impact: LoanPrepaymentImpact | None = None
    notes: str | None
    created_at: dt.datetime | None


class LoanPrepaymentResponse(BaseModel):
    loan: LoanResponse
    prepayment: LoanPrepaymentItem
    installments: list[LoanInstallmentResponse] | None = None


class LoanInstallmentUpdateResponse(BaseModel):
    loan: LoanResponse
    installments: list[LoanInstallmentResponse]


class LoanPrepaymentPreviewResponse(BaseModel):
    date: dt.date
    amount: float
    amount_ars: float | None
    fee: float
    unit: str
    strategy: str
    new_balance: float
    new_term_total: int
    remaining_installments: int
    end_date: dt.date | None
    term_reduction: int
    installments: list[LoanInstallmentResponse]


class LoanProjectionPoint(BaseModel):
    date: dt.date
    balance: float
    installment: int | None = None


class LoanProjectionSeries(BaseModel):
    points: list[LoanProjectionPoint]
    end_date: dt.date | None
    payment: float
    total_interest: float
    remaining_interest: float
    remaining_installments: int
    final_installment_amount: float | None


class LoanProjectionActual(BaseModel):
    history: list[LoanProjectionPoint]
    future: list[LoanProjectionPoint]
    end_date: dt.date | None
    payment: float
    total_interest: float
    remaining_interest: float
    remaining_installments: int
    final_installment_amount: float | None
    warning: str | None = None


class LoanProjectionSnapshotInfo(BaseModel):
    kind: str
    source: str
    confidence: str
    as_of: dt.date
    warning: str | None = None


class LoanProjectionResponse(BaseModel):
    loan_id: int
    unit: str
    uva_value: float | None
    uva_date: dt.date | None
    monthly_extra: float
    snapshot: LoanProjectionSnapshotInfo
    contractual: LoanProjectionSeries
    actual: LoanProjectionActual
    plan: LoanProjectionSeries | None = None


class UvaRateResponse(BaseModel):
    date: dt.date
    value: float
    source: str
    fetched_at: dt.datetime | None
