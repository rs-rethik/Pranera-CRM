"""Overrides CRM's /crm page (this app is installed after crm, so Frappe picks
this template first) only to load the scripts that put Pranera's pages in CRM's shell.

Everything else - permission checks, boot data, the page itself - is CRM's own:
crm.html includes crm/www/crm.html unchanged. Nothing in the crm app is modified.
"""

from crm.www import crm
from frappe.utils import get_build_version

no_cache = 1

# Loaded in this order after CRM's own scripts. crm_shell/ adds the Deal Dashboard and the
# Reports as pages of CRM (see crm_shell/core.js); crm_phone_ext adds the country-code picker.
SCRIPTS = (
	"crm_shell/core",
	"crm_shell/host",
	"crm_shell/bridges",
	"crm_shell/dialogs",
	"crm_shell/tooltip",
	"crm_shell/sidebar",
	"crm_shell/reports",
	"crm_shell/start",
	"crm_phone_ext",
)


def get_context():
	context = crm.get_context()
	context.pranera_scripts = SCRIPTS
	# cache-buster for the scripts; not a boot key, so it never reaches window.*
	context.pranera_build_version = get_build_version()
	return context
