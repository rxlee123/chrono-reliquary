#!/usr/bin/env python3
"""Synthesize a lush 35-second cinematic celesta/pad soundtrack synced to CHRONO RELIQUARY."""
import math
import struct
import wave
from pathlib import Path

SAMPLE_RATE = 44100
DURATION = 35.0
NUM_SAMPLES = int(SAMPLE_RATE * DURATION)
OUT_WAV = Path(__file__).resolve().parents[1] / ".tmp/chrono-soundtrack.wav"


def add_tone(buf: list[float], start_s: float, dur_s: float, freq: float, amp: float, attack: float = 0.015, rich: bool = True) -> None:
    i0 = max(0, int(start_s * SAMPLE_RATE))
    i1 = min(NUM_SAMPLES, int((start_s + dur_s) * SAMPLE_RATE))
    for i in range(i0, i1):
        t = (i - i0) / SAMPLE_RATE
        env = min(1.0, t / max(attack, 0.001)) * math.exp(-t * (3.2 / max(dur_s, 0.2)))
        s = math.sin(2 * math.pi * freq * t)
        if rich:
            s += 0.35 * math.sin(2 * math.pi * freq * 2.0 * t) * math.exp(-t * 2.5)
            s += 0.14 * math.sin(2 * math.pi * freq * 3.0 * t) * math.exp(-t * 4.5)
        buf[i] += s * env * amp


def add_pad(buf: list[float], start_s: float, dur_s: float, freqs: list[float], amp: float) -> None:
    i0 = max(0, int(start_s * SAMPLE_RATE))
    i1 = min(NUM_SAMPLES, int((start_s + dur_s) * SAMPLE_RATE))
    for i in range(i0, i1):
        t = (i - i0) / SAMPLE_RATE
        fade_in = min(1.0, t / 1.4)
        fade_out = min(1.0, (dur_s - t) / 1.8)
        env = max(0.0, fade_in * fade_out)
        val = 0.0
        for idx, f in enumerate(freqs):
            detune = 1.0 + (idx - 1) * 0.0025
            val += math.sin(2 * math.pi * f * detune * t) * (0.65 + 0.35 * math.sin(2 * math.pi * 0.25 * t + idx))
        buf[i] += (val / max(len(freqs), 1)) * env * amp


def main() -> None:
    buf = [0.0] * NUM_SAMPLES

    # Warm twilight celestial pad progression (D minor -> Bb maj7 -> F maj7 -> A7sus4 -> D major Awakening!)
    add_pad(buf, 0.0, 9.5, [146.83, 220.0, 261.63, 329.63], 0.16)
    add_pad(buf, 8.2, 6.8, [116.54, 174.61, 220.0, 293.66], 0.17)
    add_pad(buf, 14.0, 6.8, [174.61, 220.0, 261.63, 329.63], 0.18)
    add_pad(buf, 19.6, 15.4, [146.83, 220.0, 293.66, 369.99, 440.0], 0.22)

    # Gentle celesta clockwork pulse (0-8s)
    pulse_notes = [587.33, 659.25, 880.0, 783.99, 659.25, 587.33, 523.25, 659.25]
    for k in range(12):
        add_tone(buf, 0.6 + k * 0.62, 1.1, pulse_notes[k % len(pulse_notes)], 0.085)

    # 8.05s: Star-Map Relief North Alignment Chime!
    for idx, f in enumerate([392.0, 493.88, 587.33, 783.99, 1174.66]):
        add_tone(buf, 8.05 + idx * 0.08, 1.8, f, 0.14)

    # 9.6s, 11.2s, 12.8s: Three Harmonic Astrolabe Rings
    for idx, chord in enumerate([[329.63, 493.88, 659.25], [392.0, 587.33, 783.99], [440.0, 659.25, 880.0, 1318.5]]):
        t0 = 9.6 + idx * 1.6
        for j, f in enumerate(chord):
            add_tone(buf, t0 + j * 0.06, 1.6, f, 0.13)

    # 14.2-19.6s: Magnetic assembly ascending crystalline arpeggio
    arp = [293.66, 369.99, 440.0, 587.33, 659.25, 739.99, 880.0, 987.77, 1174.66]
    for idx, f in enumerate(arp):
        add_tone(buf, 14.3 + idx * 0.58, 1.35, f, 0.13)

    # 20.0s: Awakening Grand Chord!
    for idx, f in enumerate([146.83, 293.66, 440.0, 587.33, 739.99, 880.0, 1174.66]):
        add_tone(buf, 20.0 + idx * 0.07, 3.2, f, 0.14)

    # 21.8-28.2s: Explode View crystalline shimmer bells
    shimmer = [880.0, 1174.66, 1318.51, 1479.98, 1174.66, 987.77, 880.0, 739.99]
    for idx, f in enumerate(shimmer):
        add_tone(buf, 21.8 + idx * 0.78, 1.4, f, 0.09)

    # 29.0, 30.4, 31.8, 33.4s: Shader Inspector transition pings
    for t0, f in [(29.0, 587.33), (30.4, 739.99), (31.8, 880.0), (33.4, 1174.66)]:
        add_tone(buf, t0, 1.6, f, 0.12)
        add_tone(buf, t0 + 0.06, 1.8, f * 1.5, 0.08)

    # Soft normalize & fade-out tail
    peak = max((abs(x) for x in buf), default=1.0)
    scale = 0.88 / max(peak, 0.001)
    OUT_WAV.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(OUT_WAV), "w") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        frames = bytearray()
        for i, sample in enumerate(buf):
            tail = 1.0
            rem = (NUM_SAMPLES - i) / SAMPLE_RATE
            if rem < 1.2:
                tail = max(0.0, rem / 1.2)
            val = max(-1.0, min(1.0, sample * scale * tail))
            frames.extend(struct.pack("<h", int(val * 32767)))
        wf.writeframes(bytes(frames))
    print(f"Wrote {OUT_WAV} ({OUT_WAV.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
