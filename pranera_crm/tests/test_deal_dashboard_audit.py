"""Regression tests for the bugs the Deal Dashboard audit of 2026-11-29 found."""

from unittest.mock import patch

import frappe
from frappe.utils import add_days, add_months, get_first_day, get_last_day, getdate

from pranera_crm.deal_dashboard import api
from pranera_crm.deal_dashboard.buckets import Buckets
from pranera_crm.deal_dashboard.customers import CustomerMetrics
from pranera_crm.deal_dashboard.filters import DashboardFilters
from pranera_crm.deal_dashboard.rows import NO_SALES_PERSON, Rows
from pranera_crm.deal_dashboard.sales_orders import SalesOrderMetrics
from pranera_crm.deal_dashboard.scope import SalesScope
from pranera_crm.tests.test_deal_dashboard import (
	KG_ITEM,
	OTHER_PERSON,
	OTHER_REP,
	REP,
	REP_PERSON,
	TERRITORY,
	DealDashboardTestCase,
	ensure,
	make_customer,
	make_deal,
	make_order,
	make_org,
	set_delivered_on,
)

OTHER_TERRITORY = "ZZT Dashboard Other Region"


class TestDealDashboardAudit(DealDashboardTestCase):
	def rows(self, segment: str, user: str = "Administrator", **narrow) -> Rows:
		filters = narrow.pop("filters", None) or self.filters()
		return Rows(filters, SalesScope(user), segment, **narrow)

	def customers(self, **changes) -> CustomerMetrics:
		return CustomerMetrics(self.filters(sales_persons=[REP_PERSON], **changes), SalesScope())

	# ---- drill-down lists ----

	def test_a_sales_order_list_narrows_to_one_trend_bar_or_one_sales_person(self):
		"""Both used one `value`: a bar's date was read as a Sales Person, and a name as a date."""
		mine = make_order(
			make_customer("ZZT Mine", REP_PERSON), 10, self.today, deal=make_deal("Delivered", REP, []).name
		)
		before = add_days(self.today, -40)
		theirs = make_order(
			make_customer("ZZT Theirs", OTHER_PERSON),
			20,
			before,
			deal=make_deal("Delivered", OTHER_REP, []).name,
		)
		filters = self.filters(from_date=str(get_first_day(before)), granularity="month")

		this_month = self.rows("sales_orders", filters=filters, period=str(get_first_day(self.today))).page()
		of_other = self.rows("sales_orders", filters=filters, sales_person=OTHER_PERSON).page()

		self.assertEqual([row["name"] for row in this_month["rows"]], [mine.name])
		self.assertEqual([row["name"] for row in of_other["rows"]], [theirs.name])

	def test_a_deal_list_sorts_by_kgs_before_it_is_cut_into_pages(self):
		"""Kgs were added to the page after sorting, so the order was arbitrary."""
		for kgs in (5, 500, 50):
			make_deal("ZZT Requirement", REP, [(kgs, "Kgs", KG_ITEM)])

		largest = self.rows("pipeline").page("kgs", descending=True, page_length=1)
		smallest_first = self.rows("pipeline").page("kgs", descending=False)

		self.assertEqual([row["kgs"] for row in largest["rows"]], [500])
		self.assertEqual([row["kgs"] for row in smallest_first["rows"]], [5, 50, 500])

	def test_a_list_cannot_be_sorted_by_a_column_it_does_not_have(self):
		with self.assertRaisesRegex(frappe.ValidationError, "cannot be sorted by value"):
			self.rows("pipeline").page("value")
		with self.assertRaisesRegex(frappe.ValidationError, "no trend periods"):
			self.rows("pipeline", period=str(self.today))

	def test_every_list_holds_as_many_records_as_its_widget_says(self):
		moved = make_deal("ZZT Requirement", REP, [(10, "Kgs", KG_ITEM)])
		moved.status = "ZZT Quotation Sent"
		moved.save(ignore_permissions=True)
		make_deal("ZZT Requirement", OTHER_REP, [(20, "Kgs", KG_ITEM)])
		make_deal("On Hold", REP, [])
		make_deal("Lost", REP, [], lost_reason="ZZT Price")
		delivered = make_deal("Delivered", REP, [(30, "Kgs", KG_ITEM)])
		set_delivered_on(make_deal("Delivered", OTHER_REP, [(40, "Kgs", KG_ITEM)]), get_first_day(self.today))
		make_order(make_customer("ZZT Buyer", REP_PERSON), 30, self.today, deal=delivered.name)
		make_deal("ZZT Requirement", REP, [], organization=make_org("ZZT Prospect"))

		deals = self.deals()
		orders = SalesOrderMetrics(self.filters(), SalesScope()).build()
		customers = CustomerMetrics(self.filters(), SalesScope()).build()
		total = lambda segment, **narrow: self.rows(segment, **narrow).page(page_length=1)["total"]  # noqa: E731
		person = lambda row: row["sales_person"] or NO_SALES_PERSON  # noqa: E731

		self.assertEqual(total("pipeline"), deals["pipeline"]["deals"])
		for stage in deals["pipeline"]["by_stage"]:
			self.assertEqual(total("pipeline", stage=stage["status"]), stage["deals"], stage["status"])
		for row in deals["pipeline"]["by_sales_person"]:
			self.assertEqual(total("pipeline", sales_person=person(row)), row["deals"])
		self.assertEqual(total("delivered"), deals["delivered"]["comparison"]["current"]["deals"])
		for bar in deals["delivered"]["trend"]:
			self.assertEqual(total("delivered", period=bar["period"]), bar["deals"], bar["period"])
		for stage in deals["conversion"]["stages"]:
			self.assertEqual(total("conversion", stage=stage["stage"]), stage["reached"], stage["stage"])
		self.assertEqual(total("closed"), deals["conversion"]["won"] + deals["conversion"]["lost"])
		self.assertEqual(total("sales_orders"), orders["orders"])
		for bar in orders["trend"]:
			self.assertEqual(total("sales_orders", period=bar["period"]), bar["orders"], bar["period"])
		for row in orders["by_sales_person"]:
			self.assertEqual(total("sales_orders", sales_person=person(row)), row["orders"])
		for group in ("active", "new", "potential"):
			self.assertEqual(total(group), customers[group]["count"], group)
			for row in customers["by_sales_person"]:
				self.assertEqual(total(group, sales_person=person(row)), row[group], (group, row))

	# ---- Kgs and customers ----

	def test_active_customers_are_counted_as_of_today_while_the_period_still_runs(self):
		"""The 180 days ended at the period end: 'This year' in June dropped spring's customers."""
		old = make_customer("ZZT Spring Buyer", REP_PERSON)
		make_order(old, 10, add_days(self.today, -170))

		metrics = self.customers(to_date=str(add_days(self.today, 60)))

		self.assertEqual(str(metrics.active_until), str(self.today))
		self.assertIn(old, [row["name"] for row in metrics.active()])
		ended = self.customers(
			from_date=str(add_days(self.today, -400)), to_date=str(add_days(self.today, -200))
		)
		self.assertEqual(str(ended.active_until), str(add_days(self.today, -200)))

	def test_an_organization_whose_customer_orders_is_not_potential(self):
		"""Only the latest deal's own customer link counted; the customer of the same name never did."""
		buyer = make_customer("ZZT Buyer", REP_PERSON)
		make_order(buyer, 10, self.today)
		# linked on an older deal of another owner
		make_deal(
			"ZZT Requirement", OTHER_REP, [], organization=make_org("ZZT Linked Org"), custom_customer=buyer
		)
		make_deal("ZZT Requirement", REP, [], organization="ZZT Linked Org")
		# no link at all, but a customer of the organization's name that orders
		make_order(make_customer("ZZT Named Org", REP_PERSON), 10, self.today)
		make_deal("ZZT Requirement", REP, [], organization=make_org("ZZT Named Org"))
		make_deal("ZZT Requirement", REP, [], organization=make_org("ZZT Real Prospect"))

		potential = [row["name"] for row in self.customers().potential()]

		self.assertEqual(potential, ["ZZT Real Prospect"])

	def test_an_order_belongs_to_the_first_sales_person_of_its_team(self):
		"""The scope matched any row of the Sales Team, the table showed the first one."""
		customer = make_customer("ZZT Shared Buyer", OTHER_PERSON)
		deal = make_deal("Delivered", OTHER_REP, [])
		make_order(customer, 10, self.today, deal=deal.name, team=[OTHER_PERSON, REP_PERSON])

		of_rep = SalesOrderMetrics(self.filters(sales_persons=[REP_PERSON]), SalesScope()).build()
		of_other = SalesOrderMetrics(self.filters(sales_persons=[OTHER_PERSON]), SalesScope()).build()

		self.assertEqual((of_rep["orders"], of_other["orders"]), (0, 1))

	# ---- filters ----

	def test_the_territory_filter_reaches_sales_orders_through_their_deal(self):
		ensure("CRM Territory", OTHER_TERRITORY, territory_name=OTHER_TERRITORY)
		customer = make_customer("ZZT Buyer", REP_PERSON)
		here = make_order(customer, 10, self.today, deal=make_deal("Delivered", REP, []).name)
		elsewhere = make_deal("Delivered", REP, [], territory=OTHER_TERRITORY)
		make_order(customer, 99, self.today, deal=elsewhere.name)

		rows = SalesOrderMetrics(self.filters(sales_persons=[REP_PERSON]), SalesScope()).rows()

		self.assertEqual([row["name"] for row in rows], [here.name])

	def test_a_range_with_more_bars_than_a_chart_can_show_is_refused(self):
		with self.assertRaisesRegex(frappe.ValidationError, "too long to show by day"):
			DashboardFilters.build("2000-01-01", "2026-12-31", "day")
		self.assertEqual(DashboardFilters.build("2000-01-01", "2026-12-31", "month").granularity, "month")
		self.assertEqual(DashboardFilters.build("2026-01-01", "2026-12-31", "day").granularity, "day")

	# ---- dates ----

	def test_the_delivered_day_is_read_in_site_time_not_from_the_servers_clock(self):
		"""CRM writes the log's from_date with the server clock: on a UTC server, 01:30 in India is 'yesterday'."""
		deal = make_deal("ZZT Awaiting PO", REP, [(70, "Kgs", KG_ITEM)])
		deal.status = "Delivered"
		deal.save(ignore_permissions=True)
		yesterday = add_days(self.today, -1)
		row = deal.reload().status_change_log[-1]
		frappe.db.set_value(
			"CRM Status Change Log",
			row.name,
			{"from_date": f"{yesterday} 20:00:00", "creation": f"{self.today} 01:30:00"},
			update_modified=False,
		)

		trend = self.deals(from_date=str(yesterday), to_date=str(self.today), granularity="day")["delivered"][
			"trend"
		]

		self.assertEqual(
			{bar["period"]: bar["kgs"] for bar in trend}, {str(yesterday): 0, str(self.today): 70}
		)

	def test_a_week_starts_on_the_day_system_settings_names(self):
		"""Weeks always started on Monday; the site's date pickers start them on Sunday."""
		wednesday = getdate("2026-11-25")
		with patch("frappe.utils.data.get_first_day_of_the_week", return_value="Sunday"):
			self.assertEqual(str(Buckets("week", ()).start(wednesday)), "2026-11-22")
		with patch("frappe.utils.data.get_first_day_of_the_week", return_value="Monday"):
			self.assertEqual(str(Buckets("week", ()).start(wednesday)), "2026-11-23")

	def test_the_period_before_has_the_same_length_and_last_year_the_same_dates(self):
		leap_february = DashboardFilters.build("2028-02-01", "2028-02-29")
		self.assertEqual(_range(leap_february.previous()), ("2028-01-03", "2028-01-31"))
		self.assertEqual(_range(leap_february.last_year()), ("2027-02-01", "2027-02-28"))
		leap_year = DashboardFilters.build("2028-01-01", "2028-12-31", "month")
		self.assertEqual(_range(leap_year.previous()), ("2026-12-31", "2027-12-31"))  # 366 days, as 2028 has
		march = DashboardFilters.build("2026-03-01", "2026-03-31")
		self.assertEqual(_range(march.previous()), ("2026-01-29", "2026-02-28"))
		self.assertEqual(_range(march.last_year()), ("2025-03-01", "2025-03-31"))
		one_day = DashboardFilters.build("2026-03-01", "2026-03-01")
		self.assertEqual(_range(one_day.previous()), ("2026-02-28", "2026-02-28"))

	# ---- empty data and the cache ----

	def test_no_data_gives_zeros_and_no_ratio_not_an_error(self):
		ensure("CRM Territory", OTHER_TERRITORY, territory_name=OTHER_TERRITORY)
		filters = self.filters(territory=OTHER_TERRITORY, sales_persons=[REP_PERSON])

		deals = self.deals(territory=OTHER_TERRITORY)
		orders = SalesOrderMetrics(filters, SalesScope()).build()

		self.assertEqual((deals["pipeline"]["kgs"], deals["pipeline"]["deals"]), (0, 0))
		self.assertIsNone(deals["conversion"]["win_rate"])
		self.assertTrue(all(stage["next_rate"] is None for stage in deals["conversion"]["stages"]))
		self.assertEqual(deals["delivered"]["comparison"]["vs_previous"], {"kg": 0, "pct": None})
		self.assertTrue(all(bar["kgs"] == 0 for bar in deals["delivered"]["trend"]))
		self.assertEqual(
			(orders["orders"], orders["kgs"], orders["value"], orders["by_sales_person"]), (0, 0, 0, [])
		)
		self.assertEqual(self.rows("pipeline", filters=filters).page(), {"rows": [], "total": 0})

	def test_refresh_reads_again_for_that_user_and_leaves_the_others_cache(self):
		"""The Refresh button got the cached answer back for up to a minute."""
		args = {
			"section": "deals",
			"from_date": str(get_first_day(self.today)),
			"to_date": str(get_last_day(self.today)),
			"territory": TERRITORY,
		}
		api._set_new_cache_version()  # Redis outlives the rollback of an earlier run
		self.assertEqual(api.get_section(**args)["pipeline"]["deals"], 0)
		make_deal("ZZT Requirement", REP, [])
		others = api._cache_version(REP)

		self.assertEqual(api.get_section(**args)["pipeline"]["deals"], 0)  # the cached answer
		self.assertEqual(api.get_section(**args, refresh=1)["pipeline"]["deals"], 1)
		self.assertEqual(api._cache_version(REP), others)


def _range(filters: DashboardFilters) -> tuple[str, str]:
	return str(filters.from_date), str(filters.to_date)
