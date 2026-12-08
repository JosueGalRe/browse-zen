"use strict";

const STATUS = {
  connected: ["Connected to browse", "Agents can use the Spaces you turn on."],
  waiting: ["Waiting for browse", "It connects the first time an agent uses the browse tools."],
  off: ["Not connected", "Agents can't use this browser."],
};
const TAB_STATES = { busy: "Working", idle: "Idle", wait: "Waiting for you" };

const $ = selector => document.querySelector(selector);
const rows = new Map();
const spaceRows = new Map();

async function update() {
  const { status, problem, tabs, spaces, settings } = await browser.browseZen.getState();

  $("#status").dataset.state = status;
  const [title, detail] = STATUS[status];
  $("#status h2").textContent = title;
  $("#status p").textContent = (status === "off" && problem) || detail;
  $("#reconnect").hidden = status === "connected";

  $("#empty").hidden = tabs.length > 0;
  for (const [id, row] of rows) {
    if (!tabs.some(tab => tab.id === id)) {
      row.remove();
      rows.delete(id);
    }
  }
  for (const tab of tabs) {
    const row = rows.get(tab.id) ?? addRow(tab.id);
    row.dataset.state = tab.state;
    row.querySelector(".title").textContent = tab.title;
    row.querySelector("small").textContent = TAB_STATES[tab.state];
  }

  for (const { id, name, main, on, connected } of spaces) {
    const row = spaceRows.get(id) ?? addSpace(id);
    const input = row.querySelector("input");
    row.querySelector(".name").textContent = name;
    row.querySelector("small").textContent = !on
      ? "Agents can't get in."
      : connected
        ? `Agents use it when you say “Zen${main ? "" : ` ${name}`}”.`
        : "Connecting to browse…";
    input.checked = on;
    input.disabled = main;
  }

  for (const input of document.querySelectorAll("#settings input")) {
    input.checked = settings[input.name];
  }
}

function addRow(id) {
  $("#tabs").append($("#tab").content.cloneNode(true));
  const row = $("#tabs").lastElementChild;
  row.querySelector(".show").onclick = () => browser.browseZen.showTab(id).then(() => window.close());
  row.querySelector(".take").onclick = () => browser.browseZen.takeBack(id);
  rows.set(id, row);
  return row;
}

function addSpace(id) {
  $("#spaces").append($("#space").content.cloneNode(true));
  const row = $("#spaces").lastElementChild;
  const input = row.querySelector("input");
  input.onchange = () => browser.browseZen.setSpace(id, input.checked).catch(console.error);
  spaceRows.set(id, row);
  return row;
}

$("#reconnect").onclick = async ({ target }) => {
  target.disabled = true;
  await browser.browseZen.reconnect().catch(console.error);
  target.disabled = false;
};
for (const input of document.querySelectorAll("#settings input")) {
  input.onchange = () => browser.browseZen.setSetting(input.name, input.checked);
}
browser.browseZen.onChanged.addListener(update);
update();
