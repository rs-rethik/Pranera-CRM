"""A lead for an existing customer gets that customer's Sales Person.

When a CRM Lead's Organization names an existing Customer (through the CRM Organization's Customer
link, else a Customer of that name), the lead's Sales Person field is filled with the first Sales
Person of the customer's Sales Team. It is filled when the lead is created and when its Organization
changes. A Sales Person the user picked in the same save is kept.
"""

import frappe

from pranera_crm.lead_contact import ORGANIZATION, customer_of

FIELD = "custom_sales_person"


def set_sales_person(doc, method=None):
	"""CRM Lead validate."""
	if not (doc.meta.has_field(FIELD) and doc.get("organization")):
		return
	if not doc.is_new() and not doc.has_value_changed("organization"):
		return
	if doc.get(FIELD) and (doc.is_new() or doc.has_value_changed(FIELD)):
		return
	sales_person = customer_sales_person(doc.organization)
	if sales_person:
		doc.set(FIELD, sales_person)


def customer_sales_person(organization_name: str) -> str | None:
	"""The first Sales Person in the Sales Team of the Customer behind an organization name."""
	customer = customer_of(organization_name, frappe.db.exists(ORGANIZATION, organization_name))
	if not customer:
		return None
	# read for the system: the lead's user may not have read access to Customer
	team = frappe.get_all(
		"Sales Team",
		filters={"parenttype": "Customer", "parent": customer, "sales_person": ["is", "set"]},
		pluck="sales_person",
		order_by="idx asc",
		limit=1,
	)
	return team[0] if team else None
