import { describe, expect, it } from 'vitest';
import { distanceInMetres, staffDay, type StaffDayFacts } from '../../src/lib/staffDay.js';

/** 9:00 to 15:00, ten minutes' grace, under four hours is half a day. */
const RULES = {
  dayStartMinute: 540,
  dayEndMinute: 900,
  graceMinutes: 10,
  halfDayMinutes: 240,
  weeklyOff: [0],
};

/** An instant on the school's clock (IST) on Tuesday 15 December 2026. */
const at = (time: string, date = '2026-12-15') => new Date(`${date}T${time}:00+05:30`);
const IN = (time: string) => ({ kind: 'IN' as const, at: at(time) });
const OUT = (time: string) => ({ kind: 'OUT' as const, at: at(time) });

const day = (over: Partial<StaffDayFacts> = {}) =>
  staffDay({
    date: '2026-12-15',
    now: at('12:00', '2026-12-17'),
    rules: RULES,
    countedFrom: '2026-12-01',
    punches: [],
    mark: null,
    leave: null,
    holiday: null,
    ...over,
  });

describe('a staff member’s day', () => {
  it('is present for a full day, in on time', () => {
    const d = day({ punches: [IN('09:05'), OUT('15:01')] });
    expect(d).toMatchObject({ status: 'PRESENT', late: false, leftEarly: false });
    expect(d.workedMinutes).toBe(356);
  });

  it('is late only past the grace', () => {
    expect(day({ punches: [IN('09:10'), OUT('15:00')] }).late).toBe(false);
    expect(day({ punches: [IN('09:11'), OUT('15:00')] }).late).toBe(true);
  });

  it('says when they left early', () => {
    expect(day({ punches: [IN('09:00'), OUT('14:30')] })).toMatchObject({
      status: 'PRESENT',
      leftEarly: true,
    });
  });

  it('is half a day under the school’s minimum', () => {
    expect(day({ punches: [IN('09:00'), OUT('12:59')] }).status).toBe('HALF_DAY');
    expect(day({ punches: [IN('09:00'), OUT('13:00')] }).status).toBe('PRESENT');
  });

  it('adds up several sessions in one day', () => {
    const d = day({ punches: [IN('09:00'), OUT('11:00'), IN('12:00'), OUT('15:00')] });
    expect(d.workedMinutes).toBe(300);
    expect(d.status).toBe('PRESENT');
  });

  it('is missing its check-out once the day is past, not while they are at school', () => {
    expect(day({ punches: [IN('09:00')] }).status).toBe('MISSING_CHECK_OUT');
    expect(day({ punches: [IN('09:00')], now: at('11:00') }).status).toBe('PRESENT');
  });

  it('does not call it half a day while the school day is still running', () => {
    expect(day({ punches: [IN('09:00'), OUT('10:00')], now: at('10:30') })).toMatchObject({
      status: 'PRESENT',
      leftEarly: false,
    });
  });

  it('is absent with nothing recorded, but only once the day is over', () => {
    expect(day().status).toBe('ABSENT');
    expect(day({ now: at('08:00') }).status).toBe('NOT_YET');
    expect(day({ now: at('08:00', '2026-12-14') }).status).toBe('NONE');
  });

  it('knows today by the school’s clock, not the server’s', () => {
    // 00:30 on the 15th in India is still the 14th in UTC.
    expect(day({ now: at('00:30') }).status).toBe('NOT_YET');
  });

  it('is off on a holiday and on the weekly day off', () => {
    expect(day({ holiday: 'Diwali' })).toMatchObject({ status: 'HOLIDAY', holiday: 'Diwali' });
    expect(day({ date: '2026-12-13' }).status).toBe('WEEKLY_OFF');
  });

  it('counts coming in on a holiday, and never as late', () => {
    expect(day({ holiday: 'Diwali', punches: [IN('11:00'), OUT('16:00')] })).toMatchObject({
      status: 'PRESENT',
      late: false,
    });
  });

  it('is on leave, and a holiday inside the leave stays a holiday', () => {
    const leave = { type: 'Casual leave', half: false };
    expect(day({ leave })).toMatchObject({ status: 'ON_LEAVE', leaveType: 'Casual leave' });
    expect(day({ leave, holiday: 'Diwali' }).status).toBe('HOLIDAY');
  });

  it('is half a day when the other half is leave, with no late or early', () => {
    const leave = { type: 'Casual leave', half: true };
    expect(day({ leave, punches: [IN('12:00'), OUT('15:00')] })).toMatchObject({
      status: 'HALF_DAY',
      halfDayLeave: true,
      late: false,
      leftEarly: false,
    });
    expect(day({ leave })).toMatchObject({ status: 'ABSENT', halfDayLeave: true });
  });

  it('takes the office’s word over everything', () => {
    const mark = { mark: 'PRESENT' as const, note: 'Phone was flat' };
    expect(day({ mark, leave: { type: 'Sick leave', half: false } })).toMatchObject({
      status: 'PRESENT',
      officeNote: 'Phone was flat',
      late: false,
    });
  });

  it('counts nothing before they joined', () => {
    expect(day({ countedFrom: '2026-12-16' }).status).toBe('NONE');
  });
});

describe('distance', () => {
  it('measures along the ground', () => {
    // One thousandth of a degree of latitude is about 111 metres.
    expect(distanceInMetres(18.5204, 73.8567, 18.5214, 73.8567)).toBeCloseTo(111, 0);
    expect(distanceInMetres(18.5204, 73.8567, 18.5204, 73.8567)).toBe(0);
  });
});
