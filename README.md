<div align="center">

<h1>Pranera CRM</h1>

**Pranera's additions to Frappe CRM: Deal Dashboard, reports and the lead conversion backend**

</div>

## Pranera CRM

Pranera CRM adds these parts to Frappe CRM. Nothing under `apps/crm` is changed.

-   **Deal Dashboard:** a CRM page at `/crm/deal-dashboard`. See [docs/deal-dashboard.md](docs/deal-dashboard.md).
-   **Reports:** pinned reports as CRM pages at `/crm/pinned-reports`. See
    [docs/crm-sidebar-reports.md](docs/crm-sidebar-reports.md).
-   **Lead conversion backend:** the API that Sales One's convert wizard uses. It converts a Lead into a Deal
    with CRM's own `convert_to_deal`. Then it makes the matching ERPNext **Customer**, **Address** and
    **Contact**. An admin sets the questions that choose the Customer's link fields in **Customer Wizard
    Mapping**.
-   **Lead and deal rules:** the customer's Sales Person on a lead or a deal,
    lost reasons, and the lead's contact under its organization.
-   **WhatsApp jobs:** a message to the owner of an idle lead or deal, and the conversion report PDF.

In CRM, **Convert to Deal** on a Lead opens CRM's own dialog. The Convert to Deal wizard that this app showed
in CRM until December 2026 is removed. An old `/deal_wizard/<lead>` link opens the lead in CRM.

### Requirements

-   Frappe 15, [Frappe CRM](https://github.com/frappe/crm) and ERPNext
-   [India Compliance](https://github.com/resilient-tech/india-compliance) for the GST questions
-   A default outgoing **Email Account** for email verification

Tested against Frappe 15.121 and Frappe CRM 1.84.

## Installation

```bash
cd $PATH_TO_YOUR_BENCH
bench get-app india_compliance https://github.com/resilient-tech/india-compliance --branch version-15
bench get-app https://github.com/rs-rethik/Pranera-CRM --branch develop
bench --site your.site install-app india_compliance
bench --site your.site install-app pranera_crm
bench --site your.site migrate
bench restart
```

The Vue build is committed, so no frontend build is needed to run the app.

## Configuration

| Where | What |
| --- | --- |
| **Desk → ERPNext CRM Settings** (`/app/erpnext-crm-settings`, or CRM Settings → ERPNext) → **Enabled** | Turns on the ERPNext Customer setup of a converted lead. |
| **Customer Wizard Mapping** | The questions, answers and the field values they set. Editable by System Manager only; edits survive `bench migrate`. |
| **Email Account** | A default outgoing account, needed to send verification codes. |

In the form, the target doctype is limited to Customer, Address, Contact and CRM Lead, the target fieldname is picked from that doctype's fields, and override roles are a multiselect.

A Customer Wizard Mapping row defines a question, its answers (each with the value it writes), the target
field, optional branching (`depends_on_question`), an optional secondary target, mandatory/fallback rules, and
which roles may override the result. Fixed questions list curated answers; Dynamic
questions list live records from another doctype. Mapped Link and Select values are validated when saved.

## Development

```bash
cd apps/pranera_crm/frontend
yarn install
yarn dev        # Vite dev server on :8082 (needs developer_mode on the site)
yarn build      # builds into pranera_crm/public/frontend and www/deal_wizard.html
yarn lint && yarn test
```

Rebuild and commit the output after frontend changes.

```bash
bench --site your.site run-tests --app pranera_crm
```

This app uses `pre-commit` for formatting and linting (ruff, prettier, eslint):

```bash
cd apps/pranera_crm
pre-commit install
```

### Layout

-   `pranera_crm/api.py`: conversion context, candidate search, `convert`, `setup_customer_for_deal`
-   `pranera_crm/customer_wizard.py`: question resolution engine
-   `pranera_crm/erpnext_customer.py`: Customer, Address and Contact creation; GSTIN lookup
-   `pranera_crm/email_verification.py`: email one-time codes
-   `pranera_crm/setup.py`, `pranera_crm/data/`: install and migrate seeding
-   `pranera_crm/deal_dashboard/`: the Deal Dashboard numbers
-   `pranera_crm/public/js/crm_shell/`: the pages inside CRM
-   `frontend/`: Vue 3 + frappe-ui + Vite app for the Deal Dashboard and the Reports

## Known Limitations

-   UI strings are English only.
-   One Customer, one Address and one Contact per conversion.

## Contributing

This app uses `pre-commit` for code formatting and linting. Please [install pre-commit](https://pre-commit.com/#installation) and enable it for this repository before committing.

## License

MIT
