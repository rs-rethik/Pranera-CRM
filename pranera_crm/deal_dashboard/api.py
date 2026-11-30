import frappe
from crm.utils import sales_user_only
from frappe.utils import cint, now_datetime
from frappe.utils.caching import redis_cache

from pranera_crm.deal_dashboard.customers import CustomerMetrics
from pranera_crm.deal_dashboard.deals import DealMetrics
from pranera_crm.deal_dashboard.filters import DashboardFilters
from pranera_crm.deal_dashboard.rows import Rows
from pranera_crm.deal_dashboard.sales_orders import SalesOrderMetrics
from pranera_crm.deal_dashboard.scope import SalesScope

CACHE_VERSION_KEY = "pranera_deal_dashboard_version"
CACHE_SECONDS = 60
SECTIONS = {"customers": CustomerMetrics, "deals": DealMetrics, "sales_orders": SalesOrderMetrics}


@frappe.whitelist(methods=["GET"])
@sales_user_only
def get_section(
	section: str,
	from_date: str,
	to_date: str,
	granularity: str = "day",
	sales_persons: str | None = None,
	territory: str | None = None,
	refresh: int = 0,
) -> dict:
	"""One section of the Deal Dashboard: customers, deals or sales_orders.

	`refresh` drops what is cached for the user, so the Refresh button reads the records again.
	"""
	if section not in SECTIONS:
		frappe.throw(frappe._("Section {0} is not part of the Deal Dashboard").format(section))
	frappe.has_permission("CRM Deal", "read", throw=True)
	filters = DashboardFilters.build(from_date, to_date, granularity, sales_persons, territory)
	user = frappe.session.user
	if cint(refresh):
		_set_new_cache_version(user)
	version = f"{_cache_version()}:{_cache_version(user)}"
	return _cached_section(section, user, version, filters.cache_key())


@frappe.whitelist(methods=["GET"])
@sales_user_only
def get_rows(
	segment: str,
	from_date: str,
	to_date: str,
	granularity: str = "day",
	sales_persons: str | None = None,
	territory: str | None = None,
	stage: str | None = None,
	sales_person: str | None = None,
	period: str | None = None,
	sort: str = "date",
	descending: int = 1,
	start: int = 0,
	page_length: int = 20,
) -> dict:
	"""The records behind one number of the dashboard."""
	frappe.has_permission("CRM Deal", "read", throw=True)
	filters = DashboardFilters.build(from_date, to_date, granularity, sales_persons, territory)
	rows = Rows(filters, SalesScope(), segment, stage, sales_person, period)
	return rows.page(sort, bool(cint(descending)), start, page_length)


@frappe.whitelist(methods=["GET"])
@sales_user_only
def get_filter_options() -> dict:
	"""The Sales Persons the user may pick (their own and those below), and the CRM territories."""
	frappe.has_permission("CRM Deal", "read", throw=True)
	scope = SalesScope()
	filters = {"enabled": 1}
	if scope.allowed is not None:
		filters["name"] = ["in", list(scope.allowed) or [""]]
	return {
		"sales_persons": frappe.get_list(
			"Sales Person", filters=filters, pluck="name", order_by="lft asc", limit_page_length=0
		),
		"territories": frappe.get_list(
			"CRM Territory", pluck="name", order_by="lft asc", limit_page_length=0
		),
		"own_sales_person": scope.user_sales_person,
		"sees_all": scope.sees_all,
	}


def bump_cache_version(doc=None, method=None):
	"""Deal, organization, customer and order changes: cached sections are stale once this commits."""
	frappe.db.after_commit.add(_set_new_cache_version)


def _set_new_cache_version(user: str | None = None):
	"""A new version for every user, or for one user only (their Refresh button)."""
	frappe.cache.set_value(_version_key(user), frappe.generate_hash(length=8))


def _cache_version(user: str | None = None) -> str:
	return frappe.cache.get_value(_version_key(user)) or ""


def _version_key(user: str | None) -> str:
	return f"{CACHE_VERSION_KEY}:{user}" if user else CACHE_VERSION_KEY


@redis_cache(ttl=CACHE_SECONDS)
def _cached_section(section: str, user: str, version: str, filters_key: tuple) -> dict:
	# `user` and `version` only make the key: the numbers differ per user and per saved record
	filters = DashboardFilters.build(*filters_key)
	# `as_of`: when these numbers were read, which can be up to a minute before they are shown
	return {**SECTIONS[section](filters, SalesScope(user)).build(), "as_of": str(now_datetime())}
