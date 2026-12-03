import { useCallback, useSyncExternalStore } from 'react';

/**
 * Optional BLE heart-rate monitor via Web Bluetooth (GATT `heart_rate` service).
 * The connection lives in a module-level store so it survives closing/reopening the player.
 * On unsupported browsers (iOS Safari, Firefox) `supported` is false and UI should hide itself.
 */

// Minimal Web Bluetooth typings (not shipped in TS DOM lib)
interface BleCharacteristic extends EventTarget {
  value: DataView | null;
  startNotifications(): Promise<BleCharacteristic>;
  stopNotifications(): Promise<BleCharacteristic>;
}
interface BleService {
  getCharacteristic(name: string): Promise<BleCharacteristic>;
}
interface BleGattServer {
  connected: boolean;
  connect(): Promise<BleGattServer>;
  disconnect(): void;
  getPrimaryService(name: string): Promise<BleService>;
}
interface BleDevice extends EventTarget {
  name?: string;
  gatt?: BleGattServer;
}
interface BluetoothLike {
  requestDevice(options: { filters: Array<{ services: string[] }> }): Promise<BleDevice>;
}

export type HeartRateStatus = 'unsupported' | 'idle' | 'connecting' | 'connected' | 'error';

interface HeartRateState {
  status: HeartRateStatus;
  bpm: number | null;
  deviceName: string | null;
  error: string | null;
}

function getBluetooth(): BluetoothLike | null {
  if (typeof navigator === 'undefined') return null;
  const bt = (navigator as unknown as { bluetooth?: BluetoothLike }).bluetooth;
  return bt && typeof bt.requestDevice === 'function' ? bt : null;
}

export const isHeartRateSupported = (): boolean =>
  typeof window !== 'undefined' && window.isSecureContext && getBluetooth() !== null;

let state: HeartRateState = {
  status: isHeartRateSupported() ? 'idle' : 'unsupported',
  bpm: null,
  deviceName: null,
  error: null,
};
const listeners = new Set<() => void>();
let device: BleDevice | null = null;
let characteristic: BleCharacteristic | null = null;

function setState(patch: Partial<HeartRateState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Parses the Heart Rate Measurement characteristic (0x2A37). */
export function parseHeartRate(value: DataView): number {
  const flags = value.getUint8(0);
  const is16Bit = (flags & 0x01) === 0x01;
  return is16Bit ? value.getUint16(1, true) : value.getUint8(1);
}

function handleMeasurement(event: Event) {
  const target = event.target as BleCharacteristic | null;
  if (!target?.value) return;
  const bpm = parseHeartRate(target.value);
  if (bpm > 0 && bpm < 255) setState({ bpm });
}

function handleDisconnect() {
  characteristic?.removeEventListener('characteristicvaluechanged', handleMeasurement);
  characteristic = null;
  setState({ status: 'idle', bpm: null });
}

async function connect(): Promise<void> {
  const bt = getBluetooth();
  if (!bt) {
    setState({ status: 'unsupported' });
    return;
  }
  setState({ status: 'connecting', error: null });
  try {
    device = await bt.requestDevice({ filters: [{ services: ['heart_rate'] }] });
    device.addEventListener('gattserverdisconnected', handleDisconnect);
    const server = await device.gatt?.connect();
    if (!server) throw new Error('GATT 서버에 연결할 수 없습니다.');
    const service = await server.getPrimaryService('heart_rate');
    characteristic = await service.getCharacteristic('heart_rate_measurement');
    characteristic.addEventListener('characteristicvaluechanged', handleMeasurement);
    await characteristic.startNotifications();
    setState({ status: 'connected', deviceName: device.name ?? '심박계', error: null });
  } catch (err) {
    const cancelled = err instanceof DOMException && err.name === 'NotFoundError';
    setState({
      status: cancelled ? 'idle' : 'error',
      error: cancelled ? null : err instanceof Error ? err.message : '연결 실패',
      bpm: null,
    });
  }
}

function disconnect(): void {
  try {
    characteristic?.removeEventListener('characteristicvaluechanged', handleMeasurement);
    device?.removeEventListener('gattserverdisconnected', handleDisconnect);
    if (device?.gatt?.connected) device.gatt.disconnect();
  } catch {
    // ignore
  }
  device = null;
  characteristic = null;
  setState({ status: isHeartRateSupported() ? 'idle' : 'unsupported', bpm: null, deviceName: null });
}

/** Snapshot getter usable outside React (e.g. sampling inside timers). */
export function getHeartRateSnapshot(): HeartRateState {
  return state;
}

export function useHeartRateMonitor() {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => state,
    () => state
  );
  const connectCb = useCallback(() => void connect(), []);
  const disconnectCb = useCallback(() => disconnect(), []);
  return {
    ...snapshot,
    supported: snapshot.status !== 'unsupported',
    connect: connectCb,
    disconnect: disconnectCb,
  };
}
