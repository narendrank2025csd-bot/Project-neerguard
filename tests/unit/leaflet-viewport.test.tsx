// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TN_BOUNDS } from '../../shared/geographic-intelligence.ts';
import { DEFAULT_LAYER_VISIBILITY } from '../../src/features/geographic-intelligence/useGeographicIntelligence.ts';
import { getMessages } from '../../src/i18n/index.ts';

const leafletMocks = vi.hoisted(() => {
  const eventHandlers = new Map<string, Array<() => void>>();
  const mapInstance = {
    invalidateSize: vi.fn(),
    fitBounds: vi.fn(),
    getBounds: vi.fn(() => ({
      getWest: () => 80.2,
      getSouth: () => 13.0,
      getEast: () => 80.4,
      getNorth: () => 13.2,
    })),
    on: vi.fn((event: string, fn: () => void) => {
      const list = eventHandlers.get(event) ?? [];
      list.push(fn);
      eventHandlers.set(event, list);
    }),
    off: vi.fn((event: string, fn: () => void) => {
      const list = eventHandlers.get(event) ?? [];
      eventHandlers.set(
        event,
        list.filter((h) => h !== fn),
      );
    }),
    remove: vi.fn(),
    emit(event: string) {
      for (const fn of eventHandlers.get(event) ?? []) fn();
    },
    resetHandlers() {
      eventHandlers.clear();
    },
  };

  const layerGroup = {
    addTo: vi.fn(() => layerGroup),
    clearLayers: vi.fn(),
    addLayer: vi.fn(),
  };

  const tileLayer = {
    on: vi.fn(() => tileLayer),
    addTo: vi.fn(() => tileLayer),
  };

  const mapFactory = vi.fn(() => mapInstance);
  const latLngBounds = vi.fn((a: [number, number], b: [number, number]) => ({ a, b }));

  return {
    mapInstance,
    layerGroup,
    tileLayer,
    mapFactory,
    latLngBounds,
  };
});

vi.mock('leaflet', () => ({
  default: {
    map: leafletMocks.mapFactory,
    tileLayer: vi.fn(() => leafletMocks.tileLayer),
    layerGroup: vi.fn(() => leafletMocks.layerGroup),
    latLngBounds: leafletMocks.latLngBounds,
    polygon: vi.fn(),
    polyline: vi.fn(),
    circleMarker: vi.fn(),
    marker: vi.fn(),
    divIcon: vi.fn(),
  },
}));

vi.mock('leaflet/dist/leaflet.css', () => ({}));

import { LeafletMapCanvas } from '../../src/features/geographic-intelligence/LeafletMapCanvas.tsx';

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  callback: ResizeObserverCallback;
  observed: Element[] = [];
  disconnected = false;

  constructor(cb: ResizeObserverCallback) {
    this.callback = cb;
    FakeResizeObserver.instances.push(this);
  }
  observe(target: Element) {
    this.observed.push(target);
  }
  unobserve() {}
  disconnect() {
    this.disconnected = true;
  }
  trigger() {
    this.callback([] as ResizeObserverEntry[], this as unknown as ResizeObserver);
  }
}

function setContainerSize(el: HTMLElement, width: number, height: number) {
  Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => width });
  Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => height });
}

describe('LeafletMapCanvas viewport invalidation (Stage 9 Issue 6)', () => {
  const originalResizeObserver = globalThis.ResizeObserver;
  const originalRaf = globalThis.requestAnimationFrame;
  const originalCancelRaf = globalThis.cancelAnimationFrame;

  beforeEach(() => {
    vi.useFakeTimers();
    FakeResizeObserver.instances = [];
    globalThis.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) =>
      setTimeout(() => cb(Date.now()), 0) as unknown as number) as typeof requestAnimationFrame;
    globalThis.cancelAnimationFrame = ((id: number) =>
      clearTimeout(id as unknown as ReturnType<typeof setTimeout>)) as typeof cancelAnimationFrame;

    leafletMocks.mapFactory.mockClear();
    leafletMocks.mapInstance.invalidateSize.mockClear();
    leafletMocks.mapInstance.fitBounds.mockClear();
    leafletMocks.mapInstance.remove.mockClear();
    leafletMocks.mapInstance.on.mockClear();
    leafletMocks.mapInstance.off.mockClear();
    leafletMocks.mapInstance.resetHandlers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    globalThis.ResizeObserver = originalResizeObserver;
    globalThis.requestAnimationFrame = originalRaf;
    globalThis.cancelAnimationFrame = originalCancelRaf;
  });

  const baseProps = () => ({
    defaultBounds: TN_BOUNDS,
    districts: [],
    zones: [],
    pipelines: [],
    assets: [],
    meters: [],
    hotspots: [],
    waterOverlays: [],
    overlayMetric: 'NRW_PCT' as const,
    layers: DEFAULT_LAYER_VISIBILITY,
    locale: 'en' as const,
    zoomTrigger: 0,
    visible: true,
    t: getMessages('en'),
    onSelectFeature: vi.fn(),
    onBoundsChange: vi.fn(),
  });

  it('invalidates size on mount, ResizeObserver, window resize, and tab return without remounting', () => {
    const props = baseProps();
    const { container, rerender, unmount } = render(<LeafletMapCanvas {...props} />);
    const mapDiv = container.querySelector('[aria-label]') as HTMLElement;
    setContainerSize(mapDiv, 800, 500);

    expect(leafletMocks.mapFactory).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(leafletMocks.mapInstance.invalidateSize).toHaveBeenCalledWith({
      animate: false,
      pan: false,
    });
    const afterMountCalls = leafletMocks.mapInstance.invalidateSize.mock.calls.length;

    // ResizeObserver notification (e.g. sidebar collapse/expand)
    act(() => {
      FakeResizeObserver.instances[0].trigger();
      vi.advanceTimersByTime(250);
    });
    expect(leafletMocks.mapInstance.invalidateSize.mock.calls.length).toBeGreaterThan(
      afterMountCalls,
    );
    const afterResizeCalls = leafletMocks.mapInstance.invalidateSize.mock.calls.length;

    // Window resize
    act(() => {
      window.dispatchEvent(new Event('resize'));
      vi.advanceTimersByTime(250);
    });
    expect(leafletMocks.mapInstance.invalidateSize.mock.calls.length).toBeGreaterThan(
      afterResizeCalls,
    );
    const afterWindowResizeCalls = leafletMocks.mapInstance.invalidateSize.mock.calls.length;

    // Tab switch hidden -> visible must NOT recreate or remove the map
    rerender(<LeafletMapCanvas {...props} visible={false} />);
    rerender(<LeafletMapCanvas {...props} visible={true} />);
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(leafletMocks.mapFactory).toHaveBeenCalledTimes(1);
    expect(leafletMocks.mapInstance.remove).not.toHaveBeenCalled();
    expect(leafletMocks.mapInstance.invalidateSize.mock.calls.length).toBeGreaterThan(
      afterWindowResizeCalls,
    );

    // Cleanup on unmount
    const removeListenerSpy = vi.spyOn(window, 'removeEventListener');
    unmount();
    expect(FakeResizeObserver.instances[0].disconnected).toBe(true);
    expect(removeListenerSpy).toHaveBeenCalledWith('resize', expect.any(Function));
    expect(leafletMocks.mapInstance.remove).toHaveBeenCalledTimes(1);
  });

  it('defers initial fitBounds while container is 0x0 and suppresses spurious onBoundsChange during invalidation', () => {
    const props = baseProps();
    const { container, rerender } = render(<LeafletMapCanvas {...props} visible={false} />);
    const mapDiv = container.querySelector('[aria-label]') as HTMLElement;
    setContainerSize(mapDiv, 0, 0);

    // Even after mount timers fire at 0x0, fitBounds/invalidateSize wait for non-zero dimensions
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(leafletMocks.mapInstance.invalidateSize).not.toHaveBeenCalled();

    // Container becomes visible with usable dimensions
    setContainerSize(mapDiv, 900, 520);
    rerender(<LeafletMapCanvas {...props} visible={true} />);
    act(() => {
      // Flush scheduled rAF (runs invalidateSize + fitBounds and starts 60ms suppression window)
      vi.advanceTimersByTime(10);
      leafletMocks.mapInstance.emit('moveend');
      vi.advanceTimersByTime(250);
    });
    expect(leafletMocks.mapInstance.invalidateSize).toHaveBeenCalled();
    expect(leafletMocks.mapInstance.fitBounds).toHaveBeenCalled();
    expect(props.onBoundsChange).not.toHaveBeenCalled();
  });
});
