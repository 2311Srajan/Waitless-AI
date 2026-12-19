import re

import pytest

from pages.app import AccuracyPage, ExplorePage, PlacePage, StaffPage, TokenPage

LAB = "lab-indore"  # open 7 am to 8 pm, so it is open whenever the demo clock runs


@pytest.fixture
def page(driver, base_url):
    return lambda cls: cls(driver, base_url)


# ---- Explore ----

def test_home_lists_every_place(page):
    home = page(ExplorePage).open()
    assert len(home.place_names()) == 10
    assert home.count_label() == "10 places"


def test_places_are_sorted_by_shortest_wait(page):
    waits = page(ExplorePage).open().waits()
    assert len(waits) >= 2 and waits == sorted(waits)


@pytest.mark.parametrize("query, expected", [
    ("aiims", {"AIIMS Bhopal"}),
    ("REWA", {"District Hospital"}),
    ("passport", {"Passport Seva Kendra"}),
])
def test_search_finds_a_place(page, query, expected):
    home = page(ExplorePage).open()
    home.search(query)
    assert set(home.place_names()) == expected


def test_search_without_a_match_shows_no_places(page):
    home = page(ExplorePage).open()
    home.search("zzzz")
    assert home.place_names() == [] and home.count_label() == "0 places"


@pytest.mark.parametrize("category, count", [("hospital", 4), ("government", 3), ("bank", 1), ("lab", 1), ("transport", 1)])
def test_category_filter(page, category, count):
    home = page(ExplorePage).open()
    home.choose_category(category)
    assert len(home.place_names()) == count


# ---- Place and prediction ----

def test_card_opens_the_matching_place(page):
    page(ExplorePage).open().open_place("aiims-bhopal")
    assert page(PlacePage).name() == "AIIMS Bhopal"


def test_unknown_place_shows_a_message(page):
    place = page(PlacePage).open("place/does-not-exist")
    assert "Place not found" in place.text("main")


def test_arrival_time_changes_the_forecast(page):
    place = page(PlacePage).open_for(LAB)
    assert place.wait_heading() == "ESTIMATED WAIT NOW"
    place.choose_arrival(30)
    assert place.wait_heading() == "ESTIMATED WAIT IF YOU ARRIVE IN 30 MIN"


# ---- Virtual token ----

def test_take_and_leave_a_token(page):
    page(PlacePage).open_for(LAB).take_token()
    token = page(TokenPage)
    assert re.fullmatch(r"W-\d{3}", token.number())
    token.leave()
    assert token.open().is_empty()


def test_token_survives_a_reload(page, driver):
    page(PlacePage).open_for(LAB).take_token()
    token = page(TokenPage)
    number = token.number()
    driver.refresh()
    assert token.number() == number


# ---- Staff console ----

def test_staff_update_reaches_the_public_page(page):
    staff = page(StaffPage).open()
    staff.update_queue(LAB, 80)
    staff.wait_for_toast("Live update pushed for City Diagnostic Lab")
    place = page(PlacePage).open_for(LAB)
    assert 75 <= place.people_waiting() <= 85  # the simulation keeps moving
    assert "Staff update" in place.text(".detail-head")


def test_recorded_visit_is_added_to_accuracy(page):
    accuracy = page(AccuracyPage).open()
    before = accuracy.visits_checked()
    staff = page(StaffPage).open()
    staff.add_visit(predicted=20, actual=25)
    staff.wait_for_toast("Observation added")
    assert accuracy.open().visits_checked() == before + 1


def test_visit_without_actual_wait_is_rejected(page):
    staff = page(StaffPage).open()
    staff.add_visit(predicted=20, actual=None)
    staff.wait_for_toast("Enter the actual wait")
    assert page(AccuracyPage).open().visits_checked() == 60
