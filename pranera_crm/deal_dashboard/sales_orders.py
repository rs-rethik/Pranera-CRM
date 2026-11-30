from functools import cached_property

import frappe

from pranera_crm.deal_dashboard.buckets import Buckets
from pranera_crm.deal_dashboard.erpnext_data import (
	SALES_ORDER,
	order_kgs,
	order_sales_persons,
	qualified,
	submitted_orders,
)
from pranera_crm.deal_dashboard.filters import DashboardFilters, territory_with_children
from pranera_crm.deal_dashboard.scope import SalesScope

FIELDS = ["name", "customer", "customer_name", "transaction_date", "base_net_total"]


class SalesOrderMetrics:
	"""Requirement 8: submitted Sales Orders made from deals, with their Sales Person."""

	def __init__(self, filters: DashboardFilters, scope: SalesScope):
		self.filters = filters
		self.sales_persons = scope.sales_persons(filters.sales_persons)

	def build(self) -> dict:
		orders = self.rows()
		trend = Buckets(self.filters.granularity, ("orders", "kgs", "value"))
		by_person = {}
		for order in orders:
			trend.add(order["date"], orders=1, kgs=order["kgs"], value=order["value"])
			person = by_person.setdefault(
				order["sales_person"],
				{"sales_person": order["sales_person"], "orders": 0, "kgs": 0.0, "value": 0.0},
			)
			person["orders"] += 1
			person["kgs"] += order["kgs"]
			person["value"] += order["value"]
		return {
			"unit": self.filters.granularity,
			"orders": len(orders),
			"kgs": sum(order["kgs"] for order in orders),
			"value": sum(order["value"] for order in orders),
			"trend": trend.rows(self.filters.from_date, self.filters.to_date),
			"by_sales_person": sorted(by_person.values(), key=lambda row: row["value"], reverse=True),
		}

	def rows(self) -> list[dict]:
		if self.sales_persons == ():
			return []
		headers = self._from_deal_field() | self._from_deal_quotations()
		persons = order_sales_persons(list(headers))
		# an order belongs to the first Sales Person of its Sales Team, in the scope as in the table
		names = [name for name in headers if self._covers(persons.get(name))]
		if not names:
			return []
		kgs = order_kgs("name", ["name", "in", names])
		orders = [
			{
				"name": name,
				"label": headers[name].customer_name or headers[name].customer,
				"date": headers[name].transaction_date,
				"value": headers[name].base_net_total or 0.0,
				"kgs": kgs.get(name, 0.0),
				"sales_person": persons.get(name),
				"deal": headers[name].get("deal"),
				"doctype": SALES_ORDER,
			}
			for name in names
		]
		return sorted(orders, key=lambda order: order["date"], reverse=True)

	def _covers(self, person: str | None) -> bool:
		return self.sales_persons is None or person in self.sales_persons

	@cached_property
	def territory_deals(self) -> list[str] | None:
		"""The deals of the Territory filter, which an order has through its deal; None without the filter.

		Read without the user's permissions: it only says which deals are in a territory.
		The orders themselves are read with them.
		"""
		if not self.filters.territory:
			return None
		territories = territory_with_children(self.filters.territory)
		return frappe.get_all("CRM Deal", filters={"territory": ["in", territories]}, pluck="name")

	def _filters(self) -> list:
		filters = [["transaction_date", "between", self.filters.date_range]]
		if self.sales_persons:
			filters.append(["Sales Team", "sales_person", "in", list(self.sales_persons)])
		return qualified(filters)

	def _from_deal_field(self) -> dict:
		if not frappe.get_meta(SALES_ORDER).has_field("custom_crm_deal"):
			return {}
		of_deal = [SALES_ORDER, "custom_crm_deal", "is", "set"]
		deals = self.territory_deals
		if deals is not None:
			of_deal = [SALES_ORDER, "custom_crm_deal", "in", deals or [""]]
		rows = submitted_orders(
			[
				*(f"`tabSales Order`.{field} as {field}" for field in FIELDS),
				"`tabSales Order`.custom_crm_deal as deal",
			],
			*self._filters(),
			of_deal,
			group_by="`tabSales Order`.name",
		)
		return {row.name: row for row in rows}

	def _from_deal_quotations(self) -> dict:
		"""Orders made from a Quotation that CRM made from a deal (Quotation.crm_deal)."""
		if not frappe.get_meta("Quotation").has_field("crm_deal"):
			return {}
		of_deal = ["crm_deal", "is", "set"]
		deals = self.territory_deals
		if deals is not None:
			of_deal = ["crm_deal", "in", deals or [""]]
		quotations = dict(
			frappe.get_list(
				"Quotation",
				fields=["name", "crm_deal"],
				filters=[["docstatus", "=", 1], of_deal],
				as_list=True,
				limit_page_length=0,
			)
		)
		if not quotations:
			return {}
		rows = submitted_orders(
			[
				*(f"`tabSales Order`.{field} as {field}" for field in FIELDS),
				"`tabSales Order Item`.prevdoc_docname as quotation",
			],
			*self._filters(),
			["Sales Order Item", "prevdoc_docname", "in", list(quotations)],
			# get_list refuses MAX() on a joined table's column: one row per order and quotation
			group_by="`tabSales Order`.name, `tabSales Order Item`.prevdoc_docname",
		)
		for row in rows:
			row.deal = quotations.get(row.quotation)
		return {row.name: row for row in rows}
