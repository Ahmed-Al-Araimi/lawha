// Preload of the start-mode window: no WebRTC, and one call, the user's choice.
'use strict';
const { contextBridge, ipcRenderer, webFrame } = require('electron');

function scrubRTC() {
  var names = ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel', 'RTCSessionDescription', 'RTCIceCandidate',
    'RTCRtpSender', 'RTCRtpReceiver', 'RTCRtpTransceiver', 'RTCDtlsTransport', 'RTCIceTransport', 'RTCSctpTransport',
    'RTCCertificate', 'RTCDTMFSender', 'RTCPeerConnectionIceEvent', 'RTCPeerConnectionIceErrorEvent', 'RTCDataChannelEvent',
    'RTCTrackEvent', 'RTCError', 'RTCErrorEvent', 'RTCStatsReport', 'RTCEncodedAudioFrame', 'RTCEncodedVideoFrame', 'RTCRtpScriptTransform'];
  for (var i = 0; i < names.length; i++) {
    try { Object.defineProperty(window, names[i], { value: undefined, writable: false, configurable: false, enumerable: false }); }
    catch (_) { try { delete window[names[i]]; } catch (__) { /* not present */ } }
  }
  return true;
}
try {
  if (contextBridge.executeInMainWorld) contextBridge.executeInMainWorld({ func: scrubRTC });
  else webFrame.executeJavaScript('(' + scrubRTC.toString() + ')()');
} catch (_) { webFrame.executeJavaScript('(' + scrubRTC.toString() + ')()'); }

if (process.isMainFrame) {
  contextBridge.exposeInMainWorld('lawhaMode', {
    choose: (mode, remember) => ipcRenderer.invoke('lawha-mode:choose', { mode: mode === 'online' ? 'online' : 'offline', remember: !!remember })
  });
  // Test runs only (LAWHA_TEST_HIDDEN=1, desktop/hidden.js): a screenshot of this never-shown window.
  if (ipcRenderer.sendSync('lawha:test-hidden') === true) {
    contextBridge.exposeInMainWorld('lawhaTest', { capture: () => ipcRenderer.invoke('lawha:test-capture') });
  }
}
