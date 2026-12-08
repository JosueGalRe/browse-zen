"use strict";

// The same badges as browse's Chrome extension.
const BADGES = {
  busy: { text: "RUN", color: "#b45309" },
  idle: { text: "ON", color: "#3b3b3b" },
  wait: { text: "WAIT", color: "#2563eb" },
};

let shown = new Map();

async function update() {
  const { tabs, settings } = await browser.browseZen.getState();
  const before = shown;
  shown = new Map(tabs.map(tab => [tab.id, tab.state]));
  for (const { id, title, state } of tabs) {
    if (before.get(id) === state) {
      continue;
    }
    setBadge(id, BADGES[state]);
    if (state === "wait" && settings.notify) {
      browser.notifications.create(`${id}`, {
        type: "basic",
        iconUrl: "icons/icon-128.png",
        title: "browse is waiting for you",
        message: title,
      });
    }
  }
  for (const id of before.keys()) {
    if (!shown.has(id)) {
      setBadge(id, { text: null, color: null });
    }
    if (before.get(id) === "wait" && shown.get(id) !== "wait") {
      browser.notifications.clear(`${id}`);
    }
  }
}

// The tab may have just closed.
function setBadge(tabId, { text, color }) {
  browser.browserAction.setBadgeText({ tabId, text }).catch(() => {});
  browser.browserAction.setBadgeBackgroundColor({ tabId, color }).catch(() => {});
}

browser.browserAction.setBadgeTextColor({ color: "#fff" });
browser.notifications.onClicked.addListener(id => browser.browseZen.showTab(Number(id)));
browser.browseZen.onChanged.addListener(update);
update();
