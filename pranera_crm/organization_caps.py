"""Organization names are in capitals.

A CRM Organization gets its name from organization_name, so the name is put in capitals before the
record is named, and again when it is renamed. A lead's Organization is text that becomes the
organization when the lead is converted, so it is put in capitals too. This covers every way an
organization is made: CRM's forms, lead conversion, the Convert to Deal wizard and Pranera Connect.
"""

ORGANIZATION_FIELD = "organization_name"


def organization_before_insert(doc, method=None):
	"""CRM Organization before_insert: runs before the record takes its name from the field."""
	_upper(doc, ORGANIZATION_FIELD)


def organization_validate(doc, method=None):
	"""CRM Organization validate: an edit of the field without a rename."""
	_upper(doc, ORGANIZATION_FIELD)


def organization_before_rename(doc, method=None, old=None, new=None, merge=False):
	"""CRM Organization before_rename: CRM's page renames the record when its name is edited."""
	if new and new != new.upper():
		return {"new": new.upper()}


def lead_validate(doc, method=None):
	"""CRM Lead validate."""
	_upper(doc, "organization")


def _upper(doc, field: str):
	value = doc.get(field)
	if value and value != value.upper():
		doc.set(field, value.upper())
