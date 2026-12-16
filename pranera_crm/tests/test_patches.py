import frappe
from frappe.custom.doctype.custom_field.custom_field import create_custom_field
from frappe.tests.utils import FrappeTestCase

from pranera_crm.patches import remove_convert_to_deal_wizard as wizard_patch
from pranera_crm.patches.convert_override_roles_to_multiselect import roles_from_text


class TestOverrideRolesPatch(FrappeTestCase):
	def test_text_becomes_a_clean_ordered_role_list(self):
		self.assertEqual(
			roles_from_text("  System Manager \n\n Sales Manager \nSystem Manager"),
			["System Manager", "Sales Manager"],
		)

	def test_blank_means_no_roles(self):
		self.assertEqual(roles_from_text(None), [])
		self.assertEqual(roles_from_text(" \n "), [])


class TestRemoveConvertToDealWizardPatch(FrappeTestCase):
	def setUp(self):
		frappe.set_user("Administrator")
		if not frappe.db.exists("CRM Form Script", wizard_patch.FORM_SCRIPT):
			frappe.get_doc(
				{
					"doctype": "CRM Form Script",
					"name": wizard_patch.FORM_SCRIPT,
					"dt": "CRM Lead",
					"view": "Form",
					"script": "function setupForm() { return {} }",
				}
			).insert()
		create_custom_field(
			wizard_patch.SETTINGS,
			{"fieldname": wizard_patch.SWITCH_FIELD, "label": "Enable", "fieldtype": "Check"},
		)
		frappe.db.set_single_value(wizard_patch.SETTINGS, wizard_patch.SWITCH_FIELD, 1)
		frappe.db.set_default(wizard_patch.DEFAULT_MARKER, "1")

	def tearDown(self):
		frappe.db.rollback()

	def test_removes_the_form_script_and_the_switch(self):
		wizard_patch.execute()

		self.assertFalse(frappe.db.exists("CRM Form Script", wizard_patch.FORM_SCRIPT))
		self.assertFalse(
			frappe.db.exists("Custom Field", f"{wizard_patch.SETTINGS}-{wizard_patch.SWITCH_FIELD}")
		)
		self.assertFalse(frappe.get_meta(wizard_patch.SETTINGS).has_field(wizard_patch.SWITCH_FIELD))
		singles = frappe.qb.DocType("Singles")
		stored = (
			frappe.qb.from_(singles)
			.select(singles.value)
			.where((singles.doctype == wizard_patch.SETTINGS) & (singles.field == wizard_patch.SWITCH_FIELD))
		).run()
		self.assertFalse(stored)
		self.assertFalse(frappe.db.get_default(wizard_patch.DEFAULT_MARKER))

	def test_runs_twice(self):
		wizard_patch.execute()
		wizard_patch.execute()
		self.assertFalse(frappe.db.exists("CRM Form Script", wizard_patch.FORM_SCRIPT))
