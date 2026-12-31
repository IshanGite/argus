"use strict";
/* A Meshtastic long-range (LoRa) radio, reached over Bluetooth: text in and out with no phone towers.
   Only as much of the protocol as a text message needs (meshtastic/protobufs, mesh.proto):
     ToRadio    { packet = 1, want_config_id = 3 }
     FromRadio  { packet = 2 }
     MeshPacket { to = 2 (fixed32), decoded = 4, id = 6 (fixed32), hop_limit = 9 }
     Data       { portnum = 1 (1 = text message), payload = 2 } */
const Radio = (() => {
  const SERVICE = "6ba1b218-15a8-461f-9fa8-5dcae273eafd";
  const TO_RADIO = "f75c76d2-129e-4dad-a1dd-7866124401e7";
  const FROM_RADIO = "2c55e69e-4993-11ed-b878-0242ac120002";
  const FROM_NUM = "ed9da18c-a800-4f66-a670-aa7547e34453";

  const varint = (n) => {
    const out = [];
    for (n >>>= 0; n > 127; n >>>= 7) out.push((n & 127) | 128);
    out.push(n);
    return out;
  };
  const number = (field, n) => [...varint(field * 8), ...varint(n)];
  const fixed32 = (field, n) => [...varint(field * 8 + 5), n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
  const bytes = (field, b) => [...varint(field * 8 + 2), ...varint(b.length), ...b];

  /* text -> a ToRadio that broadcasts it to every radio in reach */
  function packText(text, id = (Math.random() * 0xffffffff) >>> 0) {
    const data = [...number(1, 1), ...bytes(2, new TextEncoder().encode(text))];
    const packet = [...fixed32(2, 0xffffffff), ...bytes(4, data), ...fixed32(6, id), ...number(9, 3)];
    return new Uint8Array(bytes(1, packet));
  }
  const wantConfig = (id) => new Uint8Array(number(3, id));

  /* field number -> value, for one protobuf message; null if it is cut short */
  function fields(b) {
    const out = new Map();
    let i = 0;
    const read = () => {
      let n = 0, shift = 1;
      while (i < b.length) {
        const byte = b[i++];
        n += (byte & 127) * shift;
        if (byte < 128) return n;
        shift *= 128;
      }
      return null;
    };
    while (i < b.length) {
      const tag = read();
      if (tag === null) return null;
      const field = Math.floor(tag / 8), wire = tag % 8;
      let value;
      if (wire === 0) value = read();
      else if (wire === 2) {
        const n = read();
        if (n === null || i + n > b.length) return null;
        value = b.subarray(i, i + n); i += n;
      } else if (wire === 5 || wire === 1) {
        const size = wire === 5 ? 4 : 8;
        if (i + size > b.length) return null;
        value = b.subarray(i, i + size); i += size;
      } else return null;
      if (value === null) return null;
      out.set(field, value);
    }
    return out;
  }

  /* a FromRadio -> the text message inside it, or null for anything else */
  function textOf(b) {
    const packet = fields(b)?.get(2);
    const data = packet && fields(packet)?.get(4);
    const inside = data && fields(data);
    return inside && inside.get(1) === 1 && inside.get(2) ? new TextDecoder().decode(inside.get(2)) : null;
  }

  async function connect(onText, onLost) {
    const device = await navigator.bluetooth.requestDevice({ filters: [{ services: [SERVICE] }] });
    const gatt = await device.gatt.connect();
    const service = await gatt.getPrimaryService(SERVICE);
    const [to, from, count] = await Promise.all([TO_RADIO, FROM_RADIO, FROM_NUM].map((id) => service.getCharacteristic(id)));
    let chain = Promise.resolve();
    const drain = () => (chain = chain.then(async () => {
      for (;;) {
        const value = await from.readValue();
        if (!value.byteLength) return;
        const text = textOf(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
        if (text !== null) onText(text);
      }
    }).catch(() => {}));
    device.addEventListener("gattserverdisconnected", onLost);
    count.addEventListener("characteristicvaluechanged", drain);
    await count.startNotifications();
    await to.writeValue(wantConfig((Math.random() * 0xfffffff) >>> 0));
    await drain();
    return {
      name: device.name || "Meshtastic",
      send: (text) => to.writeValue(packText(text)),
      close: () => device.gatt.disconnect(),
    };
  }

  return { connect, packText, textOf, fields, wantConfig };
})();
if (typeof module !== "undefined") module.exports = Radio;
