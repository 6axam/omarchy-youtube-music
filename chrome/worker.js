importScripts('page.js');
const sites = ['https://music.youtube.com/*', 'https://www.youtube.com/*'];
let port;
async function respond(message) {
  const tabs = await chrome.tabs.query({url: sites});
  if (message.list) return tabs.map(tab => tab.id);
  if (!tabs.some(tab => tab.id === message.tab)) throw Error('Tab closed');
  const [frame] = await chrome.scripting.executeScript({
    target: {tabId: message.tab}, world: 'MAIN', func: readPlayer, args: [message.action]
  });
  if (!frame?.result) throw Error('Page unavailable');
  return frame.result;
}
function connect() {
  if (port) return;
  const channel = port = chrome.runtime.connectNative('org.omarchy.youtube_music');
  channel.onMessage.addListener(async message => {
    let result;
    try { result = await respond(message); } catch { result = null; }
    if (port === channel) channel.postMessage({seq:message.seq, result});
  });
  channel.onDisconnect.addListener(() => {
    void chrome.runtime.lastError;
    if (port === channel) port = null;
    chrome.alarms.create('retry', {delayInMinutes: 0.5});
  });
}
chrome.runtime.onInstalled.addListener(connect);
chrome.runtime.onStartup.addListener(connect);
chrome.action.onClicked.addListener(connect);
chrome.alarms.onAlarm.addListener(connect);
connect();
