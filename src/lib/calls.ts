/** Calls between browsers go by a way of their own that the security policy does not look at. Nothing in
    the app calls anybody, so what makes them possible is taken away before anything else runs. */
export function closeCalls(oWhere: object): void {
  for (const sName of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel', 'WebTransport']) if (sName in oWhere) Object.defineProperty(oWhere, sName, { value: undefined, writable: false, configurable: false })
}
