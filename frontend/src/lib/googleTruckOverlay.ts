import { getTruckTransformForAngle, type LatLngPoint } from './truckMotion';

export interface TruckOverlayOptions {
  shipmentId: string;
  position: LatLngPoint;
  angleDeg: number;
  delayed: boolean;
  focused: boolean;
  isMoving: boolean;
  showLabel: boolean;
  tooltip: string;
  onClick?: () => void;
}

export interface TruckOverlayHandle {
  update: (next: Partial<TruckOverlayOptions> & { position: LatLngPoint; angleDeg: number }) => void;
  destroy: () => void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function createSvgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, v);
  }
  return el;
}

export function createGoogleMapsTruckOverlay(
  map: google.maps.Map,
  initial: TruckOverlayOptions,
): TruckOverlayHandle | null {
  const gMaps = window.google?.maps;
  if (!gMaps?.OverlayView) return null;

  let currentOpts = { ...initial };

  class TruckOverlay extends gMaps.OverlayView {
    private root: HTMLDivElement | null = null;
    private badgeWrap: HTMLDivElement | null = null;
    private ringEl: HTMLSpanElement | null = null;
    private svgEl: SVGSVGElement | null = null;
    private cargoRect: SVGRectElement | null = null;
    private cargoStripe: SVGLineElement | null = null;
    private cabPath: SVGPathElement | null = null;
    private headlight: SVGCircleElement | null = null;
    private speedLine1: SVGLineElement | null = null;
    private speedLine2: SVGLineElement | null = null;
    private wheel1Hub: SVGCircleElement | null = null;
    private wheel2Hub: SVGCircleElement | null = null;
    private labelEl: HTMLSpanElement | null = null;

    onAdd() {
      const root = document.createElement('div');
      root.style.position = 'absolute';
      root.style.transform = 'translate(-50%, -50%)';
      root.style.pointerEvents = 'auto';
      root.style.cursor = 'pointer';
      root.style.userSelect = 'none';
      root.title = currentOpts.tooltip;

      root.addEventListener('click', (e) => {
        e.stopPropagation();
        currentOpts.onClick?.();
      });

      const badgeWrap = document.createElement('div');
      badgeWrap.style.display = 'flex';
      badgeWrap.style.flexDirection = 'column';
      badgeWrap.style.alignItems = 'center';
      badgeWrap.style.transition = 'transform 160ms ease';

      const iconBox = document.createElement('div');
      iconBox.style.position = 'relative';
      iconBox.style.width = '38px';
      iconBox.style.height = '26px';
      iconBox.style.display = 'flex';
      iconBox.style.alignItems = 'center';
      iconBox.style.justifyContent = 'center';

      const ringEl = document.createElement('span');
      ringEl.style.position = 'absolute';
      ringEl.style.inset = '-4px';
      ringEl.style.borderRadius = '9999px';
      ringEl.style.pointerEvents = 'none';

      const svg = createSvgEl('svg', {
        viewBox: '0 0 38 24',
        width: '36',
        height: '24',
        'aria-hidden': 'true',
      });
      svg.style.position = 'relative';
      svg.style.zIndex = '2';
      svg.style.overflow = 'visible';
      svg.style.filter = 'drop-shadow(0 2px 4px rgba(15,23,42,0.4))';

      const speedLine1 = createSvgEl('line', {
        x1: '-6',
        y1: '8.5',
        x2: '0.5',
        y2: '8.5',
        'stroke-width': '1.6',
        'stroke-linecap': 'round',
      });
      const speedLine2 = createSvgEl('line', {
        x1: '-8',
        y1: '13',
        x2: '-0.5',
        y2: '13',
        'stroke-width': '1.4',
        'stroke-linecap': 'round',
      });

      const cargoRect = createSvgEl('rect', {
        x: '2',
        y: '4',
        width: '21',
        height: '13',
        rx: '2.2',
        stroke: '#FFFFFF',
        'stroke-width': '1.5',
      });
      const cargoStripe = createSvgEl('line', {
        x1: '5.5',
        y1: '8.5',
        x2: '19.5',
        y2: '8.5',
        'stroke-width': '1.5',
        'stroke-linecap': 'round',
      });
      const cabPath = createSvgEl('path', {
        d: 'M23 7.5 H29.5 L33.5 11.5 V17 H23 Z',
        stroke: '#FFFFFF',
        'stroke-width': '1.5',
        'stroke-linejoin': 'round',
      });
      const windshield = createSvgEl('path', {
        d: 'M24.8 9.2 H28.8 L31.6 12 H24.8 Z',
        fill: '#F5F1E8',
      });
      const headlight = createSvgEl('circle', {
        cx: '34.2',
        cy: '14',
        r: '1.4',
      });

      const wheel1Tire = createSvgEl('circle', {
        cx: '9.5',
        cy: '18',
        r: '3',
        fill: '#1C241E',
        stroke: '#FFFFFF',
        'stroke-width': '1.3',
      });
      const wheel1Hub = createSvgEl('circle', {
        cx: '9.5',
        cy: '18',
        r: '1',
      });
      const wheel2Tire = createSvgEl('circle', {
        cx: '28',
        cy: '18',
        r: '3',
        fill: '#1C241E',
        stroke: '#FFFFFF',
        'stroke-width': '1.3',
      });
      const wheel2Hub = createSvgEl('circle', {
        cx: '28',
        cy: '18',
        r: '1',
      });

      svg.append(
        speedLine1,
        speedLine2,
        cargoRect,
        cargoStripe,
        cabPath,
        windshield,
        headlight,
        wheel1Tire,
        wheel1Hub,
        wheel2Tire,
        wheel2Hub,
      );

      iconBox.append(ringEl, svg);

      const labelEl = document.createElement('span');
      labelEl.style.marginTop = '2px';
      labelEl.style.padding = '1px 5px';
      labelEl.style.borderRadius = '4px';
      labelEl.style.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, monospace';
      labelEl.style.fontSize = '10px';
      labelEl.style.fontWeight = '700';
      labelEl.style.lineHeight = '1.25';
      labelEl.style.whiteSpace = 'nowrap';
      labelEl.style.boxShadow = '0 1px 3px rgba(0,0,0,0.28)';

      badgeWrap.append(iconBox, labelEl);
      root.append(badgeWrap);

      this.root = root;
      this.badgeWrap = badgeWrap;
      this.ringEl = ringEl;
      this.svgEl = svg;
      this.cargoRect = cargoRect;
      this.cargoStripe = cargoStripe;
      this.cabPath = cabPath;
      this.headlight = headlight;
      this.speedLine1 = speedLine1;
      this.speedLine2 = speedLine2;
      this.wheel1Hub = wheel1Hub;
      this.wheel2Hub = wheel2Hub;
      this.labelEl = labelEl;

      this.applyVisualState();

      const panes = this.getPanes();
      panes?.overlayMouseTarget.appendChild(root);
    }

    applyVisualState() {
      if (!this.root || !this.svgEl || !this.badgeWrap) return;

      const { shipmentId, delayed, focused, isMoving, angleDeg, showLabel, tooltip } =
        currentOpts;
      const bodyColor = delayed ? '#DC2626' : focused ? '#183D32' : '#285B48';
      const accentColor = delayed ? '#FEE2E2' : '#D6A84B';
      const ringColor = delayed
        ? 'rgba(220,38,38,0.24)'
        : focused
          ? 'rgba(214,168,75,0.42)'
          : 'rgba(24,61,50,0.18)';

      this.root.style.zIndex = focused ? '60' : delayed ? '45' : '30';
      this.root.title = tooltip;
      this.badgeWrap.style.transform = `scale(${focused ? 1.18 : 0.94})`;

      if (this.ringEl) {
        this.ringEl.style.display = isMoving ? 'block' : 'none';
        this.ringEl.style.background = ringColor;
        this.ringEl.style.boxShadow = focused
          ? '0 0 0 2px rgba(255,255,255,0.92)'
          : '0 0 0 1.5px rgba(255,255,255,0.75)';
      }

      this.svgEl.style.transform = getTruckTransformForAngle(angleDeg);

      this.cargoRect?.setAttribute('fill', bodyColor);
      this.cabPath?.setAttribute('fill', bodyColor);
      this.cargoStripe?.setAttribute('stroke', accentColor);
      this.headlight?.setAttribute('fill', accentColor);
      this.wheel1Hub?.setAttribute('fill', accentColor);
      this.wheel2Hub?.setAttribute('fill', accentColor);

      if (this.speedLine1 && this.speedLine2) {
        this.speedLine1.setAttribute('stroke', accentColor);
        this.speedLine2.setAttribute('stroke', accentColor);
        this.speedLine1.style.display = isMoving ? 'inline' : 'none';
        this.speedLine2.style.display = isMoving ? 'inline' : 'none';
      }

      if (this.labelEl) {
        this.labelEl.textContent = shipmentId;
        this.labelEl.style.display = showLabel ? 'inline-block' : 'none';
        this.labelEl.style.background = delayed ? '#991B1B' : '#183D32';
        this.labelEl.style.color = '#F5F1E8';
        this.labelEl.style.border = `1px solid ${delayed ? '#FCA5A5' : '#D6A84B'}`;
      }
    }

    draw() {
      if (!this.root) return;
      const projection = this.getProjection();
      if (!projection) return;
      const point = projection.fromLatLngToDivPixel(
        new gMaps.LatLng(currentOpts.position.lat, currentOpts.position.lng),
      );
      if (!point) return;
      this.root.style.left = `${point.x}px`;
      this.root.style.top = `${point.y}px`;
    }

    onRemove() {
      if (this.root?.parentNode) {
        this.root.parentNode.removeChild(this.root);
      }
      this.root = null;
    }
  }

  const overlay = new TruckOverlay();
  overlay.setMap(map);

  return {
    update(next) {
      currentOpts = { ...currentOpts, ...next };
      overlay.applyVisualState();
      overlay.draw();
    },
    destroy() {
      overlay.setMap(null);
    },
  };
}
