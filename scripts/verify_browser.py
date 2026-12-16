"""Exercise a fresh disposable LendLoop lab with independent Chromium contexts."""
import os
from playwright.sync_api import sync_playwright, expect

URL = "http://127.0.0.1:34612/"
expect.set_options(timeout=16000)


def button(target, name):
    return target.get_by_role("button", name=name, exact=True)


def card(page, name):
    return page.get_by_role("article").filter(has_text=name)


def verify(browser):
    def session(user, width):
        page = browser.new_page(viewport={"width": width, "height": 940})
        page.set_default_timeout(16000)
        page.goto(URL + "#" + user)
        expect(card(page, "Cordless drill")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        return page

    borrower = session("alex", 390)
    owner = session("maya", 1100)
    third = session("sam", 820)
    admin = session("operator", 1280)
    button(third, "My requests").click()
    reminder = card(third, "Camp stove").locator(".event").filter(has_text="Reminder")
    expect(reminder).to_have_count(1)
    expect(reminder).to_contain_text("sent")
    print("PASS overdue notification in Sam's inbox", flush=True)
    button(admin, "All loans").click()
    button(owner, "Incoming requests").click()
    button(card(borrower, "Cordless drill"), "Request dates").click()
    dialog = borrower.get_by_role("dialog")
    dialog.locator(".days button").nth(0).click()
    dialog.locator(".days button").nth(2).click()
    expect(dialog.locator(".summary")).to_contain_text("3 days")
    button(dialog, "Request to borrow").click()
    button(borrower, "My requests").click()
    incoming = card(owner, "Cordless drill")
    mine = card(borrower, "Cordless drill")
    expect(incoming.locator(".event")).to_contain_text("pending · sent")
    expect(card(admin, "Cordless drill")).to_be_visible()
    expect(card(third, "Cordless drill")).to_have_count(0)
    expect(button(mine, "Approve")).to_have_count(0)
    button(incoming, "Approve").click()
    expect(mine.locator(".event").filter(has_text="approved · sent")).to_be_visible()
    print("PASS mobile calendar, owner approval, admin visibility and isolation", flush=True)
    borrower.reload()
    button(borrower, "My requests").click()
    expect(mine.locator(".pill")).to_contain_text("approved")
    button(incoming, "Mark returned").click()
    expect(mine.locator(".event").filter(has_text="returned · sent")).to_be_visible()
    expect(card(admin, "Cordless drill").locator(".pill")).to_contain_text("returned")
    expect(reminder).to_have_count(1)
    print("PASS reload, live return, signed callback and reminder deduplication", flush=True)
    button(admin, "Browse").click()
    button(card(admin, "Cordless drill"), "Trust lender").click()
    button(borrower, "Browse").click()
    expect(card(borrower, "Cordless drill")).to_contain_text("Trusted Lender")
    button(owner, "List a tool").click()
    owner.locator('[name="name"]').fill("Test plane")
    owner.locator("textarea").fill("Adjustable blade")
    button(owner, "Save listing").click()
    listing = card(borrower, "Test plane")
    expect(listing).to_contain_text("Trusted Lender")
    expect(button(listing, "Edit")).to_have_count(0)
    admin.once("dialog", lambda d: d.accept())
    button(card(admin, "Test plane"), "Remove").click()
    expect(listing).to_have_count(0)
    print("PASS trust propagation, listing creation and moderation", flush=True)


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        try:
            verify(browser)
        finally:
            browser.close()
