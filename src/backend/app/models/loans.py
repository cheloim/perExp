"""Loan domain models: loans, their amortization schedule and UVA rates.

Money and rates use ``Numeric`` so a schedule is reproducible and does not
drift with binary floating point. ``entity`` and ``notes`` are encrypted at
rest; ``entity_hmac`` is the blind index used to group by bank without
decrypting the table.
"""

from datetime import datetime

from sqlalchemy import (
    JSON,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.database import Base
from app.types.encrypted import EncryptedType


class Loan(Base):
    __tablename__ = "loans"
    __table_args__ = (
        Index("ix_loans_user_id", "user_id"),
        Index("ix_loans_status", "status"),
        Index("ix_loans_next_due_date", "next_due_date"),
        Index("ix_loans_entity_hmac", "entity_hmac"),
    )

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    type = Column(String(20), nullable=False)  # hipotecario | prendario | personal
    entity = Column(EncryptedType, nullable=False)
    entity_hmac = Column(String(64), nullable=True)
    unit = Column(String(3), nullable=False)  # ARS | UVA
    # Null when the original amount of an already-started loan is unknown.
    principal = Column(Numeric(16, 2), nullable=True)
    current_balance = Column(Numeric(16, 2), nullable=False)
    tna = Column(Numeric(7, 4), nullable=False)
    tea = Column(Numeric(7, 4), nullable=False)
    term_total = Column(Integer, nullable=False)
    paid_installments = Column(Integer, nullable=False, default=0)
    start_date = Column(Date, nullable=False)
    next_due_date = Column(Date, nullable=False)
    status = Column(String(12), nullable=False, default="active")  # active | paid_off | canceled
    fee_rate = Column(Numeric(5, 4), nullable=False, default=0.0363)
    notes = Column(EncryptedType, nullable=False, default="")
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    installments = relationship(
        "LoanInstallment",
        back_populates="loan",
        cascade="all, delete-orphan",
        order_by="LoanInstallment.number",
    )
    prepayments = relationship(
        "LoanPrepayment",
        back_populates="loan",
        cascade="all, delete-orphan",
        order_by="LoanPrepayment.date",
    )
    schedule_snapshots = relationship(
        "LoanScheduleSnapshot",
        back_populates="loan",
        cascade="all, delete-orphan",
        order_by="LoanScheduleSnapshot.as_of",
    )


class LoanInstallment(Base):
    __tablename__ = "loan_installments"
    __table_args__ = (
        UniqueConstraint("loan_id", "number", name="uq_loan_installments_loan_number"),
        Index("ix_loan_installments_loan_id", "loan_id"),
        Index("ix_loan_installments_status", "status"),
        Index("ix_loan_installments_due_date", "due_date"),
    )

    id = Column(Integer, primary_key=True, index=True)
    loan_id = Column(Integer, ForeignKey("loans.id", ondelete="CASCADE"), nullable=False)
    number = Column(Integer, nullable=False)
    due_date = Column(Date, nullable=False)
    amount = Column(Numeric(16, 2), nullable=False)
    capital = Column(Numeric(16, 2), nullable=False)
    interest = Column(Numeric(16, 2), nullable=False)
    balance = Column(Numeric(16, 2), nullable=False)
    status = Column(String(12), nullable=False, default="pending")  # pending | paid | canceled
    paid_at = Column(DateTime, nullable=True)
    paid_amount = Column(Numeric(16, 2), nullable=True)
    paid_amount_ars = Column(Numeric(16, 2), nullable=True)

    loan = relationship("Loan", back_populates="installments")


class LoanPrepayment(Base):
    __tablename__ = "loan_prepayments"
    __table_args__ = (Index("ix_loan_prepayments_loan_id", "loan_id"),)

    id = Column(Integer, primary_key=True, index=True)
    loan_id = Column(Integer, ForeignKey("loans.id", ondelete="CASCADE"), nullable=False)
    date = Column(Date, nullable=False)
    amount = Column(Numeric(16, 2), nullable=False)
    amount_ars = Column(Numeric(16, 2), nullable=True)
    fee = Column(Numeric(16, 2), nullable=False, default=0)
    strategy = Column(String(20), nullable=False, default="reduce_installment")
    # Before/after snapshot. Nullable for prepayments created before the
    # impact contract existed.
    balance_before = Column(Numeric(16, 2), nullable=True)
    balance_after = Column(Numeric(16, 2), nullable=True)
    payment_before = Column(Numeric(16, 2), nullable=True)
    payment_after = Column(Numeric(16, 2), nullable=True)
    next_interest_before = Column(Numeric(16, 2), nullable=True)
    next_interest_after = Column(Numeric(16, 2), nullable=True)
    interest_saved_next_period = Column(Numeric(16, 2), nullable=True)
    remaining_installments_before = Column(Integer, nullable=True)
    remaining_installments_after = Column(Integer, nullable=True)
    total_interest_saved = Column(Numeric(16, 2), nullable=True)
    uva_value = Column(Numeric(12, 6), nullable=True)
    notes = Column(EncryptedType, nullable=False, default="")
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    loan = relationship("Loan", back_populates="prepayments")


class LoanScheduleSnapshot(Base):
    """Immutable contractual schedule captured when the loan was loaded.

    ``payload`` stores the balance, rates, dates and installment rows as a JSON
    object. Existing loans are reconstructed at migration time; when the stored
    data is not internally consistent the snapshot starts at the migration date
    with ``confidence = fallback`` instead of inventing history.
    """

    __tablename__ = "loan_schedule_snapshots"
    __table_args__ = (
        UniqueConstraint("loan_id", "kind", name="uq_loan_schedule_snapshots_loan_kind"),
        Index("ix_loan_schedule_snapshots_loan_id", "loan_id"),
    )

    id = Column(Integer, primary_key=True, index=True)
    loan_id = Column(Integer, ForeignKey("loans.id", ondelete="CASCADE"), nullable=False)
    kind = Column(String(20), nullable=False, default="contractual")
    source = Column(String(20), nullable=False)
    confidence = Column(String(20), nullable=False)
    as_of = Column(Date, nullable=False)
    payload = Column(JSON, nullable=False)
    warning = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    loan = relationship("Loan", back_populates="schedule_snapshots")


class UvaRate(Base):
    __tablename__ = "uva_rates"
    __table_args__ = (UniqueConstraint("date", name="uq_uva_rates_date"),)

    id = Column(Integer, primary_key=True, index=True)
    date = Column(Date, nullable=False)
    value = Column(Numeric(12, 6), nullable=False)
    source = Column(String(20), nullable=False, default="BCRA")
    fetched_at = Column(DateTime, nullable=False, default=datetime.utcnow)
