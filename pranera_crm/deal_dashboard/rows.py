import frappe
from frappe import _
from frappe.utils import getdate

from pranera_crm.deal_dashboard.buckets import Buckets
from pranera_crm.deal_dashboard.customers import GROUPS, CustomerMetrics
from pranera_crm.deal_dashboard.deal_base import DealQuery
from pranera_crm.deal_dashboard.deals import DealMetrics
from pranera_crm.deal_dashboard.filters import DashboardFilters
from pranera_crm.deal_dashboard.sales_orders import SalesOrderMetrics
from pranera_crm.deal_dashboard.scope import SalesScope

# `sales_person` that picks rows with no Sales Person
NO_SALES_PERSON = "__none__"
DEAL_SEGMENTS = ("pipeline", "delivered", "conversion", "closed")
SEGMENTS = (*GROUPS, *DEAL_SEGMENTS, "sales_orders")
# only a trend has bars to pick a period from
PERIOD_SEGMENTS = ("delivered", "sales_orders")
SORT_KEYS = {
	**dict.fromkeys(GROUPS, ("label", "sales_person", "date", "kgs")),
	**dict.fromkeys(DEAL_SEGMENTS, ("label", "status", "sales_person", "date", "kgs")),
	"sales_orders": ("label", "sales_person", "date", "kgs", "value"),
}
MAX_PAGE_LENGTH = 100


class Rows:
	"""The records behind one number of the dashboard, sorted, a page at a time.

	`stage`, `sales_person` and `period` narrow a list to one bar or table cell:
	a stage of the pipeline or of the conversion path, one Sales Person, or the first
	day of one trend bar.
	"""

	def __init__(
		self,
		filters: DashboardFilters,
		scope: SalesScope,
		segment: str,
		stage: str | None = None,
		sales_person: str | None = None,
		period: str | None = None,
	):
		if segment not in SEGMENTS:
			frappe.throw(_("Segment {0} is not a list of the Deal Dashboard").format(segment))
		if period and segment not in PERIOD_SEGMENTS:
			frappe.throw(_("The {0} list has no trend periods").format(segment))
		self.filters = filters
		self.scope = scope
		self.segment = segment
		self.stage = stage or None
		self.sales_person = sales_person or None
		self.period = getdate(period) if period else None

	def page(
		self, sort: str = "date", descending: bool = True, start: int = 0, page_length: int = 20
	) -> dict:
		if sort not in SORT_KEYS[self.segment]:
			frappe.throw(_("The {0} list cannot be sorted by {1}").format(self.segment, sort))
		rows = self._in_period(self._of_sales_person(self._rows()))
		# Kgs take a query over the rows' lines: for every row only when they order the list
		if sort == "kgs":
			self._add_kgs(rows)
		rows.sort(key=lambda row: _sort_value(row.get(sort)), reverse=descending)
		start = max(start, 0)
		page = rows[start : start + min(max(page_length, 1), MAX_PAGE_LENGTH)]
		if sort != "kgs":
			self._add_kgs(page)
		return {"rows": page, "total": len(rows)}

	def _rows(self) -> list[dict]:
		if self.segment in GROUPS:
			return CustomerMetrics(self.filters, self.scope).rows(self.segment)
		if self.segment == "sales_orders":
			return SalesOrderMetrics(self.filters, self.scope).rows()
		return getattr(self, f"_{self.segment}")()

	def _of_sales_person(self, rows: list[dict]) -> list[dict]:
		if not self.sales_person:
			return rows
		wanted = None if self.sales_person == NO_SALES_PERSON else self.sales_person
		return [row for row in rows if row["sales_person"] == wanted]

	def _in_period(self, rows: list[dict]) -> list[dict]:
		"""The rows of one trend bar: those whose date is in the bar that starts on `period`."""
		if not self.period:
			return rows
		buckets = Buckets(self.filters.granularity, ())
		return [row for row in rows if buckets.start(getdate(row["date"])) == self.period]

	def _add_kgs(self, rows: list[dict]):
		if not rows or "kgs" in rows[0]:
			return
		if self.segment in GROUPS:
			CustomerMetrics(self.filters, self.scope).add_kgs(self.segment, rows)
			return
		query = DealQuery(self.filters, self.scope)
		kgs = {
			row["name"]: row
			for row in query.line_kgs(["name"], ["name", "in", [row["name"] for row in rows]])
		}
		for row in rows:
			row["kgs"] = kgs.get(row["name"], {}).get("kgs", 0.0)
			row["not_in_kgs"] = kgs.get(row["name"], {}).get("not_in_kgs", 0)

	# ---- deal lists ----

	def _pipeline(self) -> list[dict]:
		"""Open deals as they are now, of one stage when `stage` is given."""
		query = DealQuery(self.filters, self.scope)
		if self.stage and self.stage not in query.stages.open:
			frappe.throw(_("{0} is not an open stage").format(self.stage))
		statuses = [self.stage] if self.stage else query.stages.open
		deals = query.get_list(
			["name", "organization", "status", "modified", *query.owner_group()], ["status", "in", statuses]
		)
		return [_deal_row(query, deal, deal.modified) for deal in deals]

	def _delivered(self) -> list[dict]:
		metrics = DealMetrics(self.filters, self.scope)
		delivered = {
			deal["name"]: deal
			for deal in metrics.delivered_deals(self.filters.from_date)
			if self.filters.from_date <= deal["delivered_on"] <= self.filters.to_date
		}
		if not delivered:
			return []
		deals = metrics.get_list(
			["name", "organization", "status", *metrics.owner_group()], ["name", "in", list(delivered)]
		)
		return [_deal_row(metrics, deal, delivered[deal.name]["delivered_on"]) for deal in deals]

	def _conversion(self) -> list[dict]:
		"""Deals created in the period that got as far as `stage` on the stage path."""
		metrics = DealMetrics(self.filters, self.scope)
		path = metrics.stages.path
		if self.stage not in path:
			frappe.throw(_("{0} is not a stage of the conversion path").format(self.stage))
		deals, furthest = metrics.created_deals()
		reached = path.index(self.stage)
		return [_deal_row(metrics, deal, deal.creation) for deal in deals if furthest[deal.name] >= reached]

	def _closed(self) -> list[dict]:
		"""The deals behind the win rate: created in the period, and now won or lost."""
		metrics = DealMetrics(self.filters, self.scope)
		closed = [*metrics.stages.won, *metrics.stages.lost]
		deals, _furthest = metrics.created_deals()
		return [_deal_row(metrics, deal, deal.creation) for deal in deals if deal.status in closed]


def _deal_row(query: DealQuery, deal: dict, day) -> dict:
	return {
		"name": deal.name,
		"label": deal.organization or deal.name,
		"status": deal.status,
		"sales_person": query.sales_person(deal),
		"date": str(getdate(day)),
		"doctype": "CRM Deal",
	}


def _sort_value(value):
	"""None sorts as the smallest value of any type."""
	return (value is not None, value if not isinstance(value, str) else value.casefold())
