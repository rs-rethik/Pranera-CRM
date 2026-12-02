"""A lead or deal for an existing customer gets that customer's Sales Person.

The customer of a record:

- CRM Deal: its Customer field (custom_customer), else the Customer behind its Organization;
- CRM Lead: the Customer behind its Organization.

The Customer behind an organization is the CRM Organization's Customer link, else a Customer of that
name. The record's Sales Person field is filled with the first Sales Person of the customer's Sales
Team when the record is created and when its customer fields change. A Sales Person the user picked in
the same save is kept.
"""

import frappe

from pranera_crm.lead_contact import ORGANIZATION, customer_of

FIELD = "custom_sales_person"
CUSTOMER_FIELD = "custom_customer"


def set_sales_person(doc, method=None):
	"""CRM Lead and CRM Deal validate."""
	if not doc.meta.has_field(FIELD):
		return
	sources = [field for field in (CUSTOMER_FIELD, "organization") if doc.meta.has_field(field)]
	if not doc.is_new() and not any(doc.has_value_changed(field) for field in sources):
		return
	if doc.get(FIELD) and (doc.is_new() or doc.has_value_changed(FIELD)):
		return
	sales_person = _sales_person(_customer(doc))
	if sales_person:
		doc.set(FIELD, sales_person)


def _customer(doc) -> str | None:
	if doc.meta.has_field(CUSTOMER_FIELD) and doc.get(CUSTOMER_FIELD):
		return doc.get(CUSTOMER_FIELD)
	organization = doc.get("organization")
	if not organization:
		return None
	return customer_of(organization, frappe.db.exists(ORGANIZATION, organization))


def _sales_person(customer: str | None) -> str | None:
	"""The first Sales Person in the customer's Sales Team."""
	if not customer:
		return None
	# read for the system: the record's user may not have read access to Customer
	team = frappe.get_all(
		"Sales Team",
		filters={"parenttype": "Customer", "parent": customer, "sales_person": ["is", "set"]},
		pluck="sales_person",
		order_by="idx asc",
		limit=1,
	)
	return team[0] if team else None
