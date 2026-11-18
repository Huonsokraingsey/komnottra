"""
What a new workspace starts with. Owners change these in Settings; this is the one place
the starting lists are written, so the app, the AI prompt and fallbacks all agree.

Categories match the Dashboard's "Spending by category" groups (Meals, Transport,
Office supplies, Utilities); anything else is shown there as Other.
"""
import json

DEFAULT_CATEGORIES = ["Meals", "Transport", "Office supplies", "Utilities"]
DEFAULT_DEPARTMENTS = ["Administration", "Sales", "Operations"]

DEFAULT_CATEGORIES_JSON = json.dumps(DEFAULT_CATEGORIES)
DEFAULT_DEPARTMENTS_JSON = json.dumps(DEFAULT_DEPARTMENTS)
