from selenium.common.exceptions import StaleElementReferenceException
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait


class Page:
    route = ""

    def __init__(self, driver, base_url):
        self.driver, self.base_url = driver, base_url
        # The app redraws live data every 2 s, so elements can go stale mid-check: retry those.
        self.wait = WebDriverWait(driver, 10, ignored_exceptions=[StaleElementReferenceException])

    def open(self, route=None):
        self.driver.get(f"{self.base_url}#/{self.route if route is None else route}")
        self.visible("header.nav")
        return self

    def visible(self, css):
        return self.wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, css)))

    def click(self, css):
        self.wait.until(lambda d: d.find_element(By.CSS_SELECTOR, css).click() or True)

    def text(self, css):
        return self.wait.until(lambda d: d.find_element(By.CSS_SELECTOR, css).text)

    def type(self, css, value):
        box = self.visible(css)
        box.clear()
        box.send_keys(value)

    def all_text(self, css):
        return self.driver.execute_script(
            "return [...document.querySelectorAll(arguments[0])].map(e => e.innerText)", css)

    def wait_for_toast(self, text):
        self.wait.until(EC.text_to_be_present_in_element((By.ID, "toast"), text))
