"""Models package — re-exports all models for backward compatibility.

All models are organized by domain in separate modules:
- base.py: User, Group, GroupMember
- financial.py: Account, Card, Expense, Tag, ExpenseTag, CardClosing
- categories.py: Category
- budgets.py: legacy Budget/BudgetGroup/BudgetEvent + monthly plan snapshots
- investments.py: Investment, Setting
- imports.py: ImportJob, ScheduledExpense, RecurringExpense
- loans.py: Loan, LoanInstallment, LoanPrepayment, LoanScheduleSnapshot, UvaRate
- ai.py: AnalysisHistory, CategorySuggestion, MerchantPreference, CategorizationReview
- notifications.py: Notification
- admin.py: AuditLog, ImpersonationSession, ImpersonationMessage, PlatformLog, MonthlyReport

Import from this module for backward compatibility:
    from app.models import User, Expense, Card
"""

# Core
# Admin
from app.models.admin import (
    AuditLog,
    ImpersonationMessage,
    ImpersonationSession,
    MonthlyReport,
    PlatformLog,
)

# AI
from app.models.ai import (
    AnalysisHistory,
    CategorizationReview,
    CategorySuggestion,
    MerchantPreference,
)
from app.models.base import Group, GroupMember, RefreshToken, User

# Budgets
from app.models.budgets import (
    Budget,
    BudgetEvent,
    BudgetGroup,
    BudgetPlan,
    BudgetPlanCategory,
    BudgetPlanGroup,
    BudgetSavingsAssignment,
)

# Categories
from app.models.categories import Category

# Financial
from app.models.financial import Account, Card, CardClosing, Expense, ExpenseTag, Tag
from app.models.fx import FxRate

# Imports & Scheduling
from app.models.imports import ImportJob, RecurringExpense, ScheduledExpense

# Investments
from app.models.investments import Investment, Setting

# Loans
from app.models.loans import (
    Loan,
    LoanInstallment,
    LoanPrepayment,
    LoanScheduleSnapshot,
    UvaRate,
)

# Notifications
from app.models.notifications import Notification

__all__ = [
    "User",
    "RefreshToken",
    "Group",
    "GroupMember",
    "Account",
    "Card",
    "CardClosing",
    "Expense",
    "ExpenseTag",
    "FxRate",
    "Tag",
    "Category",
    "Budget",
    "BudgetEvent",
    "BudgetGroup",
    "BudgetPlan",
    "BudgetPlanCategory",
    "BudgetPlanGroup",
    "BudgetSavingsAssignment",
    "Investment",
    "Setting",
    "Loan",
    "LoanInstallment",
    "LoanPrepayment",
    "LoanScheduleSnapshot",
    "UvaRate",
    "ImportJob",
    "RecurringExpense",
    "ScheduledExpense",
    "AnalysisHistory",
    "CategorySuggestion",
    "CategorizationReview",
    "MerchantPreference",
    "Notification",
    "AuditLog",
    "ImpersonationSession",
    "ImpersonationMessage",
    "MonthlyReport",
    "PlatformLog",
]
