from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import Select

from .base import Page


class ExplorePage(Page):
    def search(self, text):
        self.visible("#q").send_keys(text)

    def choose_category(self, key):
        self.click(f'[data-act="cat"][data-v="{key}"]')

    def place_names(self):
        return self.all_text(".place h3")

    def count_label(self):
        return self.text(".list-head span")

    def waits(self):
        return [int(w) for w in self.all_text(".place-wait:not(.closed) b")]

    def open_place(self, place_id):
        self.click(f'a.place[href="#/place/{place_id}"]')


class PlacePage(Page):
    def open_for(self, place_id):
        return self.open(f"place/{place_id}")

    def name(self):
        return self.text(".detail-head h1")

    def people_waiting(self):
        return int(self.text("#liveQ"))

    def wait_heading(self):
        return self.text("#waitPanel .eyebrow")

    def choose_arrival(self, minutes):
        self.click(f'[data-act="travel"][data-v="{minutes}"]')

    def take_token(self):
        self.click('[data-act="join"]')


class TokenPage(Page):
    route = "token"

    def number(self):
        return self.text(".token-no")

    def leave(self):
        self.click('[data-act="cancel"]')

    def is_empty(self):
        return "No active token" in self.text("main")


class StaffPage(Page):
    route = "staff"

    def update_queue(self, place_id, people):
        Select(self.visible("#sLoc")).select_by_value(place_id)
        self.type("#sQ", str(people))
        self.click('[data-act="staffSave"]')

    def add_visit(self, predicted, actual):
        self.type("#oP", str(predicted))
        if actual is not None:
            self.type("#oA", str(actual))
        self.click('[data-act="obsSave"]')


class AccuracyPage(Page):
    route = "insights"

    def visits_checked(self):
        return int(self.driver.find_element(By.CSS_SELECTOR, ".kpis div:nth-child(4) b").text)
