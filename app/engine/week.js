// The demo week.
//
// One student, one ordinary week.  Everything here is fictional; nothing is
// read from a file, a server or a device.

import { parseClock } from './time.js';

export const DEMO_WEEK = {
  startDate: '2026-12-14',
  student: {
    name: 'Maya',
    age: 15,
    bed: parseClock('22:45'),
    wake: parseClock('06:45'),
    weekendBed: parseClock('23:30'),
    weekendWake: parseClock('08:15'),
  },
  events: [
    {
      id: 'school', title: 'School', kind: 'class', days: [0, 1, 2, 3, 4],
      from: parseClock('08:30'), to: parseClock('15:10'),
    },
    {
      id: 'bus', title: 'Bus', kind: 'commit', days: [0, 1, 2, 3, 4],
      from: parseClock('07:40'), to: parseClock('08:20'),
    },
    {
      id: 'football', title: 'Football training', kind: 'commit', days: [1, 3],
      from: parseClock('16:00'), to: parseClock('17:30'),
    },
    {
      id: 'dinner', title: 'Dinner with family', kind: 'commit', days: [0, 1, 2, 3, 4, 5, 6],
      from: parseClock('18:15'), to: parseClock('19:00'),
    },
  ],
  tasks: [
    {
      id: 'bio', title: 'Biology test — cell division', subject: 'Biology', kind: 'exam',
      weight: 30, minutes: 150, due: { day: 4, at: parseClock('09:00') },
    },
    {
      id: 'maths', title: 'Maths quiz — quadratics', subject: 'Maths', kind: 'quiz',
      weight: 15, minutes: 90, due: { day: 2, at: parseClock('11:00') },
    },
    {
      id: 'history', title: 'History essay — Cold War', subject: 'History', kind: 'assignment',
      weight: 25, minutes: 120, due: { day: 3, at: parseClock('17:00') },
    },
    {
      id: 'chem', title: 'Chemistry write-up — titration', subject: 'Chemistry', kind: 'assignment',
      weight: 15, minutes: 60, due: { day: 5, at: parseClock('18:00') },
    },
    {
      id: 'spanish', title: 'Spanish speaking practice', subject: 'Spanish', kind: 'quiz',
      weight: 10, minutes: 60, due: { day: 6, at: parseClock('12:00') },
    },
    {
      id: 'english', title: 'English reading — Act 3', subject: 'English', kind: 'assignment',
      weight: 5, minutes: 45, due: { day: 1, at: parseClock('20:00') },
    },
  ],
};

export function demoWeek() {
  return JSON.parse(JSON.stringify(DEMO_WEEK));
}
