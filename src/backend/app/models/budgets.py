"""Budget domain models: legacy budgets plus monthly plan snapshots and savings."""

from datetime import datetime

from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.database import Base
from app.types.encrypted import EncryptedType


class Budget(Base):
    __tablename__ = "budgets"
    __table_args__ = (
        Index("ix_budgets_user_id", "user_id"),
        Index("ix_budgets_category_id", "category_id"),
        UniqueConstraint("user_id", "category_id", name="uq_budget_user_cat"),
    )
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    category_id = Column(Integer, ForeignKey("categories.id", ondelete="CASCADE"), nullable=False)
    amount = Column(Float, nullable=False)
    currency = Column(String(3), nullable=False, default="ARS", server_default="ARS")
    alert_threshold = Column(Float, default=0.80)
    alert_thresholds = Column(Text, nullable=True, default=None)
    rollover = Column(Boolean, default=False)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, onupdate=datetime.utcnow)
    category = relationship("Category", back_populates="budgets")


class BudgetGroup(Base):
    __tablename__ = "budget_groups"
    __table_args__ = (
        Index("ix_budget_groups_user_id", "user_id"),
        UniqueConstraint("user_id", "name", name="uq_budget_group_user_name"),
    )
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    name = Column(String(20), nullable=False)
    display_name = Column(String(50), nullable=False)
    percentage = Column(Float, nullable=False)
    amount = Column(Float, default=0)
    currency = Column(String(3), nullable=False, default="ARS", server_default="ARS")
    spent = Column(Float, default=0)
    alert_thresholds = Column(Text, nullable=True, default=None)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, onupdate=datetime.utcnow)


class BudgetEvent(Base):
    __tablename__ = "budget_events"
    __table_args__ = (Index("ix_budget_events_user_id", "user_id"),)
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    name = Column(String(100), nullable=False)
    start_date = Column(Date, nullable=False)
    end_date = Column(Date, nullable=False)
    total_amount = Column(Float, nullable=False)
    spent = Column(Float, default=0)
    categories = Column(Text, default="[]")
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, onupdate=datetime.utcnow)


class BudgetPlan(Base):
    """A frozen monthly plan snapshot for one user."""

    __tablename__ = "budget_plans"
    __table_args__ = (
        Index("ix_budget_plans_user_id", "user_id"),
        UniqueConstraint("user_id", "month", name="uq_budget_plan_user_month"),
    )
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    month = Column(String(7), nullable=False)
    currency = Column(String(3), nullable=False, default="ARS", server_default="ARS")
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, onupdate=datetime.utcnow)
    groups = relationship(
        "BudgetPlanGroup",
        back_populates="plan",
        cascade="all, delete-orphan",
    )
    categories = relationship(
        "BudgetPlanCategory",
        back_populates="plan",
        cascade="all, delete-orphan",
    )


class BudgetPlanGroup(Base):
    """One of the three envelopes: necesidades, gustos or ahorro (20%)."""

    __tablename__ = "budget_plan_groups"
    __table_args__ = (
        Index("ix_budget_plan_groups_plan_id", "plan_id"),
        UniqueConstraint("plan_id", "name", name="uq_budget_plan_group_plan_name"),
    )
    id = Column(Integer, primary_key=True, index=True)
    plan_id = Column(Integer, ForeignKey("budget_plans.id", ondelete="CASCADE"), nullable=False)
    name = Column(String(20), nullable=False)
    display_name = Column(String(50), nullable=False)
    amount = Column(Float, default=0)
    is_active = Column(Boolean, default=True)
    plan = relationship("BudgetPlan", back_populates="groups")


class BudgetPlanCategory(Base):
    """Per-category snapshot inside a monthly plan."""

    __tablename__ = "budget_plan_categories"
    __table_args__ = (
        Index("ix_budget_plan_categories_plan_id", "plan_id"),
        Index("ix_budget_plan_categories_category_id", "category_id"),
        UniqueConstraint("plan_id", "category_id", name="uq_budget_plan_category_plan_category"),
    )
    id = Column(Integer, primary_key=True, index=True)
    plan_id = Column(Integer, ForeignKey("budget_plans.id", ondelete="CASCADE"), nullable=False)
    category_id = Column(Integer, ForeignKey("categories.id", ondelete="CASCADE"), nullable=False)
    group_name = Column(String(20), nullable=False)
    amount = Column(Float, nullable=True)
    alert_threshold = Column(Float, default=0.80)
    alert_thresholds = Column(Text, nullable=True, default=None)
    rollover = Column(Boolean, default=False)
    is_active = Column(Boolean, default=True)
    plan = relationship("BudgetPlan", back_populates="categories")


class BudgetSavingsAssignment(Base):
    """Manual savings/investment entry for the 20% umbrella."""

    __tablename__ = "budget_savings_assignments"
    __table_args__ = (Index("ix_budget_savings_assignments_user_date", "user_id", "date"),)
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    date = Column(Date, nullable=False)
    amount = Column(Float, nullable=False)
    currency = Column(String(3), nullable=False, default="ARS", server_default="ARS")
    label = Column(String(20), nullable=True)
    note = Column(EncryptedType, nullable=False, default="")
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, onupdate=datetime.utcnow)
