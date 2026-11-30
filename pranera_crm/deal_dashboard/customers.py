import frappe
from frappe.utils import add_days, getdate, nowdate

from pranera_crm.deal_dashboard.deal_base import DealQuery
from pranera_crm.deal_dashboard.erpnext_data import customer_sales_persons, order_kgs, submitted_orders
from pranera_crm.deal_dashboard.filters import DashboardFilters
from pranera_crm.deal_dashboard.scope import SalesScope

ACTIVE_DAYS = 180
GROUPS = ("active", "new", "potential")


class CustomerMetrics:
	"""Requirements 1 to 3: active, newly acquired and potential customers with their Sales Person.

	Rows come without Kgs; add_kgs() reads them for the rows a list shows.
	"""

	def __init__(self, filters: DashboardFilters, scope: SalesScope):
		self.filters = filters
		self.scope = scope
		self.sales_persons = scope.sales_persons(filters.sales_persons)

	def build(self) -> dict:
		groups = {group: self.rows(group) for group in GROUPS}
		by_person = {}
		for group, rows in groups.items():
			for row in rows:
				person = by_person.setdefault(
					row["sales_person"], {"sales_person": row["sales_person"], **dict.fromkeys(GROUPS, 0)}
				)
				person[group] += 1
		return {
			"active_since": str(self.active_since),
			"active_until": str(self.active_until),
			**{group: {"count": len(rows)} for group, rows in groups.items()},
			"by_sales_person": sorted(by_person.values(), key=lambda row: row["active"], reverse=True),
		}

	def rows(self, group: str) -> list[dict]:
		return getattr(self, group)()

	def add_kgs(self, group: str, rows: list[dict]):
		"""Kgs ordered in the group's window, or the Kgs of the open deals of a potential customer."""
		names = [row["name"] for row in rows]
		if not names:
			return
		if group == "potential":
			kgs = PotentialCustomers(self.filters, self.scope).kgs(names)
		else:
			window = self._active_window() if group == "active" else self._period()
			kgs = order_kgs("customer", ["customer", "in", names], window)
		for row in rows:
			row["kgs"] = kgs.get(row["name"], 0.0)

	@property
	def active_until(self):
		"""Active is counted as of the end of the period, or as of today while the period still runs."""
		return min(self.filters.to_date, getdate(nowdate()))

	@property
	def active_since(self):
		return add_days(self.active_until, -(ACTIVE_DAYS - 1))

	def _active_window(self) -> list:
		return ["transaction_date", "between", [self.active_since, self.active_until]]

	def _period(self) -> list:
		return ["transaction_date", "between", self.filters.date_range]

	def active(self) -> list[dict]:
		"""Customers with a submitted Sales Order in the 180 days up to the end of the period (or today)."""
		return self._customers([self._active_window()])

	def new(self) -> list[dict]:
		"""Customers whose first ever submitted Sales Order is in the period."""
		ordered = [
			row.customer for row in submitted_orders(["customer"], self._period(), group_by="customer")
		]
		if not ordered:
			return []
		first = submitted_orders(
			["customer", "min(transaction_date) as first_order"],
			["customer", "in", ordered],
			group_by="customer",
		)
		new = [
			row.customer for row in first if self.filters.from_date <= row.first_order <= self.filters.to_date
		]
		return self._customers([["customer", "in", new or [""]], self._period()])

	def _customers(self, filters: list[list]) -> list[dict]:
		"""Customers with submitted orders matching `filters`, with their last order date."""
		orders = submitted_orders(
			["customer", "max(customer_name) as customer_name", "max(transaction_date) as last_order"],
			*filters,
			group_by="customer",
		)
		persons = customer_sales_persons([row.customer for row in orders])
		return [
			{
				"name": row.customer,
				"label": row.customer_name or row.customer,
				"sales_person": persons.get(row.customer),
				"date": str(row.last_order),
				"doctype": "Customer",
			}
			for row in orders
			if self._covers(persons.get(row.customer))
		]

	def _covers(self, person: str | None) -> bool:
		if self.sales_persons is None:
			return True
		return person in self.sales_persons

	def potential(self) -> list[dict]:
		"""CRM Organizations with an open deal whose customer has no submitted Sales Order."""
		return PotentialCustomers(self.filters, self.scope).rows()


class PotentialCustomers(DealQuery):
	def rows(self) -> list[dict]:
		group = ["organization", *self.owner_group()]
		deals = self.get_list(
			[*self.fields(group), "max(creation) as last_deal"],
			self._open_stage(),
			["organization", "is", "set"],
			group_by=self.group_by(group),
		)
		latest = {}
		for row in deals:
			if row.organization not in latest or row.last_deal > latest[row.organization].last_deal:
				latest[row.organization] = row
		ordering = self._ordering(list(latest))
		return [
			{
				"name": org,
				"label": org,
				"sales_person": self.sales_person(row),
				"date": str(row.last_deal.date()),
				"doctype": "CRM Organization",
			}
			for org, row in latest.items()
			if org not in ordering
		]

	def kgs(self, organizations: list[str]) -> dict:
		rows = self.line_kgs(["organization"], self._open_stage(), ["organization", "in", organizations])
		return {row["organization"]: row["kgs"] for row in rows}

	def _open_stage(self) -> list:
		return ["status", "in", self.stages.open]

	def _ordering(self, organizations: list[str]) -> set[str]:
		"""Organizations whose customer already has a submitted Sales Order.

		The customer is the one linked on any deal of the organization, else the one linked
		on the organization, else the customer that carries the organization's name (CRM
		names the customer it creates after the organization).
		"""
		if not organizations:
			return set()
		customers_of = {}
		for doctype, field in (("CRM Organization", "name"), ("CRM Deal", "organization")):
			for org, customer in self._linked(doctype, field, organizations):
				customers_of.setdefault(org, set()).add(customer)
		unlinked = [org for org in organizations if org not in customers_of]
		for org, customer in self._named_like(unlinked):
			customers_of.setdefault(org, set()).add(customer)
		if not customers_of:
			return set()
		customers = sorted(set().union(*customers_of.values()))
		ordered = {
			row.customer
			for row in submitted_orders(["customer"], ["customer", "in", customers], group_by="customer")
		}
		return {org for org, customers in customers_of.items() if customers & ordered}

	def _named_like(self, organizations: list[str]) -> list[tuple]:
		"""(organization, customer) pairs for customers that carry an organization's name.

		Looked up in Customer, not in the orders: its names are indexed, the orders' are not.
		"""
		if not organizations:
			return []
		rows = frappe.get_all(
			"Customer",
			or_filters=[["name", "in", organizations], ["customer_name", "in", organizations]],
			fields=["name", "customer_name"],
		)
		wanted = set(organizations)
		pairs = []
		for row in rows:
			for org in {row.name, row.customer_name} & wanted:
				pairs.append((org, row.name))
		return pairs

	def _linked(self, doctype: str, organization_field: str, organizations: list[str]) -> list[tuple]:
		"""(organization, customer) pairs from the Customer field of the organizations or of their deals.

		Read without the user's permissions, and for every deal of the organization, open or
		not, whoever owns it: the link only says which customer an organization is. The
		organizations themselves came from deals read with the user's permissions.
		"""
		if not frappe.get_meta(doctype).has_field("custom_customer"):
			return []
		return frappe.get_all(
			doctype,
			filters={organization_field: ["in", organizations], "custom_customer": ["is", "set"]},
			fields=[organization_field, "custom_customer"],
			as_list=True,
		)
