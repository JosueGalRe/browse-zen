"use strict";

const CONTAINER = "Personal";
const PORT = 9222;
// Plus the number of the container.
const SPACE_PORT = 9300;
const PREFS = {
  "remote.experimental.dynamicstart.enabled": true,
  "remote.experimental.dynamicstart.prompt.enabled": false,
  "remote.experimental.dynamicstart.container-isolation-enabled": true,
  "extensions.browse-zen.notify": true,
};
const SETTINGS = "extensions.browse-zen.";

const { AppInfo } = ChromeUtils.importESModule("chrome://remote/content/shared/AppInfo.sys.mjs");
const { ContextualIdentityService } = ChromeUtils.importESModule("moz-src:///toolkit/components/contextualidentity/ContextualIdentityService.sys.mjs");
const { error } = ChromeUtils.importESModule("chrome://remote/content/shared/webdriver/Errors.sys.mjs");
const { ExtensionParent } = ChromeUtils.importESModule("resource://gre/modules/ExtensionParent.sys.mjs");
const { HttpServer } = ChromeUtils.importESModule("chrome://remote/content/server/httpd.sys.mjs");
const { input } = ChromeUtils.importESModule("chrome://remote/content/webdriver-bidi/modules/root/input.sys.mjs");
const { NavigableManager } = ChromeUtils.importESModule("chrome://remote/content/shared/NavigableManager.sys.mjs");
const { processCapabilities } = ChromeUtils.importESModule("chrome://remote/content/shared/webdriver/Capabilities.sys.mjs");
const { registerProcessDataActor } = ChromeUtils.importESModule("chrome://remote/content/shared/webdriver/process-actors/WebDriverProcessDataParent.sys.mjs");
const { RemoteAgent } = ChromeUtils.importESModule("chrome://remote/content/components/RemoteAgent.sys.mjs");
const { hasActiveWebDriverSession, WebDriverSession } = ChromeUtils.importESModule("chrome://remote/content/shared/webdriver/Session.sys.mjs");
const { session } = ChromeUtils.importESModule("chrome://remote/content/webdriver-bidi/modules/root/session.sys.mjs");
const { Subprocess } = ChromeUtils.importESModule("resource://gre/modules/Subprocess.sys.mjs");
const { TabManager } = ChromeUtils.importESModule("chrome://remote/content/shared/TabManager.sys.mjs");
const { clearTimeout, setTimeout } = ChromeUtils.importESModule("resource://gre/modules/Timer.sys.mjs");
const { UserContextManager } = ChromeUtils.importESModule("chrome://remote/content/shared/UserContextManager.sys.mjs");
const { WebDriverBiDiConnection } = ChromeUtils.importESModule("chrome://remote/content/webdriver-bidi/WebDriverBiDiConnection.sys.mjs");
const { WebSocketHandshake } = ChromeUtils.importESModule("chrome://remote/content/server/WebSocketHandshake.sys.mjs");
const { windowManager } = ChromeUtils.importESModule("chrome://remote/content/shared/WindowManager.sys.mjs");

const resources = Services.io.getProtocolHandler("resource").QueryInterface(Ci.nsIResProtocolHandler);
const styles = Cc["@mozilla.org/content/style-sheet-service;1"].getService(Ci.nsIStyleSheetService);
const STYLE = Services.io.newURI("resource://browse-zen/agent.css");
const tabIds = () => ExtensionParent.apiManager.global.tabTracker;

const listeners = new Set();
const changed = () => listeners.forEach(listener => listener());
const setting = name => Services.prefs.getBoolPref(SETTINGS + name, false);

// browse subscribes to the whole browser, which a session restricted to one container rejects.
const { subscribe } = session.prototype;
function subscribeInContainer(params = {}) {
  const userContext = this._sessionUserContext;
  return subscribe.call(
    this,
    userContext && !params.contexts && !params.userContexts ? { ...params, userContexts: [userContext] } : params
  );
}

// The tabs an agent uses, with the timer that marks each one idle and the session that drives it.
const agentTabs = new Map();
const takenBack = new WeakSet();

// The Spaces with a container, which keeps their accounts apart. Agents can always use the Personal one.
function getSpaces() {
  const win = [...Services.wm.getEnumerator("navigator:browser")].find(
    ({ gZenWorkspaces }) => gZenWorkspaces && !gZenWorkspaces.privateWindowOrDisabled
  );
  return (win?.gZenWorkspaces.getWorkspaces() ?? [])
    .filter(({ containerTabId }) => containerTabId)
    .map(({ name, containerTabId: id }) => {
      const main = ContextualIdentityService.getUserContextLabel(id) === CONTAINER;
      return { id, name, main, on: main || setting(`space.${id}`) };
    });
}

// Zen opens every tab in the Space on screen.
function moveToSpace(tab) {
  try {
    const { gZenWorkspaces } = tab.ownerDocument.defaultView;
    const space = gZenWorkspaces.getWorkspaces().find(({ containerTabId }) => containerTabId === tab.userContextId);
    if (space && !tab.selected) {
      gZenWorkspaces.moveTabToWorkspace(tab, space.uuid);
    }
  } catch (e) {
    console.error(e);
  }
}

// Zen's list of tabs only has the Space on screen: an agent would lose its tab when the user goes to another.
const { addTab, getTabsForWindow } = TabManager;
const getTabsInAllSpaces = win => win.gZenWorkspaces?.allStoredTabs ?? getTabsForWindow.call(TabManager, win);

async function addTabInSpace(options) {
  const tab = await addTab.call(TabManager, options);
  moveToSpace(tab);
  return tab;
}

const { openBrowserWindow } = windowManager;
function openZenWindow(options) {
  if (!options?.userContextId || AppInfo.name !== "Zen" || Object.hasOwn(AppInfo, "name")) {
    return openBrowserWindow.call(this, options);
  }
  // WindowManager checks the literal name before its first await. Restore the shared proxy immediately.
  AppInfo.name = "Firefox";
  try {
    return openBrowserWindow.call(this, options);
  } finally {
    delete AppInfo.name;
  }
}

function setMuted(tab, on) {
  if (tab.muted !== on) {
    tab.toggleMuteAudio();
  }
}

function setState(tab, state) {
  if (tab.getAttribute("browse-agent") !== state) {
    tab.setAttribute("browse-agent", state);
    changed();
  }
}

function showAgent(tab, driver, code = "") {
  let agent = agentTabs.get(tab);
  if (!agent) {
    agentTabs.set(tab, (agent = { driver }));
    moveToSpace(tab);
    tab.setAttribute("aria-description", "An agent is using this tab");
    tab.addEventListener("TabClose", () => hideAgent(tab), { once: true });
    // Firefox freezes background tabs; zenModeActive is how Zen keeps its split views running.
    tab.linkedBrowser.zenModeActive = true;
    tab.linkedBrowser.docShellIsActive = true;
    if (setting("mute")) {
      setMuted(tab, true);
    }
  }
  // browse marks the scripts that show its "waiting for you" card.
  const handoff = code.match(/^\(\/\*browse-handoff:(\w+)/)?.[1];
  if (handoff ? handoff !== "remove" : tab.getAttribute("browse-agent") === "wait") {
    clearTimeout(agent.timer);
    setState(tab, "wait");
    return;
  }
  setState(tab, "busy");
  clearTimeout(agent.timer);
  agent.timer = setTimeout(() => setState(tab, "idle"), 2000);
}

function hideAgent(tab) {
  const agent = agentTabs.get(tab);
  if (!agent) {
    return;
  }
  clearTimeout(agent.timer);
  agentTabs.delete(tab);
  tab.removeAttribute("browse-agent");
  tab.removeAttribute("aria-description");
  if (!tab.closing && tab.linkedBrowser) {
    tab.linkedBrowser.zenModeActive = false;
    tab.linkedBrowser.docShellIsActive = tab.selected;
    if (setting("mute")) {
      setMuted(tab, false);
    }
  }
  changed();
}

function takeBack(tab) {
  const { driver } = agentTabs.get(tab);
  takenBack.add(tab);
  hideAgent(tab);
  // To browse, the tab was closed.
  driver._onMessageHandlerProtocolEvent("", {
    name: "browsingContext.contextDestroyed",
    data: {
      context: NavigableManager.getIdForBrowser(tab.linkedBrowser),
      children: [],
      originalOpener: null,
      parent: null,
      url: tab.linkedBrowser.currentURI.spec,
      userContext: driver.userContext,
    },
  });
}

// Firefox expects a single session, and cleans up after each one as if it were the last.
const { destroy } = WebDriverSession.prototype;
function destroyOne() {
  destroy.call(this);
  if (hasActiveWebDriverSession()) {
    registerProcessDataActor();
  }
  for (const [tab, { driver }] of [...agentTabs]) {
    if (driver === this) {
      hideAgent(tab);
    }
  }
}

const trackers = [NavigableManager, windowManager].map(tracker => {
  const { stopTracking } = tracker;
  return { tracker, stopLast: () => hasActiveWebDriverSession() || stopTracking.call(tracker) };
});

// A session reaches a single container, so each Space other than the main one is one more browser to browse.
class SpaceConnection extends WebDriverBiDiConnection {
  async onPacket(packet) {
    const { id, method, params } = packet;
    if (method === "session.status") {
      this.sendResult(id, { ready: true, message: "" });
    } else if (method === "session.new") {
      try {
        this.sendResult(id, this.space.startSession(this, params));
      } catch (e) {
        this.sendError(id, e);
      }
    } else {
      await super.onPacket(packet);
    }
  }

  endSession() {
    this.space.endSession();
  }

  onConnectionClose() {
    if (this.session && this.session === this.space.session) {
      this.endSession();
    }
    super.onConnectionClose();
  }
}

// The container of the session being started.
let starting = null;

class SpaceServer {
  session = null;
  server = new HttpServer();

  constructor({ id, name }) {
    this.id = id;
    this.name = name;
    this.port = SPACE_PORT + id;
    this.ready = this.listen();
    this.ready.catch(console.error);
  }

  async listen() {
    // After an update, the previous version may still be closing its server.
    for (let i = 0; !this.server._socket; i++) {
      try {
        this.server._start(this.port, "localhost");
      } catch (e) {
        if (i === 40 || this.stopped) {
          throw e;
        }
        await new Promise(resolve => setTimeout(resolve, 250));
      }
    }
    // As RemoteAgent does: answer to the IP too, and keep web pages out.
    this.server.identity.add("http", "127.0.0.1", this.port);
    Services.io.addBlockedLocalPort(this.port);
    this.server.registerPathHandler("/session", (request, response) => this.accept(request, response));
  }

  async accept(request, response) {
    // The server already checked the host; the handshake only knows RemoteAgent's port.
    request._headers.setHeader("host", `127.0.0.1:${RemoteAgent.port}`, false);
    const socket = await WebSocketHandshake.upgrade(request, response);
    new SpaceConnection(socket, response._connection).space = this;
  }

  async connect() {
    await this.ready;
    if (!this.session) {
      await connectBrowse("--url", `ws://127.0.0.1:${this.port}`);
    }
  }

  startSession(connection, params) {
    this.endSession();
    const capabilities = processCapabilities(params);
    starting = this.id;
    try {
      this.session = new WebDriverSession(capabilities, new Set([WebDriverSession.SESSION_FLAG_BIDI]), {
        connection,
        useDedicatedContainer: true,
      });
    } finally {
      starting = null;
    }
    // browse names the browser after this.
    return {
      sessionId: this.session.id,
      capabilities: { ...this.session.capabilities.toJSON(), browserName: `Zen ${this.name}` },
    };
  }

  endSession() {
    const { session: ended } = this;
    this.session = null;
    ended?.destroy();
  }

  stop() {
    this.stopped = true;
    this.endSession();
    if (this.server._socket) {
      Services.io.removeBlockedLocalPort(this.port);
      this.server.stop();
    }
  }
}

const servers = new Map();

function updateSpaces(spaces = getSpaces().filter(({ main, on }) => on && !main)) {
  for (const [id, server] of servers) {
    if (!spaces.some(space => space.id === id)) {
      server.stop();
      servers.delete(id);
    }
  }
  for (const space of spaces) {
    if (!servers.has(space.id)) {
      servers.set(space.id, new SpaceServer(space));
    }
  }
}

const connectSpaces = () => servers.forEach(server => server.connect().catch(console.error));

// browse finds the main Space by itself when it starts, and the others don't: they follow.
let mainSession = null;
function onRemoteChanged() {
  changed();
  // RemoteAgent doesn't have its new session yet.
  Services.tm.dispatchToMainThread(() => {
    const current = RemoteAgent.webDriverBiDi?.session;
    if (current && current !== mainSession) {
      connectSpaces();
    }
    mainSession = current;
  });
}

const { execute } = WebDriverSession.prototype;
async function executeShown(module, command, params) {
  const show = id => {
    const context = NavigableManager.getBrowsingContextById(id);
    if (!context || UserContextManager.getIdByBrowsingContext(context) !== this.userContext) {
      return;
    }
    const tab = TabManager.getTabForBrowsingContext(context);
    if (takenBack.has(tab)) {
      throw new error.NoSuchFrameError(`The user took back the tab ${id}`);
    }
    if (tab && !tab.closing) {
      showAgent(tab, this, params.expression);
    }
  };
  show(params.context ?? params.target?.context);
  const result = await execute.call(this, module, command, params);
  if (command === "create") {
    show(result.context);
  }
  return result;
}

const { performActions } = input.prototype;
async function performActionsFocused(params) {
  const context = NavigableManager.getBrowsingContextById(params.context);
  try {
    await context.currentWindowGlobal.getActor("BrowseZen").sendQuery("arm");
  } catch (e) {
    console.error(e);
  }
  return performActions.call(this, params);
}

// RemoteAgent force-quits the browser when its port is taken, so check first.
function portIsFree() {
  const socket = Cc["@mozilla.org/network/server-socket;1"].createInstance(Ci.nsIServerSocket);
  try {
    socket.init(PORT, true, -1);
    return true;
  } catch {
    return false;
  } finally {
    socket.close();
  }
}

// With another browser connected, browse doesn't look for this one by itself.
async function connectBrowse(...args) {
  const home = Services.dirsvc.get("Home", Ci.nsIFile).path;
  const browse = await Subprocess.call({
    command: PathUtils.join(home, ".local", "bin", "browse"),
    arguments: ["firefox", ...args],
  });
  await browse.wait();
}

function connectMain() {
  const app = Services.dirsvc.get("XREExeF", Ci.nsIFile).parent.parent.parent.path;
  return connectBrowse("--app", app, "--profile", PathUtils.profileDir);
}

this.browseZen = class extends ExtensionAPI {
  problem = null;

  onStartup() {
    this.start().catch(console.error);
  }

  async start() {
    await ExtensionParent.browserStartupPromise;
    const win = Services.wm.getMostRecentWindow("navigator:browser");
    await win?.gBrowserInit?.idleTasksFinished?.promise;
    await win?.gZenWorkspaces?.promiseInitialized;
    if (this.extension.hasShutdown) {
      return;
    }

    const byName = UserContextManager.getUserContextIdsByName.bind(UserContextManager);
    UserContextManager.getUserContextIdsByName = name => {
      if (name !== "remote-control-container") {
        return byName(name);
      }
      // A null here would let the session reach every container.
      return starting ? [UserContextManager.getIdByInternalId(starting)].filter(Boolean) : byName(CONTAINER);
    };
    session.prototype.subscribe = subscribeInContainer;
    WebDriverSession.prototype.destroy = destroyOne;
    WebDriverSession.prototype.execute = executeShown;
    TabManager.addTab = addTabInSpace;
    TabManager.getTabsForWindow = getTabsInAllSpaces;
    windowManager.openBrowserWindow = openZenWindow;
    trackers.forEach(({ tracker, stopLast }) => (tracker.stopTracking = stopLast));
    input.prototype.performActions = performActionsFocused;

    resources.setSubstitution("browse-zen", this.extension.rootURI);
    ChromeUtils.registerWindowActor("BrowseZen", {
      child: { esModuleURI: "resource://browse-zen/focus.sys.mjs" },
      allFrames: true,
      // It has no parent side, so a web page has nothing to send to.
      safeForUntrustedWebProcess: true,
    });
    styles.loadAndRegisterSheet(STYLE, styles.USER_SHEET);
    Services.obs.addObserver(onRemoteChanged, "webdriver-session-changed");
    Services.obs.addObserver(onRemoteChanged, "remote-listening");
    for (const [pref, value] of Object.entries(PREFS)) {
      Services.prefs.getDefaultBranch("").setBoolPref(pref, value);
    }
    this.started = true;
    updateSpaces();
    await this.listen();
  }

  async listen() {
    this.problem = null;
    if (!UserContextManager.getUserContextIdsByName(CONTAINER).length) {
      this.problem = `There is no container named ${CONTAINER}.`;
    } else {
      // After an update, the previous version's server closes with its connection to browse, some 30 seconds later.
      for (let i = 0; i < 240 && (RemoteAgent.running || !portIsFree()); i++) {
        await new Promise(resolve => setTimeout(resolve, 250));
      }
      if (this.extension.hasShutdown) {
        return;
      }
      if (RemoteAgent.running || !portIsFree()) {
        this.problem = `Another program is using port ${PORT}.`;
      } else {
        await RemoteAgent.startAtRuntime({ isBrowserAutomation: false });
        await connectMain();
      }
    }
    changed();
  }

  async onShutdown() {
    if (!this.started) {
      return;
    }
    Services.obs.removeObserver(onRemoteChanged, "webdriver-session-changed");
    Services.obs.removeObserver(onRemoteChanged, "remote-listening");
    updateSpaces([]);
    session.prototype.subscribe = subscribe;
    WebDriverSession.prototype.destroy = destroy;
    WebDriverSession.prototype.execute = execute;
    delete TabManager.addTab;
    delete TabManager.getTabsForWindow;
    delete windowManager.openBrowserWindow;
    trackers.forEach(({ tracker }) => delete tracker.stopTracking);
    input.prototype.performActions = performActions;
    delete UserContextManager.getUserContextIdsByName;
    ChromeUtils.unregisterWindowActor("BrowseZen");
    [...agentTabs.keys()].forEach(hideAgent);
    styles.unregisterSheet(STYLE, styles.USER_SHEET);
    resources.setSubstitution("browse-zen", null);
    if (RemoteAgent.isDynamicStartRunning) {
      await RemoteAgent.stopAtRuntime();
    }
  }

  getAPI(context) {
    const agentTab = id => {
      const tab = tabIds().getTab(id, null);
      return agentTabs.has(tab) ? tab : null;
    };
    return {
      browseZen: {
        getState: async () => ({
          status: RemoteAgent.webDriverBiDi?.session ? "connected" : RemoteAgent.isDynamicStartRunning ? "waiting" : "off",
          problem: this.problem,
          tabs: [...agentTabs.keys()].map(tab => ({
            id: tabIds().getId(tab),
            title: tab.label,
            state: tab.getAttribute("browse-agent"),
          })),
          spaces: getSpaces().map(space => ({
            ...space,
            connected: !!(space.main ? RemoteAgent.webDriverBiDi : servers.get(space.id))?.session,
          })),
          settings: { mute: setting("mute"), notify: setting("notify") },
        }),
        reconnect: async () => {
          await (RemoteAgent.running ? connectMain() : this.listen());
          updateSpaces();
          connectSpaces();
        },
        showTab: async id => {
          const tab = agentTab(id);
          if (tab) {
            tab.ownerDocument.defaultView.gBrowser.selectedTab = tab;
            tab.ownerDocument.defaultView.focus();
          }
        },
        takeBack: async id => {
          const tab = agentTab(id);
          if (tab) {
            takeBack(tab);
          }
        },
        setSpace: async (id, on) => {
          Services.prefs.setBoolPref(`${SETTINGS}space.${id}`, on);
          updateSpaces();
          changed();
          await servers.get(id)?.connect();
        },
        setSetting: async (name, on) => {
          Services.prefs.setBoolPref(SETTINGS + name, on);
          if (name === "mute") {
            [...agentTabs.keys()].forEach(tab => setMuted(tab, on));
          }
          changed();
        },
        onChanged: new ExtensionCommon.EventManager({
          context,
          name: "browseZen.onChanged",
          register: fire => {
            const listener = () => fire.async();
            listeners.add(listener);
            return () => listeners.delete(listener);
          },
        }).api(),
      },
    };
  }
};
