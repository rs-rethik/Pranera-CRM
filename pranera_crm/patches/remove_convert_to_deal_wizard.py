"""Remove what the CRM-side Convert to Deal wizard left on the site.

- The CRM Form Script that hid CRM's Convert to Deal button on the Lead page and opened the wizard.
  Without it, CRM's own button and dialog are back.
- The "Enable Convert to Deal Wizard" switch in FCRM Settings: its Custom Field, its stored value and
  the marker that recorded its default.

The conversion backend that Sales One uses stays (api.convert and the Customer Wizard Mapping).
"""

import frappe

FORM_SCRIPT = "Pranera Convert Wizard"
SETTINGS = "FCRM Settings"
SWITCH_FIELD = "enable_convert_to_deal_wizard"
DEFAULT_MARKER = "pranera_crm_wizard_default_applied"


def execute():
	frappe.delete_doc_if_exists("CRM Form Script", FORM_SCRIPT)
	frappe.delete_doc_if_exists("Custom Field", f"{SETTINGS}-{SWITCH_FIELD}")
	singles = frappe.qb.DocType("Singles")
	frappe.qb.from_(singles).delete().where(
		(singles.doctype == SETTINGS) & (singles.field == SWITCH_FIELD)
	).run()
	frappe.defaults.clear_default(key=DEFAULT_MARKER, parent="__default")
	frappe.clear_cache(doctype=SETTINGS)
