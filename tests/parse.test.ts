import { describe, it, expect } from 'vitest'
import { parseWindow } from '../src/parse'

describe('parseWindow', () => {
  it('parses milliseconds', () => {
    expect(parseWindow('500ms')).toBe(500)
    expect(parseWindow('1ms')).toBe(1)
  })

  it('parses seconds', () => {
    expect(parseWindow('1s')).toBe(1_000)
    expect(parseWindow('30s')).toBe(30_000)
  })

  it('parses minutes', () => {
    expect(parseWindow('1m')).toBe(60_000)
    expect(parseWindow('5m')).toBe(300_000)
  })

  it('parses hours', () => {
    expect(parseWindow('1h')).toBe(3_600_000)
    expect(parseWindow('24h')).toBe(86_400_000)
  })

  it('parses days', () => {
    expect(parseWindow('1d')).toBe(86_400_000)
    expect(parseWindow('7d')).toBe(604_800_000)
  })

  it('accepts a raw number (already milliseconds)', () => {
    expect(parseWindow(60_000)).toBe(60_000)
    expect(parseWindow(1)).toBe(1)
  })

  it('handles decimal values', () => {
    expect(parseWindow('1.5s')).toBe(1_500)
    expect(parseWindow('0.5m')).toBe(30_000)
  })

  it('throws on unknown unit', () => {
    expect(() => parseWindow('1x')).toThrow('Invalid window')
    expect(() => parseWindow('1week')).toThrow('Invalid window')
  })

  it('throws on missing unit', () => {
    expect(() => parseWindow('60')).toThrow('Invalid window')
  })

  it('throws on non-positive number', () => {
    expect(() => parseWindow(-1)).toThrow()
    expect(() => parseWindow(0)).toThrow()
  })
})
