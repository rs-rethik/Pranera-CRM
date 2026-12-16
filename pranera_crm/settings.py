"""CRM Settings integration: the ERPNext link switch and the site properties the SPA follows."""

import frappe
from frappe.utils import cint

SETTINGS = "FCRM Settings"
ERPNEXT_SETTINGS = "ERPNext CRM Settings"


def is_erpnext_customer_enabled() -> bool:
	"""Is CRM's own ERPNext bridge ("ERPNext CRM Settings" > Enabled) on?

	Gates setting up the ERPNext Customer of a converted lead. It reuses the toggle
	CRM itself ships, so there is no switch of our own.
	"""
	if not frappe.db.exists("DocType", ERPNEXT_SETTINGS):
		return False
	return bool(cint(frappe.db.get_single_value(ERPNEXT_SETTINGS, "enabled")))


def get_site_properties() -> dict:
	"""What CRM itself follows: language, time zone, System Settings formats, currency, branding."""
	from frappe.utils import get_system_timezone
	from frappe.utils.jinja_globals import is_rtl

	system = frappe.get_system_settings
	currency = frappe.db.get_single_value(SETTINGS, "currency") or frappe.db.get_default("currency")

	return {
		"lang": frappe.local.lang,
		"rtl": bool(is_rtl()),
		"timezone": {
			"system": get_system_timezone(),
			"user": frappe.db.get_value("User", frappe.session.user, "time_zone") or get_system_timezone(),
		},
		"date_format": system("date_format") or "yyyy-mm-dd",
		"time_format": system("time_format") or "HH:mm:ss",
		"number_format": system("number_format") or "#,###.##",
		"float_precision": cint(system("float_precision")) or 3,
		"currency_precision": cint(system("currency_precision")) or 2,
		# unset means Sunday to Frappe (frappe.utils.get_first_day_of_the_week), so it does here too
		"first_day_of_the_week": system("first_day_of_the_week") or "Sunday",
		"currency": currency,
		"currency_symbol": (frappe.db.get_value("Currency", currency, "symbol") if currency else None)
		or currency,
		"brand": {
			"name": frappe.db.get_single_value(SETTINGS, "brand_name") or None,
			"logo": frappe.db.get_single_value(SETTINGS, "brand_logo") or None,
			"favicon": frappe.db.get_single_value(SETTINGS, "favicon") or None,
		},
	}
