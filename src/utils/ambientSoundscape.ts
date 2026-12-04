import type { CameraState, WeatherModeId } from '../types/explorer';
import { latLngToWorldXZ, sampleCoastalSignedInfo } from '../scene/davaoGeo';

export interface SoundscapeMixWeights {
  oceanSurf: number;
  tropicalRain: number;
  harborHornActivity: number;
  cityAtmosphere: number;
  highlandBreeze: number;
  dominantZoneLabel: string;
}

const PORT_AND_HARBOR_HUBS_XZ: ReadonlyArray<{
  name: string;
  x: number;
  z: number;
  radiusUnits: number;
}> = [
  // Sta. Ana Wharf & Magsaysay Waterfront
  { ...latLngToWorldXZ(7.0768, 125.6272), name: 'Sta. Ana Harbor', radiusUnits: 150 },
  // Sasa Km 11 Ferry Wharf & SIDC Pakiputan Strait Channel
  { ...latLngToWorldXZ(7.1085, 125.6575), name: 'Pakiputan Strait', radiusUnits: 220 },
  // Port of Babak (Samal)
  { ...latLngToWorldXZ(7.1342, 125.6838), name: 'Port of Babak', radiusUnits: 165 },
  // Panabo Wharf & Hijo / Banana Beach Pier
  { ...latLngToWorldXZ(7.3672, 125.8148), name: 'Hijo Bay Pier', radiusUnits: 170 },
];

const URBAN_CENTERS_XZ: ReadonlyArray<{
  name: string;
  x: number;
  z: number;
  radiusUnits: number;
}> = [
  { ...latLngToWorldXZ(7.0695, 125.6095), name: 'Downtown Davao', radiusUnits: 260 },
  { ...latLngToWorldXZ(7.0987, 125.6316), name: 'Lanang & Bajada', radiusUnits: 210 },
  { ...latLngToWorldXZ(7.305, 125.6845), name: 'Panabo City', radiusUnits: 150 },
  { ...latLngToWorldXZ(7.4475, 125.8065), name: 'Tagum City', radiusUnits: 220 },
];

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/**
 * Pure spatial & weather audio mixer (100% deterministic and unit-testable in Node).
 * Computes real-time procedural synthesis weights for ocean surf, tropical rain,
 * maritime harbor horns, urban city murmur, and upland wind.
 */
export function computeSoundscapeWeights(params: {
  lat: number;
  lng: number;
  eyeAltitudeMeters: number;
  weatherMode: WeatherModeId;
}): SoundscapeMixWeights {
  const xz = latLngToWorldXZ(params.lat, params.lng);
  const { shoreSigned } = sampleCoastalSignedInfo(xz.x, xz.z);
  const altM = Math.max(0, params.eyeAltitudeMeters);
  const lowAltFactor = 1 - clamp01((altM - 120) / 950);

  // 1. Ocean surf: strongest over Davao Gulf / Pakiputan Strait or within ~350m of shoreline
  const coastalProximity = 1 - clamp01((shoreSigned - 2.0) / 36.0);
  let oceanSurf = clamp01(coastalProximity * (0.35 + 0.65 * lowAltFactor));
  if (params.weatherMode === 'tropical-rain') {
    oceanSurf = clamp01(oceanSurf * 1.18 + 0.06);
  }

  // 2. Tropical rain: active in Tropical Rain Shower mode
  const tropicalRain = params.weatherMode === 'tropical-rain' ? 0.86 : 0.0;

  // 3. Harbor horns: active near ports, wharves, and Pakiputan Strait ferry lanes
  let harborHornActivity = 0;
  for (const hub of PORT_AND_HARBOR_HUBS_XZ) {
    const d = Math.hypot(xz.x - hub.x, xz.z - hub.z);
    const w = 1 - clamp01(d / hub.radiusUnits);
    if (w > harborHornActivity) harborHornActivity = w;
  }
  harborHornActivity = clamp01(harborHornActivity * (0.4 + 0.6 * lowAltFactor));

  // 4. City atmosphere: warm urban murmur over Downtown, Lanang, Panabo & Tagum
  let cityAtmosphere = 0;
  for (const city of URBAN_CENTERS_XZ) {
    const d = Math.hypot(xz.x - city.x, xz.z - city.z);
    const w = 1 - clamp01(d / city.radiusUnits);
    if (w > cityAtmosphere) cityAtmosphere = w;
  }
  cityAtmosphere = clamp01(
    cityAtmosphere * (0.3 + 0.7 * lowAltFactor) * (params.weatherMode === 'tropical-rain' ? 0.68 : 1.0)
  );

  // 5. Highland & high-altitude trade-wind breeze (Malagos, Eden, Mt. Apo, or high altitude)
  const inHighlandWest = xz.x < -950 ? clamp01((-xz.x - 950) / 900) : 0;
  const altWind = clamp01((altM - 180) / 650);
  const mistBoost = params.weatherMode === 'highland-mist' ? 0.32 : 0;
  const highlandBreeze = clamp01(Math.max(inHighlandWest * 0.78, altWind * 0.65) + mistBoost);

  let dominantZoneLabel = 'Regional Trade Winds';
  if (tropicalRain > 0.5) {
    dominantZoneLabel = oceanSurf > 0.45 ? 'Squall & Coastal Surf' : 'Tropical Rain Shower';
  } else if (harborHornActivity > 0.45) {
    dominantZoneLabel = 'Harbor & Strait Ferries';
  } else if (oceanSurf > 0.5) {
    dominantZoneLabel = 'Davao Gulf Surf';
  } else if (cityAtmosphere > 0.45) {
    dominantZoneLabel = 'City Corridor Hum';
  } else if (highlandBreeze > 0.45) {
    dominantZoneLabel = 'Highland Mist Breeze';
  }

  return {
    oceanSurf,
    tropicalRain,
    harborHornActivity,
    cityAtmosphere,
    highlandBreeze,
    dominantZoneLabel,
  };
}

/**
 * 100% Procedural Web Audio API Ambient Soundscape Synthesizer.
 * Zero external audio files — synthesizes rolling ocean surf, dual-band tropical rain,
 * warm brass maritime harbor horns, urban city murmur, and airy highland wind.
 */
export class AmbientSoundscapeEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private surfGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private cityGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private hornTimer: number | null = null;
  private enabled = false;
  private volume = 0.55;
  private lastWeights: SoundscapeMixWeights = {
    oceanSurf: 0.35,
    tropicalRain: 0,
    harborHornActivity: 0.2,
    cityAtmosphere: 0.4,
    highlandBreeze: 0.15,
    dominantZoneLabel: 'City Corridor Hum',
  };

  public isEnabled(): boolean {
    return this.enabled;
  }

  public getVolume(): number {
    return this.volume;
  }

  public getLastWeights(): SoundscapeMixWeights {
    return this.lastWeights;
  }

  private ensureGraph(): boolean {
    if (typeof window === 'undefined') return false;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return false;

    if (!this.ctx) {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = 0.0001;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Create 4-second seamless pink-tinted procedural noise buffer
      const sampleRate = ctx.sampleRate;
      const length = sampleRate * 4;
      const noiseBuffer = ctx.createBuffer(1, length, sampleRate);
      const out = noiseBuffer.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.963 * b1 + white * 0.2965164;
        b2 = 0.57 * b2 + white * 1.0526913;
        const pink = (b0 + b1 + b2 + white * 0.1848) * 0.16;
        // Crossfade loop seam smoothly over first/last 2048 samples
        out[i] = Math.max(-0.95, Math.min(0.95, pink));
      }
      const fadeLen = 2048;
      for (let i = 0; i < fadeLen; i++) {
        const a = i / fadeLen;
        out[i] = out[i] * a + out[length - fadeLen + i] * (1 - a);
      }

      const makeLoopingNoise = (detuneCents = 0) => {
        const src = ctx.createBufferSource();
        src.buffer = noiseBuffer;
        src.loop = true;
        src.detune.value = detuneCents;
        src.start();
        return src;
      };

      // 1. Ocean Surf: low-pass noise modulated by slow 0.11 Hz wave-swash LFO
      const surfSrc = makeLoopingNoise(-120);
      const surfFilter = ctx.createBiquadFilter();
      surfFilter.type = 'lowpass';
      surfFilter.frequency.value = 285;
      surfFilter.Q.value = 0.85;

      const surfSwashGain = ctx.createGain();
      surfSwashGain.gain.value = 0.55;

      const surfLfo = ctx.createOscillator();
      surfLfo.type = 'sine';
      surfLfo.frequency.value = 0.11;
      const surfLfoDepth = ctx.createGain();
      surfLfoDepth.gain.value = 0.34;
      const surfFilterDepth = ctx.createGain();
      surfFilterDepth.gain.value = 155;
      surfLfo.connect(surfLfoDepth);
      surfLfoDepth.connect(surfSwashGain.gain);
      surfLfo.connect(surfFilterDepth);
      surfFilterDepth.connect(surfFilter.frequency);
      surfLfo.start();

      const surfOut = ctx.createGain();
      surfOut.gain.value = 0;
      surfSrc.connect(surfFilter);
      surfFilter.connect(surfSwashGain);
      surfSwashGain.connect(surfOut);
      surfOut.connect(master);
      this.surfGain = surfOut;

      // 2. Tropical Rain: warm mid-patter + crisp high droplet hiss
      const rainSrcA = makeLoopingNoise(40);
      const rainMid = ctx.createBiquadFilter();
      rainMid.type = 'bandpass';
      rainMid.frequency.value = 1050;
      rainMid.Q.value = 0.65;

      const rainSrcB = makeLoopingNoise(210);
      const rainHigh = ctx.createBiquadFilter();
      rainHigh.type = 'highpass';
      rainHigh.frequency.value = 2900;

      const rainOut = ctx.createGain();
      rainOut.gain.value = 0;
      const rainHighScale = ctx.createGain();
      rainHighScale.gain.value = 0.32;

      rainSrcA.connect(rainMid);
      rainMid.connect(rainOut);
      rainSrcB.connect(rainHigh);
      rainHigh.connect(rainHighScale);
      rainHighScale.connect(rainOut);
      rainOut.connect(master);
      this.rainGain = rainOut;

      // 3. City Atmosphere: warm low-mid urban traffic & waterfront hum
      const citySrc = makeLoopingNoise(-260);
      const cityFilter = ctx.createBiquadFilter();
      cityFilter.type = 'lowpass';
      cityFilter.frequency.value = 175;
      cityFilter.Q.value = 0.7;
      const cityOut = ctx.createGain();
      cityOut.gain.value = 0;
      citySrc.connect(cityFilter);
      cityFilter.connect(cityOut);
      cityOut.connect(master);
      this.cityGain = cityOut;

      // 4. Highland & Trade-Wind Breeze: airy resonant wind swept gently
      const windSrc = makeLoopingNoise(90);
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 480;
      windFilter.Q.value = 2.4;

      const windLfo = ctx.createOscillator();
      windLfo.type = 'sine';
      windLfo.frequency.value = 0.068;
      const windLfoDepth = ctx.createGain();
      windLfoDepth.gain.value = 170;
      windLfo.connect(windLfoDepth);
      windLfoDepth.connect(windFilter.frequency);
      windLfo.start();

      const windOut = ctx.createGain();
      windOut.gain.value = 0;
      windSrc.connect(windFilter);
      windFilter.connect(windOut);
      windOut.connect(master);
      this.windGain = windOut;
    }

    return true;
  }

  private scheduleNextHarborHorn(): void {
    if (this.hornTimer !== null) {
      window.clearTimeout(this.hornTimer);
      this.hornTimer = null;
    }
    if (!this.enabled) return;

    const delayMs = 8500 + Math.random() * 8500;
    this.hornTimer = window.setTimeout(() => {
      if (!this.enabled) return;
      if (this.lastWeights.harborHornActivity >= 0.22) {
        this.triggerHarborHorn(this.lastWeights.harborHornActivity);
      }
      this.scheduleNextHarborHorn();
    }, delayMs);
  }

  public triggerHarborHorn(strength = 0.5): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const baseFreq = Math.random() > 0.5 ? 98.0 : 110.0; // Distant G2 or A2 ship horn
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(baseFreq, now);
    osc2.frequency.setValueAtTime(baseFreq * 1.498, now); // Warm maritime fifth

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(320, now);
    lp.Q.setValueAtTime(1.1, now);

    const env = this.ctx.createGain();
    const peak = Math.min(0.11, 0.035 + strength * 0.075);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + 0.55);
    env.gain.setValueAtTime(peak * 0.92, now + 1.85);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 3.25);

    osc1.connect(lp);
    osc2.connect(lp);
    lp.connect(env);
    env.connect(this.masterGain);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 3.35);
    osc2.stop(now + 3.35);
  }

  private applyMixGains(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const w = this.lastWeights;
    const masterTarget = this.enabled ? Math.max(0.0001, this.volume * 0.55) : 0.0001;
    this.masterGain.gain.setTargetAtTime(masterTarget, now, 0.18);
    this.surfGain?.gain.setTargetAtTime(w.oceanSurf * 0.36, now, 0.35);
    this.rainGain?.gain.setTargetAtTime(w.tropicalRain * 0.42, now, 0.35);
    this.cityGain?.gain.setTargetAtTime(w.cityAtmosphere * 0.24, now, 0.35);
    this.windGain?.gain.setTargetAtTime(w.highlandBreeze * 0.26, now, 0.35);
  }

  public setEnabled(next: boolean): boolean {
    if (next) {
      if (!this.ensureGraph() || !this.ctx) return false;
      this.enabled = true;
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.applyMixGains();
      this.scheduleNextHarborHorn();
      return true;
    } else {
      this.enabled = false;
      if (this.hornTimer !== null) {
        window.clearTimeout(this.hornTimer);
        this.hornTimer = null;
      }
      if (this.ctx && this.masterGain) {
        this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.12);
      }
      return false;
    }
  }

  public setVolume(vol01: number): void {
    this.volume = clamp01(vol01);
    this.applyMixGains();
  }

  public updateFromCamera(
    camera: CameraState,
    weatherMode: WeatherModeId
  ): SoundscapeMixWeights {
    this.lastWeights = computeSoundscapeWeights({
      lat: camera.center.lat,
      lng: camera.center.lng,
      eyeAltitudeMeters: camera.eyeAltitudeMeters ?? camera.center.altitude + 60,
      weatherMode,
    });
    if (this.enabled) {
      this.applyMixGains();
    }
    return this.lastWeights;
  }

  public dispose(): void {
    this.setEnabled(false);
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
