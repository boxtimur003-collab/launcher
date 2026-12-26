import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { TimorApi } from '../shared/api';

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

async function call<T>(channel: string, ...args: unknown[]): Promise<T> {
  const res = (await ipcRenderer.invoke(channel, ...args)) as Result<T>;
  if (!res.ok) throw new Error(res.error);
  return res.data;
}

function listen<T>(channel: string, cb: (payload: T) => void): () => void {
  const handler = (_e: Electron.IpcRendererEvent, payload: T): void => cb(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const api: TimorApi = {
  assistant: {
    state: () => call('assistant:state'),
    resetAccount:()=>call('assistant:resetAccount'),
    enable: v => call('assistant:enable',v),
    calibrate: () => call('assistant:calibrate'),
    downloadModel: id => call('assistant:downloadModel',id),
    resetSetup: () => call('assistant:resetSetup'),
    suspend: () => call('assistant:suspend'),
    pickModel: hash => call('assistant:pickModel',hash),
    clearModel: () => call('assistant:clearModel'),
    facts: id => call('assistant:facts',id),
    propose: (id,q,m) => call('assistant:propose',id,q,m),
    diagnose: (id,m) => call('assistant:diagnose',id,m),
    repairFailure: id => call('assistant:repairFailure',id),
    apply: (id,token) => call('assistant:apply',id,token),
    undo: () => call('assistant:undo'),
    stop: () => call('assistant:stop'),
    draft: (id,kind) => call('assistant:draft',id,kind),
  },
  overlay: {
    publish: (json) => call('overlay:publish', json),
    frame: (bytes) => call('overlay:frame', bytes),
  },
  screen: {
    sources: () => call('screen:sources'),
    select: (id) => call('screen:select', id),
  },
  tunnel: {
    listen: () => call('tunnel:listen'),
    unlisten: () => call('tunnel:unlisten'),
    connect: (id, port) => call('tunnel:connect', id, port),
    write: (id, data) => call('tunnel:write', id, data),
    flow: (id, flowing) => call('tunnel:flow', id, flowing),
    close: (id) => call('tunnel:close', id),
  },
  settings: {
    get: () => call('settings:get'),
    set: (patch) => call('settings:set', patch),
  },
  vpn: {
    resetAccountAccess:()=>ipcRenderer.sendSync('vpn:account-boundary','reset')===true,
    acknowledgeAccountAccess:()=>ipcRenderer.sendSync('vpn:account-boundary','ready')===true,
    status:()=>call('vpn:local',{op:'status'}),
    enable:()=>call('vpn:local',{op:'enable'}),
    disable:()=>call('vpn:local',{op:'disable'}),
    snapshot:()=>call('vpn:local',{op:'snapshot'}),
    add:link=>call('vpn:local',{op:'add',link}),
    remove:id=>call('vpn:local',{op:'remove',id}),
    check:id=>call('vpn:local',{op:'check',id}),
    connection:()=>call('vpn:local',{op:'connection'}),
    connect:id=>call('vpn:local',{op:'connect',id}),
    disconnect:()=>call('vpn:local',{op:'disconnect'}),
    proxyAccess:()=>call('vpn:local',{op:'proxy-access'}),
    erase:()=>call('vpn:local',{op:'erase'}),
    routing:routing=>call('vpn:local',{op:'routing',routing}),
  },
  system: {
    totalMemMb: () => call('system:totalMem'),
    windowsDesktop: () => call('system:windowsDesktop'),
    openExternal: (url) => call('system:openExternal', url),
    pickFolder: (title) => call('system:pickFolder', title),
    pickJava: () => call('system:pickJava'),
    pathForFile: (file) => webUtils.getPathForFile(file),
    logPath: () => call('system:logPath'),
    openLogs: () => call('system:openLogs'),
    localIps: () => call('system:localIps'),
  },
  auth: {
    google: () => call('auth:google'),
    cancelGoogle: () => call('auth:googleCancel'),
  },
  window: {
    minimize: () => call('window:minimize'),
    toggleMaximize: () => call('window:toggleMaximize'),
    close: () => call('window:close'),
    attention: () => call('window:attention'),
    ring: () => call('window:ring'),
    show: () => call('window:show'),
  },
  java: { detect: () => call('java:detect') },
  versions: {
    minecraft: () => call('versions:minecraft'),
    loader: (loader, mc) => call('versions:loader', loader, mc),
  },
  instances: {
    list: () => call('instances:list'),
    create: (input) => call('instances:create', input),
    remove: (id) => call('instances:remove', id),
    launch: (id, join) => call('instances:launch', id, join),
    stop: (id) => call('instances:stop', id),
    openFolder: (id) => call('instances:openFolder', id),
    running: () => call('instances:running'),
    setGroup: (id, group) => call('instances:setGroup', id, group),
  },
  groups: {
    create: (name) => call('groups:create', name),
    rename: (oldName, newName) => call('groups:rename', oldName, newName),
    remove: (name) => call('groups:remove', name),
    reorder: (names) => call('groups:reorder', names),
  },
  mrpack: {
    pick: () => call('mrpack:pick'),
    inspect: (file) => call('mrpack:inspect', file),
    import: (file, group) => call('mrpack:import', file, group),
  },
  prism: {
    detect: () => call('prism:detect'),
    pick: () => call('prism:pick'),
    importAll: (scan) => call('prism:importAll', scan),
  },
  skins: {
    cached: (nick) => call('skins:cached', nick),
    store: (nick, png, cape) => call('skins:store', nick, png, cape),
  },
  modrinth: {
    search: (p) => call('modrinth:search', p),
    categories: () => call('modrinth:categories'),
    catalogInstalled: (id,kind) => call('modrinth:catalogInstalled',id,kind),
    install: (instanceId, projectId, kind) => call('modrinth:install', instanceId, projectId, kind),
    installModpack: (projectId) => call('modrinth:installModpack', projectId),
    toggleMod: (id, file) => call('mods:toggle', id, file),
    checkUpdates: (id) => call('mods:checkUpdates', id),
    updateAll: (id, selected) => call('mods:updateAll', id, selected),
    listMods: (id) => call('modrinth:listMods', id),
    installedIds: (id, kind) => call('modrinth:installedIds', id, kind),
    removeMod: (id, file) => call('modrinth:removeMod', id, file),
  },
  instance: {
    update: (id, patch) => call('instance:update', id, patch),
    transfer: (id, from, parts) => call('instance:transfer', id, from, parts),
    share: (id) => call('instance:share', id),
    describeShare: (id) => call('instance:describeShare', id),
    importShare: (manifest, options) => call('instance:importShare', manifest, options),
    duplicate: (id) => call('instance:duplicate', id),
    pickIcon: (id) => call('instance:pickIcon', id),
    resetIcon: (id) => call('instance:resetIcon', id),
    setArtwork: (id, artwork) => call('instance:setArtwork', id, artwork),
    setIconArtwork: (id, artwork) => call('instance:setIconArtwork', id, artwork),
    sync: (id, pick) => call('instance:sync', id, pick),
    openSub: (id, sub) => call('instance:openSub', id, sub),
    worlds: (id) => call('instance:worlds', id),
    searchMaps: (id,query) => call('world:searchMaps',id,query),
    installMap: (id,project,version) => call('world:installMap',id,project,version),
    importWorld: (id) => call('instance:importWorld', id),
    backupWorld: (id, world) => call('instance:backupWorld', id, world),
    deleteWorld: (id, world) => call('instance:deleteWorld', id, world),
    servers: (id) => call('instance:servers', id),
    addServer: (id, name, address) => call('instance:addServer', id, name, address),
    removeServer: (id, index) => call('instance:removeServer', id, index),
    screenshots: (id) => call('instance:screenshots', id),
    openScreenshot: (id, file) => call('instance:openScreenshot', id, file),
    latestLog: (id) => call('instance:latestLog', id),
  },
  updates: {
    cleanup: () => call('update:cleanup'),
    state: () => call('update:state'),
    check: () => call('update:check'),
    install: () => call('update:install'),
    download: () => call('update:download'),
    commits: (page) => call('update:commits', page),
    news: () => call('update:news'),
  },
  launchers: {
    scan: (kind) => call('launchers:scan', kind),
    importAll: (items) => call('launchers:import', items),
  },
  on: {
    update: (cb) => listen('update', cb),
    progress: (cb) => listen('progress', cb),
    gameStart: (cb) => listen('game:start', cb),
    gameLog: (cb) => listen('game:log', cb),
    gameExit: (cb) => listen('game:exit', cb),
    gameActivity: (cb) => listen('game:activity', cb),
    instancesChanged: (cb) => listen('instances:changed', () => cb()),
    tunnel: (cb) => listen('tunnel:event', cb),
  },
};

contextBridge.exposeInMainWorld('timor', api);
